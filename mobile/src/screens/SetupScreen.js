import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { AudioModule } from 'expo-audio';
import ProviderForm from '../components/ProviderForm';
import { Button, Card, Input, Label, Muted, Title } from '../components/ui';
import { resolveProvider } from '../engine/presets';
import { testKey } from '../engine/dictate';
import { getApiKey, setApiKey } from '../storage';
import { useTheme } from '../theme';

export default function SetupScreen({ settings, onDone }) {
  const t = useTheme();
  const [name, setName] = useState(settings.name || '');
  const [step, setStep] = useState(1);
  const [micNote, setMicNote] = useState('');

  async function save({ provider, key }) {
    const k = key || (await getApiKey()) || (provider.preset === 'custom' ? 'none' : '');
    const models = await testKey(k, provider);
    const r = resolveProvider(provider);
    if (models.length) {
      const missing = [r.sttModel, r.llmModel].filter((m) => !models.includes(m));
      if (missing.length) throw new Error(`Your key can't use ${missing.join(' or ')}. Pick another model.`);
    }
    await setApiKey(k);
    setStep(2);
    return { provider };
  }

  async function finish(provider) {
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setMicNote('TalkPeak needs the microphone to hear you. You can allow it later in your phone settings.');
    }
    onDone({ ...settings, name: name.trim(), provider, onboarded: true });
  }

  const [pendingProvider, setPendingProvider] = useState(null);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Title>Welcome to TalkPeak</Title>
        <Muted>Speak, and get clean, punctuated text you can copy anywhere. Everything stays on your phone.</Muted>

        {step === 1 ? (
          <Card style={{ marginTop: 18 }}>
            <Label>What should we call you?</Label>
            <Input value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" maxLength={60} />
            <ProviderForm
              resolved={resolveProvider(settings.provider)}
              hasKey={false}
              submitLabel="Check key and continue"
              onSave={async (v) => { const res = await save(v); setPendingProvider(res.provider); }}
            />
          </Card>
        ) : (
          <Card style={{ marginTop: 18 }}>
            <Label>Allow the microphone</Label>
            <Muted>TalkPeak only listens while the mic button is on.</Muted>
            {micNote ? <Muted small style={{ marginTop: 8 }}>{micNote}</Muted> : null}
            <View style={{ height: 16 }} />
            <Button title="Allow and start" onPress={() => finish(pendingProvider)} />
          </Card>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
