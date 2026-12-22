import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, Share, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { Button, Card, H2, Muted, Segmented, Title } from '../components/ui';
import { dictate, getLastRate, rewrite } from '../engine/dictate';
import { resolveProvider } from '../engine/presets';
import { addHistory, getApiKey, loadHistory, loadLibrary, removeHistory } from '../storage';
import { SERIF, useTheme } from '../theme';

const BARS = 22;
const MIN_MS = 400;

// metering is dBFS, -160 is silence
const level = (db) => Math.max(0, Math.min(1, ((db ?? -160) + 58) / 44));

function StatusPill({ status }) {
  const t = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    pulse.setValue(0);
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: status === 'recording' ? 1100 : 2600, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [status, pulse]);
  const color = status === 'recording' ? t.rec : status === 'processing' ? t.accent : t.okDot;
  const label = status === 'recording' ? 'Listening' : status === 'processing' ? 'Writing' : 'Ready';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 26, borderRadius: 13, borderWidth: 1, borderColor: t.line, backgroundColor: t.bg2 }}>
      <View style={{ width: 8, height: 8 }}>
        <Animated.View style={{ position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: color, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }] }} />
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      </View>
      <Text style={{ color: status === 'recording' ? t.rec : t.ink2, fontSize: 12.5 }}>{label}</Text>
    </View>
  );
}

function Wave({ levels, color }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 56 }}>
      {levels.map((v, i) => {
        const dist = Math.abs(i - (BARS - 1) / 2) / (BARS / 2);
        return <View key={i} style={{ width: 4, borderRadius: 2, backgroundColor: color, opacity: 1 - dist * 0.55, height: 4 + v * (1 - dist * 0.45) * 52 }} />;
      })}
    </View>
  );
}

export default function HomeScreen({ settings, updateSettings, onNeedSetup }) {
  const t = useTheme();
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const rs = useAudioRecorderState(recorder, 70);
  const [status, setStatus] = useState('ready');
  const [mode, setMode] = useState('dictate');
  const [levels, setLevels] = useState(() => new Array(BARS).fill(0));
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);
  const [rate, setRate] = useState(null);
  const peak = useRef(-160);

  useEffect(() => { loadHistory().then(setHistory); }, []);

  useEffect(() => {
    if (status !== 'recording') return;
    const v = level(rs.metering);
    peak.current = Math.max(peak.current, rs.metering ?? -160);
    setLevels((prev) => {
      const half = prev.slice(BARS / 2);
      half.pop();
      half.unshift(v);
      return [...half.slice().reverse(), ...half];
    });
  }, [rs.metering, status]);

  async function start(nextMode = 'dictate') {
    setError('');
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setError('Microphone access is off. Turn it on for TalkPeak in your phone settings.');
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    peak.current = -160;
    setLevels(new Array(BARS).fill(0));
    setMode(nextMode);
    await recorder.prepareToRecordAsync();
    recorder.record();
    setStatus('recording');
  }

  async function stop(cancel = false) {
    const duration = rs.durationMillis || 0;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    const uri = recorder.uri;
    if (cancel || !uri) {
      setStatus('ready');
      return;
    }
    if (duration < MIN_MS) {
      setStatus('ready');
      setError('Tap the mic, speak, then tap again to finish.');
      return;
    }
    if (peak.current < -50) {
      setStatus('ready');
      setError('No speech heard. Check that nothing is covering the microphone.');
      return;
    }
    setStatus('processing');
    try {
      const apiKey = await getApiKey();
      const library = await loadLibrary();
      const out = mode === 'rewrite' && result
        ? await rewrite({ uri, apiKey, settings, library, selectedText: result.text })
        : await dictate({ uri, apiKey, settings, library });
      if (!out.text) {
        setError('No speech heard. Try again.');
      } else {
        setResult(out);
        setCopied(false);
        if (settings.autoCopy) {
          await Clipboard.setStringAsync(out.text);
          setCopied(true);
        }
        if (settings.saveHistory) setHistory(await addHistory({ text: out.text, raw: out.raw, words: out.words, mode }));
        else setHistory((prev) => [{ id: `t${Date.now()}`, createdAt: new Date().toISOString(), text: out.text, words: out.words, mode, ephemeral: true }, ...prev]);
      }
    } catch (err) {
      setError(err.message);
      if (err.code === 'bad_api_key' || err.code === 'no_api_key') onNeedSetup();
    } finally {
      setRate(getLastRate());
      setStatus('ready');
    }
  }

  const secs = Math.floor((rs.durationMillis || 0) / 1000);
  const timer = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const first = (settings.name || '').trim().split(/\s+/)[0];
  const today = new Date().toDateString();
  const todays = history.filter((h) => new Date(h.createdAt).toDateString() === today);
  const wordsToday = todays.reduce((n, h) => n + (h.words || 0), 0);
  const model = resolveProvider(settings.provider);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <Title style={{ marginBottom: 0 }}>{first ? `Hi, ${first}` : 'TalkPeak'}</Title>
        <StatusPill status={status} />
      </View>
      <Muted>Tap the mic, talk, tap again. Your text is cleaned up and ready to paste.</Muted>
      <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: t.bg2, gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: t.ink2, fontSize: 12.5 }}>{todays.length} {todays.length === 1 ? 'dictation' : 'dictations'} · {wordsToday.toLocaleString()} words today</Text>
          <Text style={{ color: t.muted, fontSize: 12.5 }}>{model.modelLabel.replace(' (default)', '')}</Text>
        </View>
        {rate ? (
          <View style={{ gap: 6 }}>
            <Text style={{ color: t.muted, fontSize: 12 }}>{rate.remainingRequests.toLocaleString()} of {rate.limitRequests.toLocaleString()} requests left</Text>
            <View style={{ height: 5, borderRadius: 3, backgroundColor: t.line, overflow: 'hidden' }}>
              <View style={{ height: 5, borderRadius: 3, width: `${Math.max(0, Math.min(100, (rate.remainingRequests / rate.limitRequests) * 100))}%`, backgroundColor: rate.remainingRequests / rate.limitRequests < 0.1 ? t.rec : t.okDot }} />
            </View>
          </View>
        ) : null}
      </View>

      <Card style={{ marginTop: 18, alignItems: 'center', paddingVertical: 26 }}>
        {status === 'recording' ? (
          <>
            <Wave levels={levels} color={t.accent} />
            <Text style={{ color: t.muted, marginTop: 8, fontVariant: ['tabular-nums'] }}>{mode === 'rewrite' ? 'Say how to change it · ' : ''}{timer}</Text>
          </>
        ) : status === 'processing' ? (
          <View style={{ height: 76, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <ActivityIndicator color={t.accent} />
            <Muted>{mode === 'rewrite' ? 'Rewriting…' : 'Writing…'}</Muted>
          </View>
        ) : (
          <View style={{ height: 76, alignItems: 'center', justifyContent: 'center' }}>
            <Muted>{result ? 'Tap to dictate again' : 'Ready when you are'}</Muted>
          </View>
        )}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22, marginTop: 14 }}>
          {status === 'recording' ? (
            <Pressable accessibilityLabel="Cancel" onPress={() => stop(true)} style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: t.line2, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: t.muted, fontSize: 18 }}>✕</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={status === 'recording' ? 'Finish' : 'Start dictation'}
            disabled={status === 'processing'}
            onPress={() => (status === 'recording' ? stop(false) : start('dictate'))}
            style={({ pressed }) => ({
              width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center',
              backgroundColor: status === 'recording' ? t.rec : t.accent, opacity: pressed || status === 'processing' ? 0.8 : 1,
              shadowColor: t.accent, shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6,
            })}
          >
            <Text style={{ color: '#fff', fontSize: status === 'recording' ? 28 : 30 }}>{status === 'recording' ? '✓' : '●'}</Text>
          </Pressable>
          {status === 'recording' ? <View style={{ width: 48 }} /> : null}
        </View>
      </Card>

      <Segmented
        options={[['formal', 'Formal'], ['casual', 'Casual'], ['very_casual', 'Very casual']]}
        value={settings.style}
        onChange={(style) => updateSettings({ style })}
      />

      {error ? <Text style={{ color: t.err, backgroundColor: t.errSoft, padding: 12, borderRadius: 10, marginTop: 14, overflow: 'hidden' }}>{error}</Text> : null}

      {result ? (
        <Card style={{ marginTop: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={{ color: t.muted, fontSize: 11, fontWeight: '600', letterSpacing: 0.6 }}>{copied ? 'COPIED TO CLIPBOARD' : 'YOUR TEXT'}</Text>
            <Muted small>{result.words} words</Muted>
          </View>
          <Text selectable style={{ color: t.ink, fontSize: 16, lineHeight: 24 }}>{result.text}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            <Button title={copied ? 'Copied' : 'Copy'} small onPress={async () => { await Clipboard.setStringAsync(result.text); setCopied(true); }} style={{ flex: 1 }} />
            <Button title="Share" kind="ghost" small onPress={() => Share.share({ message: result.text })} style={{ flex: 1 }} />
            <Button title="Change it" kind="ghost" small onPress={() => start('rewrite')} disabled={status !== 'ready'} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : null}

      <H2 style={{ marginTop: 22 }}>History</H2>
      {history.length === 0 ? <Muted>Your dictations will show up here.</Muted> : null}
      {history.filter((h) => !h.ephemeral).slice(0, 50).map((h) => (
        <Card key={h.id} style={{ padding: 14 }}>
          <Text style={{ color: t.muted, fontSize: 12, marginBottom: 6 }}>
            {new Date(h.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {h.words} words
          </Text>
          <Text selectable style={{ color: t.ink, lineHeight: 21 }} numberOfLines={6}>{h.text}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button title="Copy" kind="ghost" small onPress={() => Clipboard.setStringAsync(h.text)} />
            <Button title="Delete" kind="ghost" small onPress={async () => setHistory(await removeHistory(h.id))} />
          </View>
        </Card>
      ))}
      <Text style={{ fontFamily: SERIF, color: t.muted, textAlign: 'center', marginTop: 12, fontSize: 12 }}>TalkPeak</Text>
    </ScrollView>
  );
}
