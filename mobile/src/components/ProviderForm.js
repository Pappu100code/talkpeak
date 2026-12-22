import { useMemo, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { MODELS, PRESETS } from '../engine/presets';
import { useTheme } from '../theme';
import { Button, Chip, Input, Label, Muted, SelectField } from './ui';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

export default function ProviderForm({ resolved, hasKey, submitLabel, onSave }) {
  const t = useTheme();
  const [preset, setPreset] = useState(resolved.preset);
  const [model, setModel] = useState(resolved.model);
  const [baseUrl, setBaseUrl] = useState(resolved.preset === 'custom' ? resolved.baseUrl : '');
  const [stt, setStt] = useState(resolved.model === 'custom' ? resolved.sttModel : '');
  const [llm, setLlm] = useState(resolved.model === 'custom' ? resolved.llmModel : '');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const p = PRESETS[preset];
  const keepSaved = hasKey && preset === resolved.preset;

  const modelOptions = useMemo(() => {
    const out = [];
    if (p.models) {
      out.push({ value: 'default', label: 'Use default models', note: 'TalkPeak v1' });
      MODELS.forEach((m) => out.push({ value: m.id, label: m.label, note: m.note }));
    }
    out.push({ value: 'custom', label: 'Custom models…', note: 'Type names' });
    return out;
  }, [p]);

  function pickPreset(id) {
    if (id === preset) return;
    setPreset(id);
    setError('');
    if (id === 'custom') setModel('custom');
    else if (model === 'custom' && !stt && !llm) setModel('default');
  }

  function pickModel(v) {
    setModel(v);
    if (v === 'custom' && !stt && p.models) {
      setStt(p.models.v1.stt);
      setLlm(p.models.v1.llm);
    }
  }

  async function submit() {
    setError('');
    const custom = model === 'custom';
    const cfg = { preset, model, baseUrl: preset === 'custom' ? baseUrl.trim() : '', sttModel: custom ? stt.trim() : '', llmModel: custom ? llm.trim() : '' };
    if (!key.trim() && !keepSaved && preset !== 'custom') return setError('Paste your API key.');
    if (preset === 'custom' && !/^https?:\/\//.test(cfg.baseUrl)) return setError('Enter your server address, starting with https://');
    if (custom && (!cfg.sttModel || !cfg.llmModel)) return setError('Type both model names.');
    setBusy(true);
    try {
      await onSave({ provider: cfg, key: key.trim() });
      setKey('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  const profile = p.models && model !== 'custom' ? p.models[model === 'default' ? 'v1' : model] : null;

  return (
    <View>
      <Label>Where should the AI run?</Label>
      <View style={{ gap: 8 }}>
        {Object.entries(PRESETS).map(([id, v]) => {
          const on = id === preset;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => pickPreset(id)}
              style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? t.accent : t.line2, backgroundColor: on ? t.accentSoft : t.surface }}
            >
              <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: on ? t.accent : t.line2, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                {on ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: t.accent }} /> : null}
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: t.ink, fontWeight: '600', fontSize: 15 }}>{v.label}</Text>
                  <Chip text={v.badge} tone={v.badge === 'Free' ? 'ok' : v.badge === 'Paid' ? 'accent' : 'neutral'} />
                </View>
                <Muted small>{v.blurb}</Muted>
              </View>
            </Pressable>
          );
        })}
      </View>
      {preset === 'custom' ? (
        <>
          <Label>Server address</Label>
          <Input value={baseUrl} onChangeText={setBaseUrl} placeholder="https://your-server.example.com/v1" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        </>
      ) : null}

      <SelectField label="Model" value={model} options={modelOptions} onChange={pickModel} />
      {profile ? (
        <Muted small style={{ marginTop: 8 }}>
          Runs <Text style={{ fontFamily: MONO, color: t.ink }}>{profile.stt}</Text> for speech and <Text style={{ fontFamily: MONO, color: t.ink }}>{profile.llm}</Text> for writing.
        </Muted>
      ) : (
        <>
          <Label>Speech to text</Label>
          <Input value={stt} onChangeText={setStt} placeholder="e.g. whisper-large-v3-turbo" autoCapitalize="none" autoCorrect={false} />
          <Label>Writing and cleanup</Label>
          <Input value={llm} onChangeText={setLlm} placeholder="e.g. llama-3.3-70b" autoCapitalize="none" autoCorrect={false} />
        </>
      )}

      <Label>API key</Label>
      <Input
        value={key}
        onChangeText={setKey}
        placeholder={keepSaved ? 'Saved · leave empty to keep it' : p.keyPrefix ? `${p.keyPrefix}...` : 'API key (optional)'}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />
      {p.keyUrl ? (
        <Muted small style={{ marginTop: 6 }}>
          Get one at{' '}
          <Text style={{ color: t.ink, textDecorationLine: 'underline' }} onPress={() => Linking.openURL(p.keyUrl)}>{p.keyUrl.replace(/^https:\/\//, '')}</Text>
          . Stored in your phone's secure keychain.
        </Muted>
      ) : null}

      {error ? <Text style={{ color: t.err, backgroundColor: t.errSoft, padding: 10, borderRadius: 10, marginTop: 14, overflow: 'hidden' }}>{error}</Text> : null}
      <Button title={busy ? 'Checking…' : submitLabel} onPress={submit} disabled={busy} style={{ marginTop: 18 }} />
    </View>
  );
}
