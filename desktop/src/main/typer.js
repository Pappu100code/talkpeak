'use strict';

const { clipboard } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOD = process.platform === 'darwin' ? UiohookKey.Meta : UiohookKey.Ctrl;

function snapshotClipboard() {
  const snap = {};
  try {
    const text = clipboard.readText();
    const html = clipboard.readHTML();
    const rtf = clipboard.readRTF();
    const image = clipboard.readImage();
    if (text) snap.text = text;
    if (html) snap.html = html;
    if (rtf) snap.rtf = rtf;
    if (image && !image.isEmpty()) snap.image = image;
  } catch {}
  return snap;
}

function restoreClipboard(snap) {
  if (Object.keys(snap).length === 0) clipboard.clear();
  else clipboard.write(snap);
}

// paste instead of typing keystrokes, so any language and emoji work
async function pasteText(text, { keepInClipboard = false } = {}) {
  const previous = snapshotClipboard();
  clipboard.writeText(text);
  await sleep(40);
  uIOhook.keyTap(UiohookKey.V, [MOD]);
  if (keepInClipboard) return;
  await sleep(500);
  if (clipboard.readText() === text) restoreClipboard(previous);
}

function pressEnter() {
  uIOhook.keyTap(UiohookKey.Enter);
}

async function copySelection() {
  const previous = snapshotClipboard();
  const sentinel = `\u200b__talkpeak_${Date.now()}__`;
  clipboard.writeText(sentinel);
  await sleep(30);
  uIOhook.keyTap(UiohookKey.C, [MOD]);
  let selected = '';
  for (let i = 0; i < 8; i++) {
    await sleep(40);
    const now = clipboard.readText();
    if (now !== sentinel) {
      selected = now;
      break;
    }
  }
  restoreClipboard(previous);
  return selected;
}

module.exports = { pasteText, pressEnter, copySelection };
