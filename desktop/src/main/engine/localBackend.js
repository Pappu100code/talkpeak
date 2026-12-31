'use strict';

const { buildCleanupMessages, buildRewriteMessages, buildSummaryMessages, tidyModelOutput } = require('./prompts');
const { applySnippets, countWords, weekStart } = require('./text');

function dayStart(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

const MAX_WORDS = 1000;
const MAX_SNIPPETS = 200;

class LocalError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

class LocalBackend {
  constructor({ provider, libraryStore, statsStore }) {
    this.provider = provider;
    this.library = libraryStore;
    this.stats = statsStore;
  }

  usage(now = new Date()) {
    const s = this.stats.get();
    const start = weekStart(now);
    const week = s.weekStart === start ? s.weekWords : 0;
    const today = s.dayStart === dayStart(now);
    return {
      wordsToday: today ? s.dayWords || 0 : 0,
      sessionsToday: today ? s.daySessions || 0 : 0,
      wordsThisWeek: week,
      weeklyLimit: null,
      remaining: null,
      resetsAt: new Date(start + 7 * 864e5).toISOString(),
      totalWords: s.totalWords,
      totalSessions: s.totalSessions,
    };
  }

  record(words, now = new Date()) {
    const s = this.stats.get();
    const start = weekStart(now);
    const day = dayStart(now);
    const sameDay = s.dayStart === day;
    this.stats.replace({
      weekStart: start,
      weekWords: (s.weekStart === start ? s.weekWords : 0) + words,
      dayStart: day,
      dayWords: (sameDay ? s.dayWords || 0 : 0) + words,
      daySessions: (sameDay ? s.daySessions || 0 : 0) + 1,
      totalWords: s.totalWords + words,
      totalSessions: s.totalSessions + 1,
    });
  }

  async me() {
    return { user: null, usage: this.usage() };
  }

  nextId() {
    const lib = this.library.get();
    const id = lib.nextId || 1;
    lib.nextId = id + 1;
    return id;
  }

  async dictionary() {
    const words = [...this.library.get().words].sort((a, b) => a.word.localeCompare(b.word));
    return { words };
  }

  async addWord(raw) {
    const word = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    if (!word) throw new LocalError('Enter a word or name.', 'invalid_word');
    const lib = this.library.get();
    const existing = lib.words.find((w) => w.word.toLowerCase() === word.toLowerCase());
    if (existing) return { word: existing };
    if (lib.words.length >= MAX_WORDS) throw new LocalError(`Your dictionary is full (${MAX_WORDS} words).`, 'limit');
    const entry = { id: this.nextId(), word };
    lib.words.push(entry);
    this.library.replace(lib);
    return { word: entry };
  }

  async removeWord(id) {
    const lib = this.library.get();
    lib.words = lib.words.filter((w) => w.id !== Number(id));
    this.library.replace(lib);
    return { ok: true };
  }

  async snippets() {
    const snippets = [...this.library.get().snippets].sort((a, b) => a.trigger.localeCompare(b.trigger));
    return { snippets };
  }

  async saveSnippet(rawTrigger, rawExpansion) {
    const trigger = String(rawTrigger || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const expansion = String(rawExpansion || '').trim().slice(0, 4000);
    if (!trigger || trigger.split(' ').length > 8) throw new LocalError('Enter a trigger phrase of 1 to 8 words.', 'invalid_trigger');
    if (!expansion) throw new LocalError('Enter the text the snippet should insert.', 'invalid_expansion');
    const lib = this.library.get();
    let entry = lib.snippets.find((s) => s.trigger.toLowerCase() === trigger.toLowerCase());
    if (entry) {
      entry.expansion = expansion;
    } else {
      if (lib.snippets.length >= MAX_SNIPPETS) throw new LocalError(`You can save up to ${MAX_SNIPPETS} snippets.`, 'limit');
      entry = { id: this.nextId(), trigger, expansion };
      lib.snippets.push(entry);
    }
    this.library.replace(lib);
    return { snippet: entry };
  }

  async removeSnippet(id) {
    const lib = this.library.get();
    lib.snippets = lib.snippets.filter((s) => s.id !== Number(id));
    this.library.replace(lib);
    return { ok: true };
  }

  async dictate(payload) {
    const audio = Buffer.from(payload.audio, 'base64');
    const lib = this.library.get();
    const dictionary = lib.words.map((w) => w.word);

    const t0 = Date.now();
    const raw = await this.provider.transcribe({
      audio,
      mimeType: payload.mimeType,
      language: payload.language,
      prompt: dictionary.join(', '),
    });
    const sttMs = Date.now() - t0;
    if (!raw) return { text: '', raw: '', words: 0, timings: { sttMs, llmMs: 0 }, usage: this.usage() };

    let text = raw;
    let llmMs = 0;
    try {
      const t1 = Date.now();
      const cleaned = tidyModelOutput(
        await this.provider.complete(
          buildCleanupMessages({
            transcript: raw,
            style: payload.style,
            category: payload.category,
            appName: payload.appName,
            dictionary,
            outputLanguage: payload.outputLanguage,
            customInstructions: payload.customInstructions,
            appInstructions: payload.appInstructions,
          }),
          { maxTokens: Math.min(4096, 200 + raw.length * 2) },
        ),
      );
      llmMs = Date.now() - t1;
      // much longer than the transcript means the model answered it instead of cleaning it
      const limit = payload.outputLanguage && payload.outputLanguage !== 'same' ? raw.length * 3 + 300 : raw.length * 2 + 200;
      const answeredInstead = cleaned.length > limit;
      const droppedEverything = !cleaned && countWords(raw) > 3;
      if (!answeredInstead && !droppedEverything) text = cleaned;
    } catch (err) {
      if (err.code === 'bad_api_key' || err.code === 'no_api_key') throw err;
      console.warn('[local] cleanup failed, using raw transcript:', err.message);
    }

    text = applySnippets(text, lib.snippets);
    const words = countWords(text);
    this.record(words);
    return { text, raw, words, timings: { sttMs, llmMs }, usage: this.usage() };
  }

  async rewrite({ text, action, language }) {
    const source = String(text || '').trim().slice(0, 8000);
    if (!source) throw new LocalError('There is no text to rewrite.', 'empty');
    const out = tidyModelOutput(await this.provider.complete(
      buildRewriteMessages({ text: source, action, language }),
      { maxTokens: Math.min(4096, 200 + source.length * 2) },
    ));
    if (!out) throw new LocalError('The rewrite came back empty. Try again.', 'empty');
    return { text: out, words: countWords(out) };
  }

  // one piece of a longer recording; the dictionary still helps with names
  async transcribePart({ audio, mimeType, filename, language }) {
    const prompt = this.library.get().words.map((w) => w.word).join(', ');
    const text = await this.provider.transcribe({ audio, mimeType, filename, language, prompt, timeoutMs: 180000 });
    return { text, words: countWords(text) };
  }

  // long transcripts are summarized a few thousand words at a time, then the notes are summarized together
  async summarize(text) {
    const source = String(text || '').trim();
    if (!source) throw new LocalError('There is no transcript to summarize.', 'empty');
    const words = source.split(/\s+/);
    const size = 3000;
    let notes = source;
    if (words.length > size) {
      const parts = [];
      for (let i = 0; i < words.length; i += size) {
        const part = words.slice(i, i + size).join(' ');
        parts.push(tidyModelOutput(await this.provider.complete(buildSummaryMessages({ text: part, partial: true }), { maxTokens: 1200, timeoutMs: 120000 })));
      }
      notes = parts.join('\n\n');
    }
    const out = tidyModelOutput(await this.provider.complete(buildSummaryMessages({ text: notes }), { maxTokens: 1500, timeoutMs: 120000 }));
    if (!out) throw new LocalError('The summary came back empty. Try again.', 'empty');
    return { text: out };
  }
}

LocalBackend.LIBRARY_DEFAULTS = { words: [], snippets: [], nextId: 1 };
LocalBackend.STATS_DEFAULTS = { weekStart: 0, weekWords: 0, dayStart: 0, dayWords: 0, daySessions: 0, totalWords: 0, totalSessions: 0 };

module.exports = { LocalBackend, LocalError };
