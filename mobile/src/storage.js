import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const KEY = 'talkpeak.apiKey';
const SETTINGS = 'talkpeak.settings.v1';
const HISTORY = 'talkpeak.history.v1';
const LIBRARY = 'talkpeak.library.v1';
const MAX_HISTORY = 300;

export const DEFAULT_SETTINGS = {
  onboarded: false,
  name: '',
  provider: { preset: 'groq', model: 'default', baseUrl: '', sttModel: '', llmModel: '' },
  language: 'auto',
  outputLanguage: 'same',
  style: 'casual',
  customInstructions: '',
  saveHistory: true,
  autoCopy: true,
};

async function readJson(key, fallback) {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export const getApiKey = () => SecureStore.getItemAsync(KEY);
export const setApiKey = (value) => (value ? SecureStore.setItemAsync(KEY, value) : SecureStore.deleteItemAsync(KEY));

export async function loadSettings() {
  const saved = await readJson(SETTINGS, {});
  return { ...DEFAULT_SETTINGS, ...saved, provider: { ...DEFAULT_SETTINGS.provider, ...(saved.provider || {}) } };
}
export const saveSettings = (s) => AsyncStorage.setItem(SETTINGS, JSON.stringify(s));

export const loadHistory = () => readJson(HISTORY, []);
export async function addHistory(entry) {
  const items = await loadHistory();
  const item = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, createdAt: new Date().toISOString(), ...entry };
  const next = [item, ...items].slice(0, MAX_HISTORY);
  await AsyncStorage.setItem(HISTORY, JSON.stringify(next));
  return next;
}
export async function removeHistory(id) {
  const next = (await loadHistory()).filter((h) => h.id !== id);
  await AsyncStorage.setItem(HISTORY, JSON.stringify(next));
  return next;
}
export const clearHistory = () => AsyncStorage.setItem(HISTORY, '[]');

export const loadLibrary = () => readJson(LIBRARY, { words: [], snippets: [], nextId: 1 });
export const saveLibrary = (lib) => AsyncStorage.setItem(LIBRARY, JSON.stringify(lib));
