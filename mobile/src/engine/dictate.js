import { resolveProvider } from './presets';
import { buildCleanupMessages, buildCommandMessages, tidyModelOutput } from './prompts';
import { applySnippets, countWords } from './text';

export class ProviderError extends Error {
  constructor(message, code, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// Hermes has no AbortSignal.timeout
function timeoutSignal(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

let lastRate = null;
export const getLastRate = () => lastRate;

function readRate(res, url) {
  const num = (n) => {
    const v = res.headers?.get?.(n);
    return v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
  };
  const limitRequests = num('x-ratelimit-limit-requests');
  const remainingRequests = num('x-ratelimit-remaining-requests');
  if (limitRequests == null || remainingRequests == null) return;
  const endpoint = url.split('/').pop();
  if (lastRate && lastRate.endpoint === 'completions' && endpoint !== 'completions') return;
  lastRate = { endpoint, limitRequests, remainingRequests, resetRequests: res.headers.get('x-ratelimit-reset-requests') || null, at: Date.now() };
}

async function callApi(url, apiKey, init, timeoutMs = 45000) {
  if (!apiKey) throw new ProviderError('Add your API key in Settings.', 'no_api_key');
  const t = timeoutSignal(timeoutMs);
  let res;
  try {
    res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${apiKey}`, ...(init.headers || {}) }, signal: t.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw new ProviderError('The speech service took too long. Try again.', 'timeout');
    throw new ProviderError("Can't reach the speech service. Check your connection.", 'network');
  } finally {
    t.clear();
  }
  readRate(res, url);
  if (res.ok) return res.json();
  let detail = '';
  try {
    detail = (await res.json()).error?.message || '';
  } catch {}
  if (res.status === 401 || res.status === 403) throw new ProviderError('Your API key was rejected. Check it in Settings.', 'bad_api_key', res.status);
  if (res.status === 429) throw new ProviderError('Rate limit reached on your API plan. Wait a moment.', 'rate_limited', 429);
  if (res.status === 404 || /model/i.test(detail)) throw new ProviderError(`Model not available: ${detail || res.status}`, 'bad_model', res.status);
  throw new ProviderError(`Speech service error (${res.status})${detail ? `: ${detail}` : ''}`, 'provider_error', res.status);
}

export async function testKey(apiKey, providerConfig) {
  const { baseUrl } = resolveProvider(providerConfig);
  try {
    const data = await callApi(`${baseUrl}/models`, apiKey, { method: 'GET' }, 15000);
    return Array.isArray(data.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
  } catch (err) {
    if (err.code === 'bad_model' && err.status === 404) return [];
    throw err;
  }
}

async function transcribe({ uri, apiKey, provider, language, prompt }) {
  const { baseUrl, sttModel } = resolveProvider(provider);
  const form = new FormData();
  form.append('file', { uri, name: 'speech.m4a', type: 'audio/m4a' });
  form.append('model', sttModel);
  form.append('response_format', 'json');
  form.append('temperature', '0');
  if (language && language !== 'auto') form.append('language', language);
  if (prompt) form.append('prompt', prompt.slice(0, 800));
  const data = await callApi(`${baseUrl}/audio/transcriptions`, apiKey, { method: 'POST', body: form });
  return String(data.text || '').trim();
}

async function complete({ apiKey, provider, messages, maxTokens }) {
  const { baseUrl, llmModel, effort } = resolveProvider(provider);
  const body = { model: llmModel, messages, temperature: 0, max_tokens: maxTokens };
  if (/gpt-oss|^o\d/.test(llmModel)) body.reasoning_effort = effort;
  const data = await callApi(`${baseUrl}/chat/completions`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return String(data.choices?.[0]?.message?.content || '').trim();
}

export async function dictate({ uri, apiKey, settings, library }) {
  const dictionary = library.words.map((w) => w.word);
  const raw = await transcribe({ uri, apiKey, provider: settings.provider, language: settings.language, prompt: dictionary.join(', ') });
  if (!raw) return { text: '', raw: '', words: 0 };

  let text = raw;
  try {
    const cleaned = tidyModelOutput(await complete({
      apiKey,
      provider: settings.provider,
      maxTokens: Math.min(4096, 200 + raw.length * 2),
      messages: buildCleanupMessages({
        transcript: raw,
        style: settings.style,
        category: settings.category || 'other',
        appName: '',
        dictionary,
        outputLanguage: settings.outputLanguage,
        customInstructions: settings.customInstructions,
      }),
    }));
    const limit = settings.outputLanguage && settings.outputLanguage !== 'same' ? raw.length * 3 + 300 : raw.length * 2 + 200;
    const answeredInstead = cleaned.length > limit;
    const droppedEverything = !cleaned && countWords(raw) > 3;
    if (!answeredInstead && !droppedEverything) text = cleaned;
  } catch (err) {
    if (err.code === 'bad_api_key' || err.code === 'no_api_key') throw err;
  }
  text = applySnippets(text, library.snippets);
  return { text, raw, words: countWords(text) };
}

export async function rewrite({ uri, apiKey, settings, library, selectedText }) {
  const dictionary = library.words.map((w) => w.word);
  const instruction = await transcribe({ uri, apiKey, provider: settings.provider, language: settings.language, prompt: dictionary.join(', ') });
  if (!instruction) throw new ProviderError("I didn't catch an instruction. Try again.", 'no_speech');
  const text = tidyModelOutput(await complete({
    apiKey,
    provider: settings.provider,
    maxTokens: 4096,
    messages: buildCommandMessages({ instruction, selectedText, appName: '', dictionary, customInstructions: settings.customInstructions }),
  }));
  return { text, raw: instruction, words: countWords(text) };
}
