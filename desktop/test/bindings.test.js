'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Keymap, mouseCode } = require('../src/main/bindings');
const { HoldDetector } = require('../src/main/holdDetector');

// Subset of uiohook-napi's UiohookKey table (same codes).
const K = {
  Escape: 1, A: 30, Z: 44, X: 45, C: 46, V: 47, Space: 57, Enter: 28, F13: 91, Semicolon: 39,
  Ctrl: 29, CtrlRight: 3613, Alt: 56, AltRight: 3640, Shift: 42, ShiftRight: 54, Meta: 3675, MetaRight: 3676,
  ArrowUp: 57416, Numpad5: 76,
};

test('labels read naturally on each platform', () => {
  const win = new Keymap(K, 'win32');
  const mac = new Keymap(K, 'darwin');
  assert.equal(win.label([K.Space, K.Shift, K.Ctrl]), 'Ctrl + Shift + Space', 'modifiers first');
  assert.equal(win.label([K.CtrlRight]), 'Right Ctrl');
  assert.equal(mac.label([K.AltRight]), 'Right ⌥');
  assert.equal(mac.label([K.Meta, K.Shift, K.Space]), '⇧ Shift + ⌘ Cmd + Space', 'Apple order: ⌃ ⌥ ⇧ ⌘');
  assert.equal(win.label([mouseCode(4)]), 'Mouse back');
  assert.equal(win.label([K.Ctrl, mouseCode(1)]), 'Ctrl + Left click');
  assert.equal(win.label([]), 'Off');
});

test('validation blocks bindings that would break typing or clicking', () => {
  const km = new Keymap(K, 'win32');
  assert.equal(km.validate([]), null, 'empty means off');
  assert.equal(km.validate([K.CtrlRight]), null);
  assert.equal(km.validate([K.F13]), null);
  assert.equal(km.validate([mouseCode(5)]), null);
  assert.equal(km.validate([K.Ctrl, mouseCode(1)]), null);
  assert.match(km.validate([K.A]), /get in the way of typing/);
  assert.match(km.validate([K.Space]), /get in the way/);
  assert.match(km.validate([K.Numpad5]), /get in the way/);
  assert.match(km.validate([mouseCode(1)]), /block normal clicking/);
  assert.match(km.validate([K.Escape]), /cancel/);
  assert.match(km.validate([K.Ctrl, K.Alt, K.Shift, K.Meta, K.A]), /at most 4/);
});

test('converts to Electron accelerators only when it can', () => {
  const win = new Keymap(K, 'win32');
  const mac = new Keymap(K, 'darwin');
  assert.equal(win.toAccelerator([K.Ctrl, K.Shift, K.Space]), 'Control+Shift+Space');
  assert.equal(mac.toAccelerator([K.Meta, K.Shift, K.Space]), 'Command+Shift+Space');
  assert.equal(win.toAccelerator([K.Alt, K.Semicolon]), 'Alt+;');
  assert.equal(win.toAccelerator([K.CtrlRight, K.ArrowUp]), 'Control+Up');
  assert.equal(win.toAccelerator([K.CtrlRight]), null, 'single modifier needs the raw hook');
  assert.equal(win.toAccelerator([K.Ctrl, mouseCode(4)]), null, 'mouse needs the raw hook');
  assert.equal(win.toAccelerator([K.Ctrl, K.Numpad5]), null);
});

test('defaults differ per platform and are valid', () => {
  for (const platform of ['darwin', 'win32']) {
    const km = new Keymap(K, platform);
    const d = km.defaults();
    for (const codes of Object.values(d)) assert.equal(km.validate(codes), null);
  }
  assert.deepEqual(new Keymap(K, 'darwin').defaults().hold, [K.AltRight]);
  assert.deepEqual(new Keymap(K, 'win32').defaults().hold, [K.CtrlRight]);
  const win = new Keymap(K, 'win32').defaults();
  assert.deepEqual(win.enter, [], 'Press Enter starts unassigned');
  assert.deepEqual(win.pasteLast, [K.Alt, K.Shift, K.Z]);
  assert.deepEqual(win.copyLast, [K.Alt, K.Shift, K.X]);
});

test('a mouse button works as a hold-to-talk key', () => {
  const events = [];
  let t = 0;
  const d = new HoldDetector({ combo: [mouseCode(4)], onStart: () => events.push('start'), onEnd: (ms) => events.push(`end:${ms}`), onCancel: () => events.push('cancel'), now: () => t });
  d.keyDown(mouseCode(4));
  t = 1500;
  d.keyUp(mouseCode(4));
  assert.deepEqual(events, ['start', 'end:1500']);
});
