'use strict';

const { PRESETS, MODELS, DEFAULT_MODEL, resolveProvider } = require('./presets');

class ProviderError extends Error {
  constructor(message, code, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function readRateLimit(headers) {
  if (!headers || typeof headers.get !== 'function') return null;
  const num = (name) => {
    const v = headers.get(name);
    return v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
  };
  const info = {
    limitRequests: num('x-ratelimit-limit-requests'),
    remainingRequests: num('x-ratelimit-remaining-requests'),
    resetRequests: headers.get('x-ratelimit-reset-requests') || null,
    limitTokens: num('x-ratelimit-limit-tokens'),
    remainingTokens: num('x-ratelimit-remaining-tokens'),
    resetTokens: headers.get('x-ratelimit-reset-tokens') || null,
  };
  return Object.values(info).some((v) => v != null) ? info : null;
}

async function callApi(url, apiKey, init, timeoutMs, fetchImpl, onRateLimit) {
  if (!apiKey) throw new ProviderError('Add your API key in Settings to start dictating.', 'no_api_key');
  let res;
  try {
    res = await fetchImpl(url, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, ...(init.headers || {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new ProviderError('The speech service took too long. Try again.', 'timeout');
    }
    throw new ProviderError("Can't reach the speech service. Check your internet connection.", 'network');
  }
  const rate = readRateLimit(res.headers);
  if (rate && onRateLimit) onRateLimit({ ...rate, endpoint: url.split('/').pop(), status: res.status, at: Date.now() });
  if (res.ok) return res.json();

  let detail = '';
  try {
    const body = await res.json();
    detail = body.error?.message || '';
  } catch {}
  if (res.status === 401 || res.status === 403) {
    throw new ProviderError('Your API key was rejected. Check it in Settings.', 'bad_api_key', res.status);
  }
  if (res.status === 429) {
    throw new ProviderError('Rate limit reached on your API plan. Wait a moment and try again.', 'rate_limited', 429);
  }
  if (res.status === 404 || /model/i.test(detail)) {
    throw new ProviderError(`Model not available: ${detail || res.status}. Pick another model in Settings.`, 'bad_model', res.status);
  }
  throw new ProviderError(`Speech service error (${res.status})${detail ? `: ${detail}` : ''}`, 'provider_error', res.status);
}

function createProvider({ getConfig, getApiKey, fetchImpl = globalThis.fetch, timeoutMs = 30000, onRateLimit }) {
  return {
    // filename and timeoutMs are for whole recordings, which are bigger and slower than a dictation
    async transcribe({ audio, mimeType, language, prompt, filename, timeoutMs: callTimeoutMs }) {
      const { baseUrl, sttModel } = resolveProvider(getConfig());
      const type = mimeType.split(';')[0];
      const ext = type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : type.includes('mpeg') || type.includes('mp3') ? 'mp3'
        : type.includes('flac') ? 'flac' : type.includes('mp4') || type.includes('m4a') ? 'm4a' : 'webm';
      const form = new FormData();
      form.append('file', new Blob([audio], { type }), filename || `speech.${ext}`);
      form.append('model', sttModel);
      form.append('response_format', 'json');
      form.append('temperature', '0');
      if (language && language !== 'auto') form.append('language', language);
      if (prompt) form.append('prompt', prompt.slice(0, 800));
      const data = await callApi(`${baseUrl}/audio/transcriptions`, getApiKey(), { method: 'POST', body: form }, callTimeoutMs || timeoutMs, fetchImpl, onRateLimit);
      return String(data.text || '').trim();
    },

    async complete(messages, { maxTokens = 2048, timeoutMs: callTimeoutMs } = {}) {
      const { baseUrl, llmModel, effort } = resolveProvider(getConfig());
      if (!llmModel) throw new ProviderError('Pick a writing model in Settings.', 'bad_model');
      const body = { model: llmModel, messages, temperature: 0, max_tokens: maxTokens };
      if (/gpt-oss|^o\d/.test(llmModel)) body.reasoning_effort = effort;
      const data = await callApi(
        `${baseUrl}/chat/completions`,
        getApiKey(),
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
        callTimeoutMs || timeoutMs,
        fetchImpl,
        onRateLimit,
      );
      return String(data.choices?.[0]?.message?.content || '').trim();
    },

    // some self-hosted servers have no /models, treat that as "unknown" rather than an error
    async testKey(apiKey, config) {
      const { baseUrl } = resolveProvider(config || getConfig());
      try {
        const data = await callApi(`${baseUrl}/models`, apiKey, { method: 'GET' }, 15000, fetchImpl);
        return Array.isArray(data.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
      } catch (err) {
        if (err.code === 'bad_model' && err.status === 404) return [];
        throw err;
      }
    },
  };
}

module.exports = { createProvider, resolveProvider, readRateLimit, ProviderError, PRESETS, MODELS, DEFAULT_MODEL };
