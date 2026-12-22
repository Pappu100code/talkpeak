'use strict';

// Pressing another key right after the hold starts means a shortcut like Right Ctrl+C, not dictation.
class HoldDetector {
  constructor({ combo, onStart, onEnd, onCancel, shortcutGraceMs = 500, now = () => Date.now() }) {
    this.combo = new Set(combo);
    this.onStart = onStart;
    this.onEnd = onEnd;
    this.onCancel = onCancel;
    this.shortcutGraceMs = shortcutGraceMs;
    this.now = now;
    this.down = new Map();
    this.holding = false;
    this.startedAt = 0;
    this.poisoned = false;
  }

  setCombo(combo) {
    this.combo = new Set(combo);
    this.reset();
  }

  reset() {
    this.down.clear();
    this.holding = false;
    this.poisoned = false;
  }

  keyDown(code) {
    if (this.down.has(code)) return; // OS key repeat
    const now = this.now();
    // key-ups get lost on screen lock
    for (const [k, t] of this.down) if (now - t > 10000) this.down.delete(k);
    this.down.set(code, now);
    if (this.combo.has(code)) {
      const allDown = [...this.combo].every((k) => this.down.has(k));
      const extraKeys = [...this.down.keys()].some((k) => !this.combo.has(k));
      if (allDown && !this.holding && !extraKeys && !this.poisoned) {
        this.holding = true;
        this.startedAt = now;
        this.onStart();
      }
      return;
    }
    if (this.holding && now - this.startedAt < this.shortcutGraceMs) {
      this.holding = false;
      this.poisoned = true;
      this.onCancel('shortcut');
    }
  }

  keyUp(code) {
    this.down.delete(code);
    if (!this.combo.has(code)) return;
    if (this.holding) {
      this.holding = false;
      this.onEnd(this.now() - this.startedAt);
    }
    if (![...this.combo].some((k) => this.down.has(k))) this.poisoned = false;
  }
}

module.exports = { HoldDetector };
