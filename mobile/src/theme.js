import { Platform, useColorScheme } from 'react-native';

const light = {
  dark: false,
  bg: '#FAF9F5',
  bg2: '#F0EEE6',
  surface: '#FFFFFF',
  ink: '#1F1E1D',
  ink2: '#3D3D3A',
  muted: '#73726C',
  line: '#E5E3DA',
  line2: '#D6D3C8',
  accent: '#C96442',
  accentSoft: '#F5E6DF',
  onAccent: '#FFFFFF',
  ok: '#2F7D4F',
  okSoft: '#E4F1E8',
  okDot: '#2FA865',
  rec: '#E0483E',
  err: '#B3261E',
  errSoft: '#F9E3E1',
};

const dark = {
  dark: true,
  bg: '#1F1E1D',
  bg2: '#2A2927',
  surface: '#262624',
  ink: '#F3F1EA',
  ink2: '#D6D3C8',
  muted: '#9C9A92',
  line: '#3A3936',
  line2: '#4A4844',
  accent: '#D97757',
  accentSoft: '#3A2A23',
  onAccent: '#1C1B1A',
  ok: '#7CC79A',
  okSoft: '#1F3327',
  okDot: '#4CC47F',
  rec: '#FF5F56',
  err: '#F08A80',
  errSoft: '#3B2220',
};

export const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: undefined });

export function useTheme() {
  return useColorScheme() === 'dark' ? dark : light;
}
