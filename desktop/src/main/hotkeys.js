'use strict';

const { globalShortcut, systemPreferences } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const { HoldDetector } = require('./holdDetector');
const { Keymap, mouseCode, isMouse } = require('./bindings');

const isMac = process.platform === 'darwin';
const keymap = new Keymap(UiohookKey);

const ACTION_LABELS = {
  hold: 'Push to talk',
  toggle: 'Hands-free mode',
  enter: 'Press Enter',
  command: 'Command mode',
  pasteLast: 'Paste last transcript',
  copyLast: 'Copy last transcript',
};
const ACTION_NAMES = Object.keys(ACTION_LABELS);
const PRESS_ACTIONS = ACTION_NAMES.filter((name) => name !== 'hold');

class Hotkeys {
  constructor({ onHoldStart, onHoldEnd, onHoldCancel, onEscape, onPress }) {
    this.handlers = { onHoldStart, onHoldEnd, onHoldCancel, onEscape, onPress };
    this.started = false;
    this.pressed = new Set();
    this.recorder = null;
    this.trustTimer = null;

    this.hold = new HoldDetector({
      combo: [],
      onStart: () => this.handlers.onHoldStart(),
      onEnd: (ms) => this.handlers.onHoldEnd(ms),
      onCancel: (reason) => this.handlers.onHoldCancel(reason),
    });
    this.presses = {};
    for (const name of PRESS_ACTIONS) {
      this.presses[name] = new HoldDetector({
        combo: [],
        onStart: () => this.handlers.onPress(name),
        onEnd: () => {},
        onCancel: () => {},
        shortcutGraceMs: 0,
      });
    }
    this.detectors = [this.hold, ...Object.values(this.presses)];

    uIOhook.on('keydown', (e) => this.down(e.keycode));
    uIOhook.on('keyup', (e) => this.up(e.keycode));
    uIOhook.on('mousedown', (e) => this.down(mouseCode(e.button)));
    uIOhook.on('mouseup', (e) => this.up(mouseCode(e.button)));
  }

  static hasAccessibility(prompt = false) {
    if (!isMac) return true;
    return systemPreferences.isTrustedAccessibilityClient(prompt);
  }

  // on macOS the hook gets nothing until Accessibility is granted
  startHook(onReady) {
    if (this.started) return true;
    if (!Hotkeys.hasAccessibility(false)) {
      clearInterval(this.trustTimer);
      this.trustTimer = setInterval(() => {
        if (Hotkeys.hasAccessibility(false)) {
          clearInterval(this.trustTimer);
          this.startHook(onReady);
        }
      }, 2000);
      return false;
    }
    try {
      uIOhook.start();
      this.started = true;
      onReady?.();
      return true;
    } catch (err) {
      console.error('[hotkeys] input hook failed to start:', err);
      return false;
    }
  }

  down(code) {
    if (this.recorder) {
      this.recorder.down(code);
      return;
    }
    this.pressed.add(code);
    if (code === UiohookKey.Escape) this.handlers.onEscape();
    for (const d of this.detectors) d.keyDown(code);
  }

  up(code) {
    if (this.recorder) {
      this.recorder.up(code);
      return;
    }
    this.pressed.delete(code);
    for (const d of this.detectors) d.keyUp(code);
  }

  apply(bindings) {
    const errors = [];
    const b = { ...keymap.defaults(), ...(bindings || {}) };
    for (const name of ACTION_NAMES) {
      const problem = keymap.validate(b[name]);
      if (problem) errors.push(`${ACTION_LABELS[name]}: ${problem}`);
    }
    this.hold.setCombo(b.hold || []);

    globalShortcut.unregisterAll();
    for (const name of PRESS_ACTIONS) {
      const codes = b[name] || [];
      const detector = this.presses[name];
      const accelerator = keymap.toAccelerator(codes);
      if (accelerator) {
        let ok = false;
        try {
          ok = globalShortcut.register(accelerator, () => this.handlers.onPress(name));
        } catch {
          ok = false;
        }
        if (ok) {
          detector.setCombo([]);
          continue;
        }
        if (!this.started) errors.push(`${ACTION_LABELS[name]}: ${keymap.label(codes)} is already used by another app.`);
      }
      detector.setCombo(codes);
    }
    return errors;
  }

  record({ onProgress, timeoutMs = 15000 } = {}) {
    this.cancelRecording();
    if (!this.started) {
      return Promise.reject(new Error(isMac ? 'Allow Accessibility for TalkPeak first (Settings → Permissions).' : 'Keyboard hook is not running.'));
    }
    return new Promise((resolve) => {
      const held = new Set();
      let peak = [];
      const finish = (value) => {
        clearTimeout(timer);
        this.recorder = null;
        this.pressed.clear();
        for (const d of this.detectors) d.reset();
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      this.recorder = {
        down: (code) => {
          if (code === UiohookKey.Escape && held.size === 0) return finish(null);
          // a bare click is the user hitting Cancel
          if (isMouse(code) && (code === mouseCode(1) || code === mouseCode(2)) && held.size === 0) return undefined;
          held.add(code);
          if (held.size >= peak.length) {
            peak = keymap.sort(held);
            onProgress?.(keymap.label(peak));
          }
          return undefined;
        },
        up: (code) => {
          if (!held.has(code)) return;
          held.delete(code);
          if (peak.length) finish(peak);
        },
        cancel: () => finish(null),
      };
    });
  }

  cancelRecording() {
    this.recorder?.cancel();
  }

  anyModifierDown() {
    for (const k of this.pressed) if (keymap.isModifier(k)) return true;
    return false;
  }

  // otherwise our Ctrl+V can arrive as Ctrl+Shift+V
  async waitForModifiersReleased(maxMs = 1500) {
    if (!this.started) return;
    const until = Date.now() + maxMs;
    while (this.anyModifierDown() && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 25));
    }
    if (this.anyModifierDown()) this.pressed.clear();
  }

  dispose() {
    clearInterval(this.trustTimer);
    globalShortcut.unregisterAll();
    if (this.started) {
      try { uIOhook.stop(); } catch {}
    }
  }
}

module.exports = { Hotkeys, keymap, ACTION_NAMES };
