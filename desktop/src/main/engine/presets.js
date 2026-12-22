'use strict';

// copied into mobile/src/engine by scripts/sync-engine.mjs, so no Node or React Native APIs here
const MODELS = [
  { id: 'fast', label: 'TalkPeak Fast', note: 'Quickest replies' },
  { id: 'v1', label: 'TalkPeak v1', note: 'Balanced, recommended' },
  { id: 'v2', label: 'TalkPeak v2', note: 'Most accurate' },
  { id: 'slow', label: 'TalkPeak Slow', note: 'Most careful, takes longer' },
];
const DEFAULT_MODEL = 'v1';

const PRESETS = {
  groq: {
    label: 'Groq',
    badge: 'Free',
    blurb: 'Free API key with daily limits. No card needed.',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    keyPrefix: 'gsk_',
    models: {
      fast: { stt: 'whisper-large-v3-turbo', llm: 'openai/gpt-oss-20b', effort: 'low' },
      v1: { stt: 'whisper-large-v3-turbo', llm: 'openai/gpt-oss-120b', effort: 'low' },
      v2: { stt: 'whisper-large-v3', llm: 'openai/gpt-oss-120b', effort: 'low' },
      slow: { stt: 'whisper-large-v3', llm: 'openai/gpt-oss-120b', effort: 'medium' },
    },
  },
  openai: {
    label: 'OpenAI',
    badge: 'Paid',
    blurb: 'Pay per use with your OpenAI account.',
    baseUrl: 'https://api.openai.com/v1',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPrefix: 'sk-',
    models: {
      fast: { stt: 'gpt-4o-mini-transcribe', llm: 'gpt-4o-mini', effort: 'low' },
      v1: { stt: 'gpt-4o-mini-transcribe', llm: 'gpt-4.1-mini', effort: 'low' },
      v2: { stt: 'gpt-4o-transcribe', llm: 'gpt-4.1-mini', effort: 'low' },
      slow: { stt: 'gpt-4o-transcribe', llm: 'gpt-4.1', effort: 'low' },
    },
  },
  custom: {
    label: 'Your own server',
    badge: 'Self-hosted',
    blurb: 'Any OpenAI-compatible endpoint, like a self-hosted Whisper + LLM box.',
    baseUrl: '',
    keyUrl: '',
    keyPrefix: '',
    models: null,
  },
};

function resolveProvider(config = {}) {
  const presetId = PRESETS[config.preset] ? config.preset : 'groq';
  const preset = PRESETS[presetId];
  // configs saved before `model` existed
  let model = config.model || (config.sttModel || config.llmModel ? 'custom' : 'default');
  if (!preset.models) model = 'custom';
  if (model !== 'custom' && model !== 'default' && !preset.models[model]) model = 'default';

  const profileId = model === 'default' ? DEFAULT_MODEL : model;
  const profile = preset.models ? preset.models[profileId] || preset.models[DEFAULT_MODEL] : null;
  const custom = model === 'custom';
  const label = custom ? 'Custom models' : MODELS.find((m) => m.id === profileId).label;

  return {
    preset: presetId,
    model,
    modelLabel: model === 'default' ? `${label} (default)` : label,
    baseUrl: (config.baseUrl || preset.baseUrl).replace(/\/$/, ''),
    sttModel: custom ? (config.sttModel || profile?.stt || 'whisper-large-v3-turbo') : profile.stt,
    llmModel: custom ? (config.llmModel || profile?.llm || '') : profile.llm,
    effort: profile?.effort || 'low',
  };
}

module.exports = { PRESETS, MODELS, DEFAULT_MODEL, resolveProvider };
