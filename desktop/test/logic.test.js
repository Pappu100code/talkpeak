'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { HoldDetector } = require('../src/main/holdDetector');
const { categorize, appRulesFor } = require('../src/main/categories');
const { JsonStore, History } = require('../src/main/store');
const { DictationController } = require('../src/main/dictation');

function detector(combo, clock = { t: 0 }) {
  const events = [];
  const d = new HoldDetector({
    combo,
    onStart: () => events.push('start'),
    onEnd: (ms) => events.push(`end:${ms}`),
    onCancel: (r) => events.push(`cancel:${r}`),
    now: () => clock.t,
  });
  return { d, events, clock };
}

test('hold detector: single key press and release', () => {
  const { d, events, clock } = detector([100]);
  d.keyDown(100);
  d.keyDown(100); // key repeat ignored
  clock.t = 1200;
  d.keyUp(100);
  assert.deepEqual(events, ['start', 'end:1200']);
});

test('hold detector: combo needs all keys and ends on first release', () => {
  const { d, events, clock } = detector([1, 2]);
  d.keyDown(1);
  assert.deepEqual(events, []);
  d.keyDown(2);
  clock.t = 500;
  d.keyUp(1);
  d.keyUp(2);
  assert.deepEqual(events, ['start', 'end:500']);
});

test('hold detector: another key soon after start means a shortcut, not dictation', () => {
  const { d, events, clock } = detector([100]);
  d.keyDown(100);
  clock.t = 100;
  d.keyDown(46); // e.g. Ctrl+C
  d.keyUp(46);
  d.keyUp(100);
  assert.deepEqual(events, ['start', 'cancel:shortcut']);
  // Next clean press works again.
  d.keyDown(100);
  clock.t = 2000;
  d.keyUp(100);
  assert.deepEqual(events, ['start', 'cancel:shortcut', 'start', 'end:1900']);
});

test('hold detector: does not start while another key is already held', () => {
  const { d, events } = detector([100]);
  d.keyDown(42);
  d.keyDown(100);
  d.keyUp(100);
  assert.deepEqual(events, []);
});

test('hold detector: recovers from a missed key-up', () => {
  const { d, events, clock } = detector([100]);
  d.keyDown(42); // key-up for 42 never arrives
  clock.t = 20000;
  d.keyDown(100);
  assert.deepEqual(events, ['start']);
});

test('categorize uses app names and browser window titles', () => {
  assert.equal(categorize({ appName: 'Slack' }), 'chat');
  assert.equal(categorize({ appName: 'OUTLOOK.EXE' }), 'email');
  assert.equal(categorize({ appName: 'chrome', title: 'Inbox (3) - me@x.com - Gmail - Google Chrome' }), 'email');
  assert.equal(categorize({ appName: 'Code' }), 'code');
  assert.equal(categorize({ appName: 'Google Chrome', title: 'ChatGPT' }), 'ai');
  assert.equal(categorize({ appName: 'WINWORD' }), 'docs');
  assert.equal(categorize({ appName: 'Finder' }), 'other');
  assert.equal(categorize({}), 'other');
});

test('JsonStore merges defaults and persists; History caps and removes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-'));
  const file = path.join(dir, 's.json');
  const s = new JsonStore(file, { a: 1, nested: { x: 1, y: 2 } });
  s.set({ nested: { y: 3 } });
  const again = new JsonStore(file, { a: 1, b: 5, nested: { x: 1, y: 2 } });
  assert.deepEqual(again.get(), { a: 1, b: 5, nested: { x: 1, y: 3 } });

  fs.writeFileSync(file, '{corrupt');
  assert.deepEqual(new JsonStore(file, { a: 1 }).get(), { a: 1 }, 'corrupt file falls back to defaults');

  const h = new History(path.join(dir, 'h.json'));
  const first = h.add({ text: 'one' });
  for (let i = 0; i < 510; i++) h.add({ text: `n${i}` });
  assert.equal(h.list().length, 500);
  assert.equal(h.list()[0].text, 'n509');
  h.remove(h.list()[0].id);
  assert.equal(h.list()[0].text, 'n508');
  assert.ok(!h.list().some((i) => i.id === first.id));
  h.clear();
  assert.equal(h.list().length, 0);
});

test('app rules match the app name or a browser tab title', () => {
  const rules = [{ app: 'WhatsApp', rule: 'No full stop at the end' }, { app: 'Gmail', rule: 'Sign off with Thanks' }, { app: 'x', rule: 'too short to match' }];
  assert.equal(appRulesFor(rules, { appName: 'WhatsApp.exe' }), '- No full stop at the end');
  assert.equal(appRulesFor(rules, { appName: 'chrome', title: 'Inbox - Gmail - Google Chrome' }), '- Sign off with Thanks');
  assert.equal(appRulesFor(rules, { appName: 'Slack' }), '');
  assert.equal(appRulesFor(undefined, { appName: 'Slack' }), '');
});

test('History updates one item in place', () => {
  const h = new History(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-')), 'h.json'));
  const item = h.add({ text: 'helo world', words: 2 });
  assert.equal(h.update(item.id, { text: 'hello world' }).text, 'hello world');
  assert.equal(h.list()[0].text, 'hello world');
  assert.equal(h.list()[0].words, 2);
  assert.equal(h.update('missing', { text: 'x' }), null);
});

function fakeDeps(overrides = {}) {
  const log = [];
  const deps = {
    log,
    isSignedIn: () => true,
    getSettings: () => ({ micDeviceId: 'default', sounds: false, styles: { chat: 'very_casual' }, language: 'auto', saveHistory: true }),
    getFrontApp: async () => ({ appName: 'Slack', title: '' }),
    flowbar: {
      startRecording: () => log.push('fb:start'),
      stopRecording: () => log.push('fb:stop'),
      cancelRecording: () => log.push('fb:cancel'),
      processing: () => log.push('fb:processing'),
      flash: (kind, msg) => log.push(`fb:${kind}:${msg}`),
      result: ({ text, words, pasted }) => log.push(`fb:result:${words}:${pasted ? 'pasted' : 'copied'}:${text}`),
      idle: () => log.push('fb:idle'),
    },
    api: {
      dictate: async (p) => { log.push(`api:dictate:${p.category}:${p.style}:${p.appName}`); return { text: 'Hello there.', raw: 'um hello there', words: 2, usage: { wordsThisWeek: 2 } }; },
    },
    typer: { pasteText: async (t) => log.push(`paste:${t}`) },
    hotkeys: { waitForModifiersReleased: async () => {} },
    history: { add: (e) => log.push(`history:${e.text}`) },
    holdKeyLabel: () => 'Right Ctrl',
    copyToClipboard: (t) => log.push(`clip:${t}`),
    showSignIn: () => log.push('signin'),
    onUsage: () => log.push('usage'),
    onHistoryChanged: () => log.push('history-changed'),
    ...overrides,
  };
  return deps;
}

const audio = (ms, peak = 0.2) => ({ buffer: new Uint8Array([1, 2, 3]).buffer, mimeType: 'audio/webm', durationMs: ms, peak });

test('dictation: full flow sends context, pastes and saves history', async () => {
  const deps = fakeDeps();
  const c = new DictationController(deps);
  assert.equal(c.start('hold'), true);
  assert.equal(c.start('hold'), false, 'no double start');
  assert.equal(c.state, 'recording');
  c.stop();
  assert.equal(c.state, 'processing');
  await c.handleAudio(audio(2000));
  assert.equal(c.state, 'idle');
  assert.deepEqual(deps.log, [
    'fb:start', 'fb:stop', 'fb:processing', 'api:dictate:chat:very_casual:Slack', 'usage',
    'paste:Hello there.', 'history:Hello there.', 'history-changed', 'fb:result:2:pasted:Hello there.',
  ]);
  assert.equal(c.lastText, 'Hello there.');
});

test('dictation: short taps and silence are not sent', async () => {
  const deps = fakeDeps();
  const c = new DictationController(deps);
  c.start('hold');
  c.stop();
  await c.handleAudio(audio(100));
  c.start('toggle');
  c.stop();
  await c.handleAudio(audio(3000, 0.001));
  assert.ok(!deps.log.some((l) => l.startsWith('api:')));
  assert.ok(deps.log.includes('fb:info:Hold Right Ctrl while you speak'));
  assert.ok(deps.log.some((l) => l.startsWith('fb:error:No speech')));
  assert.equal(c.state, 'idle');
});

test('dictation: cancel during processing drops the result', async () => {
  let release;
  const deps = fakeDeps({ api: { dictate: () => new Promise((r) => { release = r; }) } });
  const c = new DictationController(deps);
  c.start();
  c.stop();
  const pending = c.handleAudio(audio(2000));
  await new Promise((r) => setImmediate(r));
  c.cancel('user');
  release({ text: 'late', words: 1 });
  await pending;
  assert.ok(!deps.log.some((l) => l.startsWith('paste:')));
  assert.equal(c.state, 'idle');
});

test('dictation: bad key sends you to setup; paste failure falls back to clipboard', async () => {
  const badKey = Object.assign(new Error('Your API key was rejected.'), { code: 'bad_api_key' });
  const deps = fakeDeps({ api: { dictate: async () => { throw badKey; } } });
  const c = new DictationController(deps);
  c.start(); c.stop();
  await c.handleAudio(audio(2000));
  assert.ok(deps.log.includes('signin'));
  assert.equal(c.state, 'idle');

  const deps2 = fakeDeps({ typer: { pasteText: async () => { throw new Error('no a11y'); } } });
  const c2 = new DictationController(deps2);
  c2.start(); c2.stop();
  await c2.handleAudio(audio(2000));
  assert.ok(deps2.log.includes('clip:Hello there.'));
  assert.ok(deps2.log.includes('fb:result:2:copied:Hello there.'));
});

test('dictation: with no text box focused the text is copied, not pasted', async () => {
  const deps = fakeDeps({ canType: async () => false });
  const c = new DictationController(deps);
  c.start('toggle');
  c.stop();
  await c.handleAudio(audio(2000));
  assert.ok(!deps.log.some((l) => l.startsWith('paste:')));
  assert.ok(deps.log.includes('clip:Hello there.'));
  assert.ok(deps.log.includes('fb:result:2:copied:Hello there.'));
});

test('dictation: hands-free toggle starts and stops', async () => {
  const deps = fakeDeps();
  const c = new DictationController(deps);
  assert.equal(c.toggle(), true);
  assert.equal(c.session.source, 'toggle');
  assert.equal(c.toggle(), true);
  assert.equal(c.state, 'processing');
  await c.handleAudio(audio(1500));
  assert.ok(deps.log.includes('paste:Hello there.'));
  assert.equal(c.state, 'idle');
});

test('dictation: signed-out users are sent to sign in', () => {
  const deps = fakeDeps({ isSignedIn: () => false });
  const c = new DictationController(deps);
  assert.equal(c.start(), false);
  assert.ok(deps.log.includes('signin'));
});
