'use strict';

// mouse buttons share the code space with uiohook keycodes
const MOUSE_BASE = 0x10000;
const mouseCode = (button) => MOUSE_BASE + button;
const isMouse = (code) => code >= MOUSE_BASE;

const MODIFIER_NAMES = ['Ctrl', 'CtrlRight', 'Alt', 'AltRight', 'Shift', 'ShiftRight', 'Meta', 'MetaRight'];

const TYPING_KEY = /^([A-Z0-9]|Numpad.*|Space|Enter|Tab|Backspace|Delete|Semicolon|Equal|Comma|Minus|Period|Slash|Backquote|BracketLeft|BracketRight|Backslash|Quote|Arrow.*|Home|End|PageUp|PageDown|Insert)$/;

const ACCELERATOR_KEY = {
  Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Escape: 'Escape',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Semicolon: ';', Equal: '=', Comma: ',', Minus: '-', Period: '.', Slash: '/', Backquote: '`',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Quote: "'",
};

class Keymap {
  constructor(UiohookKey, platform = process.platform) {
    this.codes = UiohookKey;
    this.platform = platform;
    this.names = new Map();
    for (const [name, code] of Object.entries(UiohookKey)) {
      if (!this.names.has(code)) this.names.set(code, name);
    }
    this.modifierCodes = new Set(MODIFIER_NAMES.map((n) => UiohookKey[n]).filter((c) => c !== undefined));
  }

  name(code) {
    return isMouse(code) ? `Mouse${code - MOUSE_BASE}` : this.names.get(code) || `Key${code}`;
  }

  isModifier(code) {
    return this.modifierCodes.has(code);
  }

  labelOne(code) {
    const mac = this.platform === 'darwin';
    if (isMouse(code)) {
      const b = code - MOUSE_BASE;
      return { 1: 'Left click', 2: 'Right click', 3: 'Middle click', 4: 'Mouse back', 5: 'Mouse forward' }[b] || `Mouse ${b}`;
    }
    const n = this.name(code);
    const labels = {
      Ctrl: mac ? '⌃ Control' : 'Ctrl',
      CtrlRight: mac ? 'Right ⌃' : 'Right Ctrl',
      Alt: mac ? '⌥ Option' : 'Alt',
      AltRight: mac ? 'Right ⌥' : 'Right Alt',
      Shift: mac ? '⇧ Shift' : 'Shift',
      ShiftRight: mac ? 'Right ⇧' : 'Right Shift',
      Meta: mac ? '⌘ Cmd' : 'Win',
      MetaRight: mac ? 'Right ⌘' : 'Right Win',
      ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
      Escape: 'Esc', Backquote: '`', Semicolon: ';', Equal: '=', Comma: ',', Minus: '-', Period: '.',
      Slash: '/', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Quote: "'", CapsLock: 'Caps Lock',
      PageUp: 'Page Up', PageDown: 'Page Down', PrintScreen: 'Print Screen', ScrollLock: 'Scroll Lock',
    };
    if (labels[n]) return labels[n];
    if (n.startsWith('Numpad')) return `Num ${n.slice(6)}`;
    return n;
  }

  sort(codes) {
    const order = (c) => {
      const i = MODIFIER_NAMES.indexOf(this.name(c));
      if (i >= 0) return i;
      return isMouse(c) ? 200 : 100;
    };
    return [...new Set(codes)].sort((a, b) => order(a) - order(b) || a - b);
  }

  label(codes) {
    if (!codes || codes.length === 0) return 'Off';
    return this.sort(codes).map((c) => this.labelOne(c)).join(' + ');
  }

  validate(codes) {
    if (!Array.isArray(codes) || codes.length === 0) return null;
    if (codes.length > 4) return 'Use at most 4 keys.';
    if (codes.some((c) => !Number.isInteger(c) || c <= 0)) return 'That shortcut is not valid.';
    if (codes.length === 1) {
      const [c] = codes;
      if (isMouse(c) && (c === mouseCode(1) || c === mouseCode(2))) return 'Left and right click alone would block normal clicking. Add a key, or use another mouse button.';
      const n = this.name(c);
      if (n === 'Escape') return 'Esc is used to cancel dictation.';
      if (!isMouse(c) && TYPING_KEY.test(n)) return `"${this.labelOne(c)}" on its own would get in the way of typing. Add a modifier like Ctrl or Alt.`;
    }
    return null;
  }

  // a registered accelerator doesn't leak the keystroke into the focused app
  toAccelerator(codes) {
    if (!codes || codes.length < 2 || codes.some(isMouse)) return null;
    const mods = [];
    const keys = [];
    for (const c of codes) {
      const n = this.name(c);
      if (n.startsWith('Ctrl')) mods.push('Control');
      else if (n.startsWith('Alt')) mods.push('Alt');
      else if (n.startsWith('Shift')) mods.push('Shift');
      else if (n.startsWith('Meta')) mods.push(this.platform === 'darwin' ? 'Command' : 'Super');
      else keys.push(n);
    }
    if (keys.length !== 1 || mods.length === 0) return null;
    const k = keys[0];
    let key = null;
    if (/^[A-Z0-9]$/.test(k) || /^F([1-9]|1[0-9]|2[0-4])$/.test(k)) key = k;
    else if (ACCELERATOR_KEY[k]) key = ACCELERATOR_KEY[k];
    if (!key) return null;
    return [...new Set(mods)].concat(key).join('+');
  }

  defaults() {
    const k = this.codes;
    const mac = this.platform === 'darwin';
    return {
      hold: [mac ? k.AltRight : k.CtrlRight],
      toggle: [mac ? k.Meta : k.Ctrl, k.Shift, k.Space],
      enter: [],
      command: [k.Alt, k.Shift, k.Space],
      pasteLast: [k.Alt, k.Shift, k.Z],
      copyLast: [k.Alt, k.Shift, k.X],
    };
  }
}

module.exports = { Keymap, MOUSE_BASE, mouseCode, isMouse };
