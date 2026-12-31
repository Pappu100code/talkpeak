import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import ProviderForm from '../components/ProviderForm';
import { Button, Card, H2, Input, Label, Muted, SelectField, Title } from '../components/ui';
import { resolveProvider } from '../engine/presets';
import { LANGUAGE_NAMES } from '../engine/prompts';
import { testKey } from '../engine/dictate';
import { clearHistory, getApiKey, loadLibrary, saveLibrary, setApiKey } from '../storage';
import { useTheme } from '../theme';

const SPOKEN = [{ value: 'auto', label: 'Detect automatically' }, ...Object.entries(LANGUAGE_NAMES).map(([value, label]) => ({ value, label }))];
const OUTPUT = [{ value: 'same', label: 'The language I speak' }, ...Object.entries(LANGUAGE_NAMES).map(([value, label]) => ({ value, label }))];

function Row({ title, sub, children }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: t.line }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.ink, fontWeight: '600' }}>{title}</Text>
        {sub ? <Muted small>{sub}</Muted> : null}
      </View>
      {children}
    </View>
  );
}

export default function SettingsScreen({ settings, updateSettings, onKeyRemoved }) {
  const t = useTheme();
  const [name, setName] = useState(settings.name);
  const [custom, setCustom] = useState(settings.customInstructions);
  const [saved, setSaved] = useState('');
  const [lib, setLib] = useState({ words: [], snippets: [], nextId: 1 });
  const [word, setWord] = useState('');
  const [trigger, setTrigger] = useState('');
  const [expansion, setExpansion] = useState('');

  useEffect(() => { loadLibrary().then(setLib); }, []);

  const flash = (msg) => {
    setSaved(msg);
    setTimeout(() => setSaved(''), 1500);
  };

  async function changeLib(next) {
    setLib(next);
    await saveLibrary(next);
  }

  async function saveProvider({ provider, key }) {
    const k = key || (await getApiKey()) || (provider.preset === 'custom' ? 'none' : '');
    const models = await testKey(k, provider);
    const r = resolveProvider(provider);
    if (models.length) {
      const missing = [r.sttModel, r.llmModel].filter((m) => !models.includes(m));
      if (missing.length) throw new Error(`Your key can't use ${missing.join(' or ')}. Pick another model.`);
    }
    if (key) await setApiKey(key);
    await updateSettings({ provider });
    flash('Provider saved');
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Title>Settings</Title>
        {saved ? <Text style={{ color: t.ok, marginBottom: 6 }}>{saved}</Text> : <View style={{ height: 6 }} />}

        <Card>
          <H2>You</H2>
          <Label>Name</Label>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Input style={{ flex: 1 }} value={name} onChangeText={setName} maxLength={60} />
            <Button title="Save" kind="ghost" onPress={async () => { await updateSettings({ name: name.trim() }); flash('Name saved'); }} />
          </View>
        </Card>

        <Card>
          <H2>AI provider and models</H2>
          <ProviderForm resolved={resolveProvider(settings.provider)} hasKey submitLabel="Save provider and models" onSave={saveProvider} />
        </Card>

        <Card>
          <H2>Language and output</H2>
          <SelectField label="I speak" value={settings.language} options={SPOKEN} searchable onChange={(language) => updateSettings({ language })} />
          <SelectField label="Type my words in" value={settings.outputLanguage} options={OUTPUT} searchable onChange={(outputLanguage) => updateSettings({ outputLanguage })} />
          <Label>Custom instructions</Label>
          <Input value={custom} onChangeText={setCustom} multiline maxLength={1000} placeholder="e.g. Use British spelling. Write numbers as digits." style={{ minHeight: 80, textAlignVertical: 'top' }} />
          <Button title="Save instructions" kind="ghost" small style={{ marginTop: 8, alignSelf: 'flex-end' }} onPress={async () => { await updateSettings({ customInstructions: custom.trim() }); flash('Instructions saved'); }} />
          <Row title="Copy automatically" sub="Put every result on the clipboard so you can paste it straight away.">
            <Switch value={settings.autoCopy} onValueChange={(autoCopy) => updateSettings({ autoCopy })} trackColor={{ true: t.accent }} />
          </Row>
          <Row title="Keep history" sub="Saved on this phone only.">
            <Switch value={settings.saveHistory} onValueChange={(saveHistory) => updateSettings({ saveHistory })} trackColor={{ true: t.accent }} />
          </Row>
        </Card>

        <Card>
          <H2>Dictionary</H2>
          <Muted small>Names and words TalkPeak should always spell your way.</Muted>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Input style={{ flex: 1 }} value={word} onChangeText={setWord} placeholder="e.g. Pappu, Laasya, Mahitha" maxLength={100} />
            <Button title="Add" onPress={() => {
              const w = word.trim();
              if (!w || lib.words.some((x) => x.word.toLowerCase() === w.toLowerCase())) return;
              changeLib({ ...lib, words: [...lib.words, { id: lib.nextId, word: w }], nextId: lib.nextId + 1 });
              setWord('');
            }} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {lib.words.map((w) => (
              <Pressable key={w.id} onPress={() => changeLib({ ...lib, words: lib.words.filter((x) => x.id !== w.id) })} style={{ flexDirection: 'row', gap: 6, borderWidth: 1, borderColor: t.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
                <Text style={{ color: t.ink }}>{w.word}</Text>
                <Text style={{ color: t.muted }}>×</Text>
              </Pressable>
            ))}
          </View>
        </Card>

        <Card>
          <H2>Snippets</H2>
          <Muted small>Say the phrase, get the full text.</Muted>
          <Label>When I say</Label>
          <Input value={trigger} onChangeText={setTrigger} placeholder="my calendar link" maxLength={60} />
          <Label>Type this</Label>
          <Input value={expansion} onChangeText={setExpansion} placeholder="https://cal.com/you/30min" multiline maxLength={4000} />
          <Button title="Save snippet" kind="ghost" small style={{ marginTop: 8, alignSelf: 'flex-end' }} onPress={() => {
            const tr = trigger.trim().replace(/\s+/g, ' ');
            const ex = expansion.trim();
            if (!tr || !ex) return;
            const rest = lib.snippets.filter((s) => s.trigger.toLowerCase() !== tr.toLowerCase());
            changeLib({ ...lib, snippets: [...rest, { id: lib.nextId, trigger: tr, expansion: ex }], nextId: lib.nextId + 1 });
            setTrigger('');
            setExpansion('');
          }} />
          {lib.snippets.map((s) => (
            <Row key={s.id} title={`"${s.trigger}"`} sub={s.expansion}>
              <Button
                title="Delete"
                kind="ghost"
                small
                onPress={() => Alert.alert('Delete this snippet?', `Saying "${s.trigger}" will no longer type its text.`, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => changeLib({ ...lib, snippets: lib.snippets.filter((x) => x.id !== s.id) }) },
                ])}
              />
            </Row>
          ))}
        </Card>

        <Card>
          <Row title="Clear history" sub="Delete every saved dictation on this phone.">
            <Button title="Clear" kind="ghost" small onPress={() => Alert.alert('Clear history?', 'This cannot be undone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => clearHistory() }])} />
          </Row>
          <Row title="Remove API key" sub="Dictation stops until you add one again.">
            <Button title="Remove" kind="danger" small onPress={() => Alert.alert('Remove your API key?', '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { await setApiKey(null); onKeyRemoved(); } }])} />
          </Row>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
