'use strict';

const { categorize } = require('./categories');

const MAX_RECORDING_MS = 6 * 60 * 1000;
const MIN_RECORDING_MS = 350;
const SILENCE_LEVEL = 0.012;

class DictationController {
  constructor(deps) {
    this.deps = deps;
    this.state = 'idle';
    this.session = null;
    this.seq = 0;
    this.maxTimer = null;
    this.lastText = '';
  }

  start(mode = 'dictate', source = 'hold') {
    const { deps } = this;
    if (this.state !== 'idle') return false;
    if (!deps.isSignedIn()) {
      deps.flowbar.flash('error', 'Add your API key to start');
      deps.showSignIn();
      return false;
    }
    const settings = deps.getSettings();
    const session = {
      id: ++this.seq,
      mode,
      source,
      cancelled: false,
      context: deps.getFrontApp().catch(() => ({ appName: '', title: '' })),
      selection: Promise.resolve(''),
    };
    if (mode === 'command') {
      session.selection = deps.hotkeys
        .waitForModifiersReleased()
        .then(() => deps.typer.copySelection())
        .catch(() => '');
    }
    this.session = session;
    this.state = 'recording';
    deps.flowbar.startRecording({ deviceId: settings.micDeviceId, sounds: settings.sounds, mode, source });
    clearTimeout(this.maxTimer);
    this.maxTimer = setTimeout(() => this.stop(), MAX_RECORDING_MS);
    return true;
  }

  stop() {
    if (this.state !== 'recording') return false;
    clearTimeout(this.maxTimer);
    this.state = 'processing';
    this.deps.flowbar.stopRecording();
    return true;
  }

  toggle(mode = 'dictate') {
    if (this.state === 'recording') return this.stop();
    if (this.state === 'idle') return this.start(mode, 'toggle');
    return false;
  }

  cancel(reason = 'user') {
    clearTimeout(this.maxTimer);
    if (this.state === 'idle') return;
    if (this.session) this.session.cancelled = true;
    if (this.state === 'recording') this.deps.flowbar.cancelRecording();
    this.state = 'idle';
    this.session = null;
    if (reason === 'user') this.deps.flowbar.flash('info', 'Cancelled');
    else this.deps.flowbar.idle();
  }

  recorderFailed(message) {
    clearTimeout(this.maxTimer);
    this.state = 'idle';
    this.session = null;
    this.deps.flowbar.flash('error', message || 'Microphone unavailable');
  }

  async handleAudio({ buffer, mimeType, durationMs, peak }) {
    const { deps } = this;
    const session = this.session;
    if (!session || session.cancelled || this.state !== 'processing') return;
    const finish = () => {
      if (this.session === session) {
        this.state = 'idle';
        this.session = null;
      }
    };

    if (durationMs < MIN_RECORDING_MS) {
      finish();
      if (session.source === 'hold') deps.flowbar.flash('info', `Hold ${deps.holdKeyLabel()} while you speak`);
      else deps.flowbar.idle();
      return;
    }
    if (peak < SILENCE_LEVEL) {
      finish();
      deps.flowbar.flash('error', 'No speech heard. Check your mic.');
      return;
    }

    deps.flowbar.processing(session.mode);
    try {
      const settings = deps.getSettings();
      const context = await session.context;
      const category = categorize(context);
      const payload = {
        audio: Buffer.from(buffer).toString('base64'),
        mimeType,
        durationMs: Math.round(durationMs),
        appName: context.appName || '',
        category,
        style: settings.styles?.[category] || 'casual',
        language: settings.language || 'auto',
        outputLanguage: settings.outputLanguage || 'same',
        customInstructions: settings.customInstructions || '',
      };
      let result;
      if (session.mode === 'command') {
        payload.selectedText = await session.selection;
        result = await deps.api.command(payload);
      } else {
        result = await deps.api.dictate(payload);
      }
      if (session.cancelled) return;
      if (result.usage) deps.onUsage(result.usage);
      const text = result.text || '';
      if (!text.trim()) {
        deps.flowbar.flash('error', 'No speech detected');
        return;
      }

      await deps.hotkeys.waitForModifiersReleased();
      let pasted = true;
      try {
        await deps.typer.pasteText(text);
      } catch (err) {
        pasted = false;
        deps.copyToClipboard(text);
        console.warn('[dictation] paste failed:', err.message);
      }
      this.lastText = text;
      if (settings.saveHistory) {
        deps.history.add({
          text,
          raw: result.raw || result.instruction || '',
          mode: session.mode,
          appName: context.appName || '',
          category,
          words: result.words || 0,
          durationMs: Math.round(durationMs),
        });
        deps.onHistoryChanged();
      }
      deps.flowbar.result({ text, words: result.words || 0, pasted, mode: session.mode, source: session.source });
    } catch (err) {
      if (session.cancelled) return;
      if (err.code === 'no_api_key' || err.code === 'bad_api_key') {
        deps.flowbar.flash('error', err.message);
        deps.showSignIn();
      } else {
        deps.flowbar.flash('error', err.message || 'Something went wrong');
      }
    } finally {
      finish();
    }
  }
}

module.exports = { DictationController, MIN_RECORDING_MS, SILENCE_LEVEL };
