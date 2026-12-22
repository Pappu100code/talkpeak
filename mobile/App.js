import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import HomeScreen from './src/screens/HomeScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import SetupScreen from './src/screens/SetupScreen';
import { getApiKey, loadSettings, saveSettings } from './src/storage';
import { useTheme } from './src/theme';

function TabBar({ tab, setTab }) {
  const t = useTheme();
  const tabs = [['home', 'Dictate', '●'], ['settings', 'Settings', '≡']];
  return (
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.bg2 }}>
      {tabs.map(([id, label, icon]) => {
        const on = tab === id;
        return (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(id)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, gap: 2 }}>
            <Text style={{ color: on ? t.accent : t.muted, fontSize: 16 }}>{icon}</Text>
            <Text style={{ color: on ? t.ink : t.muted, fontSize: 12, fontWeight: on ? '600' : '400' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Root() {
  const t = useTheme();
  const [settings, setSettings] = useState(null);
  const [hasKey, setHasKey] = useState(false);
  const [tab, setTab] = useState('home');

  useEffect(() => {
    (async () => {
      const [s, k] = await Promise.all([loadSettings(), getApiKey()]);
      setSettings(s);
      setHasKey(Boolean(k));
    })();
  }, []);

  const updateSettings = useCallback(async (patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  if (!settings) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}><ActivityIndicator color={t.accent} /></View>;
  }

  if (!hasKey || !settings.onboarded) {
    return (
      <SetupScreen
        settings={settings}
        onDone={async (next) => {
          setSettings(next);
          await saveSettings(next);
          setHasKey(true);
          setTab('home');
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flex: 1 }}>
        {tab === 'home' ? (
          <HomeScreen settings={settings} updateSettings={updateSettings} onNeedSetup={() => setTab('settings')} />
        ) : (
          <SettingsScreen settings={settings} updateSettings={updateSettings} onKeyRemoved={() => setHasKey(false)} />
        )}
      </View>
      <TabBar tab={tab} setTab={setTab} />
    </View>
  );
}

export default function App() {
  const t = useTheme();
  return (
    <SafeAreaProvider>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
        <Root />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
