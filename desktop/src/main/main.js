'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell, clipboard, globalShortcut,
  safeStorage, systemPreferences, session, Notification, nativeTheme, dialog,
} = require('electron');
const { CATEGORY_LABELS } = require('./categories');
const { DictationController } = require('./dictation');
const { Hotkeys, keymap, ACTION_NAMES } = require('./hotkeys');
const { JsonStore, History } = require('./store');
const { LocalBackend } = require('./engine/localBackend');
const { createProvider, resolveProvider, PRESETS, MODELS } = require('./engine/provider');
const { LANGUAGE_NAMES } = require('./engine/prompts');
const { countWords } = require('./engine/text');
const activeApp = require('./activeApp');
const typer = require('./typer');

const isMac = process.platform === 'darwin';
// the Microsoft Store updates its own copy, and a Store app can't add itself to the Windows startup list
const fromStore = Boolean(process.windowsStore);
// macOS only installs updates for apps signed with an Apple certificate, and the Mac builds aren't yet;
// turn this off once they are signed
const canSelfUpdate = !fromStore && !isMac;
const RENDERER = path.join(__dirname, '..', 'renderer');
const ASSETS = path.join(__dirname, '..', '..', 'assets');

// the flow bar never has focus, so it never gets a user gesture
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const STYLE_DEFAULTS = { email: 'formal', chat: 'casual', docs: 'formal', code: 'casual', ai: 'casual', other: 'casual' };
const DEFAULT_SETTINGS = {
  onboarded: false,
  profile: { name: '' },
  provider: { preset: 'groq', baseUrl: '', model: 'default', sttModel: '', llmModel: '' },
  bindings: null,
  doubleTapHandsFree: true,
  appearance: { theme: 'system', accent: 'clay', customAccent: '', barStyle: 'default', barPosition: 'bottom-center', barSize: 'medium', barMargin: 12, barScreen: 'cursor', resultCard: 'auto' },
  micDeviceId: 'default',
  language: 'auto',
  outputLanguage: 'same',
  customInstructions: '',
  appRules: [],
  sounds: true,
  soundPack: 'soft',
  quietVoice: false,
  showFlowBar: true,
  launchAtLogin: false,
  saveHistory: true,
  autoUpdate: true,
  styles: STYLE_DEFAULTS,
};

const userData = app.getPath('userData');
const settingsStore = new JsonStore(path.join(userData, 'settings.json'), DEFAULT_SETTINGS);
const keyStore = new JsonStore(path.join(userData, 'apikey.json'), {});
const libraryStore = new JsonStore(path.join(userData, 'library.json'), LocalBackend.LIBRARY_DEFAULTS);
const statsStore = new JsonStore(path.join(userData, 'stats.json'), LocalBackend.STATS_DEFAULTS);
const history = new History(path.join(userData, 'history.json'));
// the Transcribe page's saved items; recordings are kept as .webm files next to it
const transcriptStore = new JsonStore(path.join(userData, 'transcripts.json'), { items: [] });
const RECORDINGS_DIR = path.join(userData, 'recordings');
const settings = () => settingsStore.get();

function readSecret(store) {
  const data = store.get();
  try {
    if (data.enc && safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(data.enc, 'base64'));
  } catch {
    return null;
  }
  return data.plain || null;
}

function writeSecret(store, value) {
  if (!value) store.replace({});
  else if (safeStorage.isEncryptionAvailable()) store.replace({ enc: safeStorage.encryptString(value).toString('base64') });
  else store.replace({ plain: value });
}

// read in whenReady: safeStorage can't decrypt before the app is ready, so the key looked missing
let apiKey = null;
const rateLimits = {};
const provider = createProvider({
  getConfig: () => settings().provider,
  getApiKey: () => apiKey,
  onRateLimit: (info) => {
    rateLimits[info.endpoint] = info;
    sendToMain('state:changed', appState());
  },
});
const engine = new LocalBackend({ provider, libraryStore, statsStore });
const ready = () => Boolean(apiKey);

function keyHint(key) {
  if (!key) return '';
  return key.length > 10 ? `${key.slice(0, 4)}…${key.slice(-4)}` : '••••';
}

function systemUserName() {
  try {
    const n = os.userInfo().username || '';
    return n ? n[0].toUpperCase() + n.slice(1) : '';
  } catch {
    return '';
  }
}

function appState() {
  return {
    ready: ready(),
    name: settings().profile.name || systemUserName(),
    rateLimits,
    hasApiKey: Boolean(apiKey),
    keyHint: keyHint(apiKey),
    provider: resolveProvider(settings().provider),
    usage: engine.usage(),
  };
}

let mainWindow = null;
let flowWindow = null;
let tray = null;
let quitting = false;
let status = 'ready';

function lockDown(win) {
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function titleBarColors() {
  const dark = nativeTheme.shouldUseDarkColors;
  return dark ? { color: '#1a1918', symbolColor: '#d6d3c8', height: 40 } : { color: '#f5f4ef', symbolColor: '#3d3d3a', height: 40 };
}

function createMainWindow() {
  const options = {
    width: 1040,
    height: 720,
    minWidth: 860,
    minHeight: 580,
    show: false,
    title: 'TalkPeak',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f1e1d' : '#faf9f5',
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'main-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
  if (isMac) {
    options.titleBarStyle = 'hiddenInset';
    options.trafficLightPosition = { x: 14, y: 13 };
  } else {
    options.titleBarStyle = 'hidden';
    options.titleBarOverlay = titleBarColors();
  }
  mainWindow = new BrowserWindow(options);
  lockDown(mainWindow);
  mainWindow.loadFile(path.join(RENDERER, 'app', 'index.html'));
  mainWindow.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('show', () => sendToMain('state:changed', appState()));
}

function showMain(view) {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  const reveal = () => {
    mainWindow.show();
    mainWindow.focus();
    if (view) sendToMain('navigate', view);
  };
  if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', reveal);
  else reveal();
}

function sendToMain(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function setStatus(next) {
  status = ready() ? next : 'setup';
  sendToMain('status', status);
}

const BAR_SCALE = { small: 0.85, medium: 1, large: 1.25 };
const BAR_POSITIONS = ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];
const BAR_STYLES = ['default', 'orb', 'wave', 'dots', 'spectrum', 'ripple', 'meter', 'pulse', 'bloom', 'mic', 'blocks', 'orbit'];
const ACCENTS = ['clay', 'amber', 'moss', 'forest', 'teal', 'sky', 'ocean', 'indigo', 'plum', 'rose', 'graphite', 'custom'];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const barScale = () => BAR_SCALE[settings().appearance.barSize] || 1;
// on the left or right edge the bar stands upright, with the card beside it
const barVertical = () => ['middle-left', 'middle-right'].includes(settings().appearance.barPosition);
// room for the pill and the result card
const flowSize = () => {
  const s = barScale();
  return barVertical() ? { w: Math.round(460 * s), h: Math.round(340 * s) } : { w: Math.round(440 * s), h: Math.round(260 * s) };
};

function createFlowWindow() {
  const { w, h } = flowSize();
  flowWindow = new BrowserWindow({
    width: w,
    height: h,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'flowbar-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  flowWindow.setAlwaysOnTop(true, 'screen-saver');
  flowWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  flowWindow.setIgnoreMouseEvents(true, { forward: true });
  flowAcceptsMouse = false;
  flowHitAreas = [];
  clearInterval(flowMouseTimer);
  flowMouseTimer = setInterval(updateFlowMouse, 50);
  flowWindow.on('closed', () => clearInterval(flowMouseTimer));
  lockDown(flowWindow);
  flowWindow.loadFile(path.join(RENDERER, 'flowbar', 'flowbar.html'));
  flowWindow.webContents.once('did-finish-load', () => {
    sendAppearance();
    flowbar.idle();
  });
}

// forwarded mouse events are unreliable on Windows, so poll the cursor instead
let flowHitAreas = [];
let flowAcceptsMouse = false;
let flowMouseTimer = null;

function setFlowMouse(accept) {
  if (accept === flowAcceptsMouse) return;
  flowAcceptsMouse = accept;
  flowWindow.setIgnoreMouseEvents(!accept, { forward: true });
}

function updateFlowMouse() {
  if (!flowWindow || flowWindow.isDestroyed()) return;
  if (!flowWindow.isVisible() || !flowHitAreas.length) {
    setFlowMouse(false);
    return;
  }
  const cursor = screen.getCursorScreenPoint();
  const bounds = flowWindow.getBounds();
  const x = cursor.x - bounds.x;
  const y = cursor.y - bounds.y;
  const pad = 2;
  setFlowMouse(flowHitAreas.some((r) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad));
}

function positionFlowWindow() {
  const a = settings().appearance;
  const display = a.barScreen === 'primary' ? screen.getPrimaryDisplay() : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.workArea;
  const { w, h } = flowSize();
  const m = Math.max(0, Math.min(200, Number(a.barMargin) || 0));
  const [v, hz] = String(a.barPosition || 'bottom-center').split('-');
  const left = hz === 'left' ? x + m : hz === 'right' ? x + width - w - m : x + (width - w) / 2;
  const top = v === 'top' ? y + m : v === 'bottom' ? y + height - h - m : y + (height - h) / 2;
  const next = { x: Math.round(left), y: Math.round(top), width: w, height: h };
  const now = flowWindow.getBounds();
  // moving a transparent window flickers on Windows, so skip it when nothing changed
  if (now.x !== next.x || now.y !== next.y || now.width !== next.width || now.height !== next.height) flowWindow.setBounds(next);
}

function sendAppearance() {
  const a = settings().appearance;
  flowbar.send('flowbar:appearance', {
    accent: ACCENTS.includes(a.accent) ? a.accent : 'clay',
    customAccent: HEX_COLOR.test(a.customAccent || '') ? a.customAccent : '',
    style: BAR_STYLES.includes(a.barStyle) ? a.barStyle : 'default',
    position: a.barPosition,
    scale: barScale(),
    soundPack: SOUND_PACKS.includes(settings().soundPack) ? settings().soundPack : 'soft',
  });
  nativeTheme.themeSource = ['light', 'dark'].includes(a.theme) ? a.theme : 'system';
}

let flashTimer = null;
// the text on the Flow Bar's card, which its rewrite buttons work on
let cardText = '';
const flowbar = {
  send(channel, payload) {
    if (flowWindow && !flowWindow.isDestroyed()) flowWindow.webContents.send(channel, payload);
  },
  show() {
    if (!flowWindow || flowWindow.isDestroyed()) return;
    positionFlowWindow();
    if (!flowWindow.isVisible()) flowWindow.showInactive();
  },
  startRecording(opts) {
    clearTimeout(flashTimer);
    this.show();
    this.send('flowbar:start', opts);
    setStatus('recording');
  },
  stopRecording() { this.send('flowbar:stop'); },
  cancelRecording() { this.send('flowbar:cancel'); },
  processing() {
    clearTimeout(flashTimer);
    this.show();
    this.send('flowbar:state', { state: 'processing' });
    setStatus('processing');
  },
  flash(kind, message) {
    clearTimeout(flashTimer);
    this.show();
    this.send('flowbar:state', { state: 'message', kind, message });
    flashTimer = setTimeout(() => this.idle(), kind === 'error' ? 3500 : 2200);
    setStatus('ready');
  },
  // the card is for text that had nowhere to go, unless the user asked to always see it
  result({ text, words, pasted, preview = false }) {
    clearTimeout(flashTimer);
    this.show();
    const pref = settings().appearance.resultCard;
    const showCard = preview || pref === 'always' || (pref !== 'never' && !pasted);
    if (showCard) cardText = text;
    this.send('flowbar:state', { state: 'result', text, words, pasted, showCard });
    setStatus('ready');
  },
  idle() {
    if (controller && controller.state !== 'idle') return;
    this.send('flowbar:state', { state: 'idle', hint: idleHint() });
    setStatus('ready');
    if (!flowWindow || flowWindow.isDestroyed()) return;
    if (settings().showFlowBar && ready()) this.show();
    else flowWindow.hide();
  },
};

const bindings = () => {
  const saved = settings().bindings || {};
  const defaults = keymap.defaults();
  return Object.fromEntries(ACTION_NAMES.map((name) => [name, saved[name] ?? defaults[name]]));
};
const holdKeyLabel = () => keymap.label(bindings().hold);
const bindingLabels = () => {
  const b = bindings();
  return Object.fromEntries(ACTION_NAMES.map((name) => [name, keymap.label(b[name])]));
};

function idleHint() {
  const b = bindings();
  if (b.hold?.length) return `Hold ${keymap.label(b.hold)} to dictate`;
  if (b.toggle?.length) return `Press ${keymap.label(b.toggle)} to dictate`;
  return 'Click to dictate';
}

// short: a quick look at the listening bar; otherwise the whole thing, card included
function previewFlowBar(short = false) {
  if (!flowWindow || flowWindow.isDestroyed() || (controller && controller.state !== 'idle')) return;
  clearTimeout(flashTimer);
  flowbar.show();
  flowbar.send('flowbar:demo', short
    ? { short: true }
    : { text: 'This is how your words look when there is no text box to type into. Click Copy to put them on the clipboard.' });
}

function trayIcon() {
  if (isMac) {
    const img = nativeImage.createFromPath(path.join(ASSETS, 'trayTemplate.png'));
    img.setTemplateImage(true);
    return img;
  }
  return nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
}

function refreshTray() {
  if (!tray) return;
  const last = controller?.lastText || '';
  const p = resolveProvider(settings().provider);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open TalkPeak', click: () => showMain() },
    { type: 'separator' },
    { label: `Start dictation (${bindingLabels().toggle})`, enabled: ready(), click: () => controller.toggle() },
    { label: 'Paste last dictation', enabled: Boolean(last), click: () => typer.pasteText(last).catch(() => clipboard.writeText(last)) },
    { label: 'Copy last dictation', enabled: Boolean(last), click: () => clipboard.writeText(last) },
    { type: 'separator' },
    ready()
      ? { label: `${PRESETS[p.preset].label} · ${p.modelLabel}`, enabled: false }
      : { label: 'Add your API key…', click: () => showMain('setup') },
    { label: 'Settings…', click: () => showMain('settings') },
    ...(update.state === 'ready' ? [{ label: `Install update (${update.version})`, click: () => { showMain(); installUpdate(); } }] : []),
    { type: 'separator' },
    { label: 'Quit TalkPeak', role: 'quit' },
  ]));
  tray.setToolTip('TalkPeak');
}

function createTray() {
  tray = new Tray(trayIcon());
  if (!isMac) tray.on('click', () => showMain());
  refreshTray();
}

let controller = null;
let hotkeys = null;

const TAP_MS = 300;
const DOUBLE_TAP_MS = 400;

function lastDictation() {
  return controller?.lastText || history.list()[0]?.text || '';
}

function notify(kind, message) {
  if (controller.state === 'idle') flowbar.flash(kind, message);
}

async function runShortcut(name) {
  if (name === 'toggle') {
    controller.toggle();
  } else if (name === 'enter') {
    await hotkeys.waitForModifiersReleased();
    typer.pressEnter();
  } else if (name === 'pasteLast' || name === 'copyLast') {
    const text = lastDictation();
    if (!text) {
      notify('info', 'Nothing dictated yet');
    } else if (name === 'copyLast') {
      clipboard.writeText(text);
      notify('done', 'Copied last dictation');
    } else {
      await hotkeys.waitForModifiersReleased();
      await typer.pasteText(text).catch(() => {
        clipboard.writeText(text);
        notify('info', 'Copied to clipboard');
      });
    }
  }
}

function setupDictation() {
  controller = new DictationController({
    isSignedIn: ready,
    getSettings: settings,
    getFrontApp: activeApp.getFrontApp,
    canType: activeApp.hasTextFocus,
    flowbar,
    api: engine,
    typer,
    history,
    get hotkeys() { return hotkeys; },
    holdKeyLabel,
    copyToClipboard: (text) => clipboard.writeText(text),
    showSignIn: () => showMain(ready() ? 'settings:ai' : 'setup'),
    onUsage: () => {
      refreshTray();
      sendToMain('state:changed', appState());
    },
    onHistoryChanged: () => {
      refreshTray();
      sendToMain('history:changed');
    },
  });

  let lastTapAt = 0;
  let tapHintTimer = null;

  hotkeys = new Hotkeys({
    onHoldStart: () => {
      clearTimeout(tapHintTimer);
      // the push-to-talk key also finishes a hands-free dictation
      if (controller.state === 'recording' && controller.session && controller.session.source !== 'hold') {
        controller.stop();
        return;
      }
      if (settings().doubleTapHandsFree && Date.now() - lastTapAt < DOUBLE_TAP_MS) {
        lastTapAt = 0;
        controller.start('toggle');
        return;
      }
      controller.start('hold');
    },
    onHoldEnd: (ms) => {
      if (controller.session?.source !== 'hold') return;
      // a quick tap might be the first half of a double tap, so drop it instead of transcribing
      if (settings().doubleTapHandsFree && ms < TAP_MS && controller.state === 'recording') {
        lastTapAt = Date.now();
        controller.cancel('tap');
        tapHintTimer = setTimeout(() => {
          if (controller.state === 'idle') flowbar.flash('info', `Hold ${holdKeyLabel()} while you speak`);
        }, DOUBLE_TAP_MS);
        return;
      }
      controller.stop();
    },
    onHoldCancel: () => {
      if (controller.session?.source === 'hold' && controller.state === 'recording') controller.cancel('shortcut');
    },
    onEscape: () => {
      if (controller.state !== 'idle') controller.cancel('user');
      else flowbar.idle();
    },
    onPress: (name) => {
      runShortcut(name).catch((err) => console.warn(`[hotkeys] ${name} failed:`, err.message));
    },
  });
  hotkeys.apply(bindings());
  hotkeys.startHook(() => {
    hotkeys.apply(bindings());
    sendToMain('permissions:changed');
  });
}

function permissionStatus() {
  let microphone = 'granted';
  if (isMac || process.platform === 'win32') {
    try {
      microphone = systemPreferences.getMediaAccessStatus('microphone');
    } catch {
      microphone = 'unknown';
    }
  }
  return {
    platform: process.platform,
    microphone,
    accessibility: Hotkeys.hasAccessibility(false),
    keyboardHook: Boolean(hotkeys?.started),
    wayland: process.platform === 'linux' && Boolean(process.env.WAYLAND_DISPLAY),
  };
}

const SOUND_PACKS = ['soft', 'chime', 'pop', 'click'];
const MAX_APP_RULES = 30;
const REWRITES = ['shorter', 'formal', 'friendly', 'grammar', 'translate'];
const isUrl = (v) => typeof v === 'string' && (v === '' || /^https?:\/\/\S+$/.test(v));
const shortString = (v) => typeof v === 'string' && v.length <= 120;
const SETTINGS_SCHEMA = {
  onboarded: 'boolean',
  profile: (v) => v && typeof v === 'object' && (v.name === undefined || (typeof v.name === 'string' && v.name.length <= 60)),
  provider: (v) => v && typeof v === 'object'
    && (v.preset === undefined || v.preset in PRESETS)
    && (v.model === undefined || ['default', 'custom', ...MODELS.map((m) => m.id)].includes(v.model))
    && (v.baseUrl === undefined || isUrl(v.baseUrl))
    && (v.sttModel === undefined || shortString(v.sttModel))
    && (v.llmModel === undefined || shortString(v.llmModel)),
  appearance: (v) => v && typeof v === 'object'
    && (v.theme === undefined || ['system', 'light', 'dark'].includes(v.theme))
    && (v.accent === undefined || ACCENTS.includes(v.accent))
    && (v.customAccent === undefined || HEX_COLOR.test(v.customAccent))
    && (v.barStyle === undefined || BAR_STYLES.includes(v.barStyle))
    && (v.barPosition === undefined || BAR_POSITIONS.includes(v.barPosition))
    && (v.barSize === undefined || v.barSize in BAR_SCALE)
    && (v.barMargin === undefined || (Number.isFinite(v.barMargin) && v.barMargin >= 0 && v.barMargin <= 200))
    && (v.barScreen === undefined || ['cursor', 'primary'].includes(v.barScreen))
    && (v.resultCard === undefined || ['auto', 'handsfree', 'always', 'never'].includes(v.resultCard)),
  doubleTapHandsFree: 'boolean',
  micDeviceId: 'string',
  language: (v) => typeof v === 'string' && /^(auto|[a-z]{2,3})$/.test(v),
  outputLanguage: (v) => v === 'same' || v in LANGUAGE_NAMES,
  customInstructions: (v) => typeof v === 'string' && v.length <= 1000,
  appRules: (v) => Array.isArray(v) && v.length <= MAX_APP_RULES && v.every((r) => r && typeof r === 'object'
    && typeof r.app === 'string' && r.app.trim().length >= 2 && r.app.length <= 40
    && typeof r.rule === 'string' && r.rule.trim().length > 0 && r.rule.length <= 300),
  sounds: 'boolean',
  soundPack: (v) => SOUND_PACKS.includes(v),
  quietVoice: 'boolean',
  showFlowBar: 'boolean',
  launchAtLogin: 'boolean',
  saveHistory: 'boolean',
  autoUpdate: 'boolean',
  styles: (v) => v && typeof v === 'object'
    && Object.entries(v).every(([k, s]) => k in STYLE_DEFAULTS && ['formal', 'casual', 'very_casual'].includes(s)),
};

function validatePatch(patch) {
  const clean = {};
  for (const [key, value] of Object.entries(patch || {})) {
    const rule = SETTINGS_SCHEMA[key];
    if (!rule) continue;
    const ok = typeof rule === 'function' ? rule(value) : typeof value === rule;
    if (ok) clean[key] = value;
  }
  return clean;
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!event.senderFrame || !event.senderFrame.url.startsWith('file://')) return { ok: false, error: 'Forbidden' };
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      return { ok: false, error: err.message || 'Something went wrong', code: err.code, status: err.status };
    }
  });
}

const BINDING_NAMES = ACTION_NAMES;

function saveBinding(target, codes) {
  if (!BINDING_NAMES.includes(target)) throw new Error('Unknown shortcut');
  const problem = keymap.validate(codes);
  if (problem) throw new Error(problem);
  const next = { ...bindings(), [target]: codes };
  for (const other of BINDING_NAMES) {
    const same = JSON.stringify(keymap.sort(next[other] || [])) === JSON.stringify(keymap.sort(codes));
    if (other !== target && codes.length && same) throw new Error(`${keymap.label(codes)} is already used for another action.`);
  }
  settingsStore.set({ bindings: next });
  const errors = hotkeys.apply(next);
  flowbar.idle();
  refreshTray();
  return { bindings: next, labels: bindingLabels(), errors };
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// whole words only, so fixing "Sai" leaves "Saint" alone
function replaceWord(text, from, to) {
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(from)}(?![\\p{L}\\p{N}])`, 'gu');
  return text.replace(re, (_m, before) => `${before}${to}`);
}

function replaceHistoryText(id, text) {
  const old = history.list().find((h) => h.id === id);
  if (!old) throw new Error('That dictation is no longer in your history.');
  const updated = history.update(id, { text, words: countWords(text) });
  if (controller && controller.lastText === old.text) controller.lastText = text;
  refreshTray();
  return updated;
}

const MAX_TRANSCRIPTS = 200;
const transcripts = () => transcriptStore.get().items;
const recordingPath = (item) => path.join(RECORDINGS_DIR, `${item.id}.webm`);

function dropRecording(item) {
  if (item?.hasAudio) fs.rm(recordingPath(item), { force: true }, () => {});
}

function updateTranscript(id, patch) {
  let updated = null;
  const items = transcripts().map((t) => {
    if (t.id !== id) return t;
    updated = { ...t, ...patch };
    return updated;
  });
  if (!updated) throw new Error('That recording is no longer saved.');
  transcriptStore.replace({ items });
  return updated;
}

// a backup holds settings, shortcuts, the dictionary and snippets, never the API key or history;
// the provider stays as it is, because the key on this computer belongs to it
const BACKUP_SKIP = new Set(['onboarded', 'micDeviceId', 'provider']);

function backupData() {
  const s = settings();
  const lib = libraryStore.get();
  return {
    app: 'TalkPeak',
    kind: 'backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: Object.fromEntries(Object.keys(SETTINGS_SCHEMA).filter((k) => !BACKUP_SKIP.has(k) && s[k] !== undefined).map((k) => [k, s[k]])),
    bindings: bindings(),
    dictionary: lib.words.map((w) => w.word),
    snippets: lib.snippets.map(({ trigger, expansion }) => ({ trigger, expansion })),
  };
}

async function restoreBackup(data) {
  if (!data || data.app !== 'TalkPeak' || data.kind !== 'backup') throw new Error("That file isn't a TalkPeak backup.");
  const clean = validatePatch(Object.fromEntries(Object.entries(data.settings || {}).filter(([k]) => !BACKUP_SKIP.has(k))));
  if (Object.keys(clean).length) settingsStore.set(clean);
  if ('launchAtLogin' in clean && !fromStore) app.setLoginItemSettings({ openAtLogin: clean.launchAtLogin, openAsHidden: true, args: ['--hidden'] });
  let words = 0;
  for (const word of Array.isArray(data.dictionary) ? data.dictionary.slice(0, 1000) : []) {
    try {
      await engine.addWord(String(word));
      words += 1;
    } catch {}
  }
  let snippets = 0;
  for (const s of Array.isArray(data.snippets) ? data.snippets.slice(0, 200) : []) {
    try {
      await engine.saveSnippet(String(s?.trigger || ''), String(s?.expansion || ''));
      snippets += 1;
    } catch {}
  }
  if (data.bindings && typeof data.bindings === 'object') {
    const next = { ...bindings() };
    for (const name of ACTION_NAMES) {
      const codes = data.bindings[name];
      if (Array.isArray(codes) && codes.every(Number.isInteger) && (codes.length === 0 || !keymap.validate(codes))) next[name] = codes;
    }
    settingsStore.set({ bindings: next });
    hotkeys.apply(next);
  }
  sendAppearance();
  flowbar.idle();
  refreshTray();
  return { settings: Object.keys(clean).length, words, snippets };
}

function registerIpc() {
  handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    store: fromStore,
    selfUpdate: canSelfUpdate,
    holdKeyLabel: holdKeyLabel(),
    bindings: bindings(),
    bindingLabels: bindingLabels(),
    categories: CATEGORY_LABELS,
    languages: LANGUAGE_NAMES,
    presets: PRESETS,
    models: MODELS,
  }));
  handle('app:openExternal', (url) => {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) throw new Error('Invalid link');
    return shell.openExternal(url);
  });
  handle('state:get', () => appState());
  handle('status:get', () => (ready() ? status : 'setup'));

  handle('engine:testKey', async ({ key, provider: cfg }) => {
    const models = await provider.testKey(String(key || '').trim() || apiKey, cfg || settings().provider);
    return { models: models.slice(0, 300) };
  });
  handle('engine:saveKey', async ({ key, provider: cfg, name }) => {
    // self-hosted servers often take no key, but the header still needs a value
    const trimmed = String(key || '').trim() || apiKey || (cfg?.preset === 'custom' ? 'none' : '');
    const nextProvider = { model: 'default', sttModel: '', llmModel: '', baseUrl: '', ...(cfg || settings().provider) };
    const patch = validatePatch({ provider: nextProvider, profile: { name: String(name ?? settings().profile.name).trim().slice(0, 60) } });
    if (!patch.provider) throw new Error('Invalid provider settings.');
    const resolved = resolveProvider(patch.provider);
    if (patch.provider.preset === 'custom' && !resolved.baseUrl) throw new Error('Enter your server address.');
    if (!resolved.llmModel) throw new Error('Pick or type a writing model.');
    const models = await provider.testKey(trimmed, patch.provider);
    if (models.length) {
      const missing = [resolved.sttModel, resolved.llmModel].filter((m) => !models.includes(m));
      if (missing.length) {
        const err = new Error(`Your key can't use ${missing.join(' or ')}. Pick another model.`);
        err.code = 'bad_model';
        throw err;
      }
    }
    apiKey = trimmed;
    writeSecret(keyStore, apiKey);
    settingsStore.set(patch);
    flowbar.idle();
    refreshTray();
    sendToMain('state:changed', appState());
    return appState();
  });
  // self-hosted servers get the placeholder "none"; that isn't worth showing
  handle('engine:getKey', () => (apiKey && apiKey !== 'none' ? apiKey : ''));
  handle('engine:rewrite', ({ text, action, language } = {}) => {
    if (!REWRITES.includes(action)) throw new Error('Unknown rewrite.');
    if (action === 'translate' && !(language in LANGUAGE_NAMES)) throw new Error('Pick a language to translate into.');
    return engine.rewrite({ text: String(text || ''), action, language });
  });

  handle('transcribe:part', ({ buffer, mimeType, name } = {}) => {
    const audio = Buffer.from(buffer || []);
    if (!audio.length) throw new Error('The recording is empty.');
    if (audio.length > 25 * 1024 * 1024) throw new Error('This part is too big to send.');
    const filename = String(name || 'recording.webm').replace(/[^\w.\- ]+/g, '_').slice(-80);
    return engine.transcribePart({ audio, mimeType: String(mimeType || 'audio/webm'), filename, language: settings().language || 'auto' });
  });
  handle('transcribe:summarize', ({ text } = {}) => engine.summarize(String(text || '').slice(0, 400000)));
  handle('transcribe:save', async ({ name, text } = {}) => {
    const base = String(name || '').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Transcript';
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `${base}.txt`,
      filters: [{ name: 'Text', extensions: ['txt'] }],
    });
    if (canceled || !filePath) return { saved: false };
    fs.writeFileSync(filePath, String(text || ''), 'utf8');
    return { saved: true };
  });

  handle('transcripts:list', () => transcripts());
  // recordings are written to disk straight away, so nothing is lost if transcribing fails later
  handle('transcripts:create', ({ name, source, seconds, audio } = {}) => {
    const item = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      name: String(name || '').trim().slice(0, 120) || 'Recording',
      source: source === 'upload' ? 'upload' : 'record',
      createdAt: new Date().toISOString(),
      seconds: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0,
      status: 'transcribing',
      text: '',
      notes: '',
      words: 0,
      error: '',
      hasAudio: false,
    };
    if (audio) {
      const bytes = Buffer.from(audio);
      if (bytes.length > 300 * 1024 * 1024) throw new Error('This recording is too big to keep.');
      fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
      fs.writeFileSync(recordingPath(item), bytes);
      item.hasAudio = true;
    }
    const items = [item, ...transcripts()];
    items.slice(MAX_TRANSCRIPTS).forEach(dropRecording);
    transcriptStore.replace({ items: items.slice(0, MAX_TRANSCRIPTS) });
    return item;
  });
  handle('transcripts:update', ({ id, patch } = {}) => {
    const p = patch || {};
    const clean = {};
    if (['transcribing', 'done', 'failed'].includes(p.status)) clean.status = p.status;
    if (typeof p.text === 'string') {
      clean.text = p.text.slice(0, 2000000);
      clean.words = countWords(clean.text);
    }
    if (typeof p.notes === 'string') clean.notes = p.notes.slice(0, 20000);
    if (typeof p.error === 'string') clean.error = p.error.slice(0, 300);
    if (typeof p.name === 'string' && p.name.trim()) clean.name = p.name.trim().slice(0, 120);
    if (Number.isFinite(p.seconds) && p.seconds > 0) clean.seconds = Math.round(p.seconds);
    return updateTranscript(String(id), clean);
  });
  handle('transcripts:remove', (id) => {
    dropRecording(transcripts().find((t) => t.id === String(id)));
    transcriptStore.replace({ items: transcripts().filter((t) => t.id !== String(id)) });
  });
  handle('transcripts:audio', (id) => {
    const item = transcripts().find((t) => t.id === String(id));
    if (!item?.hasAudio || !fs.existsSync(recordingPath(item))) throw new Error("The recording for this one wasn't kept.");
    return fs.readFileSync(recordingPath(item));
  });

  handle('backup:export', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `TalkPeak backup ${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'TalkPeak backup', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { saved: false };
    fs.writeFileSync(filePath, JSON.stringify(backupData(), null, 2), 'utf8');
    return { saved: true };
  });
  handle('backup:import', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'TalkPeak backup', extensions: ['json'] }],
    });
    if (canceled || !filePaths?.length) return { imported: false };
    if (fs.statSync(filePaths[0]).size > 5 * 1024 * 1024) throw new Error("That file is too big to be a TalkPeak backup.");
    let data;
    try {
      data = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    } catch {
      throw new Error("That file isn't a TalkPeak backup.");
    }
    return { imported: true, ...(await restoreBackup(data)) };
  });
  handle('engine:clearKey', () => {
    apiKey = null;
    writeSecret(keyStore, null);
    controller.cancel('signout');
    flowbar.idle();
    refreshTray();
    setStatus('setup');
    return appState();
  });

  handle('dictionary:list', async () => (await engine.dictionary()).words);
  handle('dictionary:add', async (word) => (await engine.addWord(String(word || ''))).word);
  handle('dictionary:remove', (id) => engine.removeWord(id));
  handle('snippets:list', async () => (await engine.snippets()).snippets);
  handle('snippets:save', async ({ trigger, expansion }) => (await engine.saveSnippet(String(trigger || ''), String(expansion || ''))).snippet);
  handle('snippets:remove', (id) => engine.removeSnippet(id));

  handle('settings:get', () => settings());
  handle('settings:set', (patch) => {
    const clean = validatePatch(patch);
    const next = settingsStore.set(clean);
    if ('launchAtLogin' in clean && !fromStore) {
      app.setLoginItemSettings({ openAtLogin: clean.launchAtLogin, openAsHidden: true, args: ['--hidden'] });
    }
    if ('appearance' in clean) {
      sendAppearance();
      const keys = Object.keys(clean.appearance);
      if (keys.some((k) => k.startsWith('bar') || k === 'accent' || k === 'customAccent')) previewFlowBar(true);
    }
    if ('showFlowBar' in clean) flowbar.idle();
    if ('soundPack' in clean) flowbar.send('flowbar:sound', { pack: clean.soundPack });
    if (clean.autoUpdate) checkForUpdates();
    refreshTray();
    return { settings: next, errors: [] };
  });

  handle('update:get', () => ({ ...update }));
  handle('update:install', () => {
    installUpdate();
    return { ...update };
  });
  handle('update:dismiss', () => {
    setUpdate({ state: 'idle', installing: false, error: '' });
    return { ...update };
  });

  handle('hotkeys:record', async (target) => {
    if (!BINDING_NAMES.includes(target)) throw new Error('Unknown shortcut');
    globalShortcut.unregisterAll();
    let codes;
    try {
      codes = await hotkeys.record({ onProgress: (label) => sendToMain('hotkeys:recording', { target, label }) });
    } finally {
      hotkeys.apply(bindings());
    }
    if (!codes) return { cancelled: true, labels: bindingLabels(), bindings: bindings() };
    return saveBinding(target, codes);
  });
  handle('hotkeys:cancelRecord', () => hotkeys.cancelRecording());
  handle('hotkeys:set', ({ target, codes }) => saveBinding(target, Array.isArray(codes) ? codes.map(Number) : []));
  handle('hotkeys:reset', () => {
    const defaults = keymap.defaults();
    settingsStore.set({ bindings: defaults });
    const errors = hotkeys.apply(defaults);
    flowbar.idle();
    refreshTray();
    return { bindings: defaults, labels: bindingLabels(), errors };
  });
  handle('flowbar:preview', () => previewFlowBar());

  handle('history:list', () => history.list());
  handle('history:update', ({ id, text } = {}) => {
    const clean = String(text || '').trim().slice(0, 20000);
    if (!clean) throw new Error('The text is empty.');
    return replaceHistoryText(String(id), clean);
  });
  handle('history:fixWord', ({ id, from, to } = {}) => {
    const wrong = String(from || '').trim();
    const right = String(to || '').trim().slice(0, 100);
    const item = history.list().find((h) => h.id === String(id));
    if (!item || !wrong || !right) throw new Error('Nothing to fix.');
    return replaceHistoryText(item.id, replaceWord(item.text, wrong, right));
  });
  handle('history:remove', (id) => history.remove(String(id)));
  handle('history:clear', () => history.clear());
  handle('history:export', () => {
    const lines = history.list().map((h) => `[${h.createdAt}] ${h.appName || ''}\n${h.text}\n`);
    clipboard.writeText(lines.join('\n'));
    return lines.length;
  });
  handle('clipboard:write', (text) => clipboard.writeText(String(text || '')));

  handle('permissions:status', () => permissionStatus());
  handle('permissions:requestMic', async () => {
    if (isMac) await systemPreferences.askForMediaAccess('microphone');
    else if (process.platform === 'win32' && permissionStatus().microphone === 'denied') shell.openExternal('ms-settings:privacy-microphone');
    return permissionStatus();
  });
  handle('permissions:requestAccessibility', () => {
    if (isMac && !Hotkeys.hasAccessibility(true)) {
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    }
    hotkeys.startHook(() => sendToMain('permissions:changed'));
    return permissionStatus();
  });

  const fromFlowbar = (event) => flowWindow && event.sender === flowWindow.webContents;
  ipcMain.on('flowbar:audio', (event, payload) => {
    if (!fromFlowbar(event) || !payload || !payload.buffer) return;
    controller.handleAudio({
      buffer: Buffer.from(payload.buffer),
      mimeType: String(payload.mimeType || 'audio/webm'),
      durationMs: Number(payload.durationMs) || 0,
      peak: Number(payload.peak) || 0,
    });
  });
  ipcMain.on('flowbar:error', (event, message) => {
    if (fromFlowbar(event)) controller.recorderFailed(String(message || ''));
  });
  ipcMain.on('flowbar:click', (event) => {
    if (!fromFlowbar(event)) return;
    if (controller.state === 'recording') controller.stop();
    else if (controller.state === 'idle') controller.start('click');
  });
  ipcMain.on('flowbar:cancel', (event) => {
    if (fromFlowbar(event)) controller.cancel('user');
  });
  ipcMain.on('flowbar:copy', (event, text) => {
    if (fromFlowbar(event)) clipboard.writeText(String(text || ''));
  });
  ipcMain.on('flowbar:resultDone', (event) => {
    if (fromFlowbar(event)) flowbar.idle();
  });
  // the card's rewrite buttons; the new text replaces the card and goes to the clipboard
  ipcMain.on('flowbar:rewrite', async (event, action) => {
    if (!fromFlowbar(event) || !['shorter', 'formal', 'grammar'].includes(action) || !cardText) return;
    try {
      const out = await engine.rewrite({ text: cardText, action });
      cardText = out.text;
      clipboard.writeText(out.text);
      flowbar.send('flowbar:rewritten', out);
    } catch (err) {
      flowbar.send('flowbar:rewritten', { error: err.message || 'Could not rewrite that.' });
    }
  });
  ipcMain.on('flowbar:hitAreas', (event, rects) => {
    if (!fromFlowbar(event) || !Array.isArray(rects)) return;
    flowHitAreas = rects.slice(0, 4)
      .map((r) => ({ x: Number(r?.x), y: Number(r?.y), w: Number(r?.w), h: Number(r?.h) }))
      .filter((r) => [r.x, r.y, r.w, r.h].every(Number.isFinite));
    updateFlowMouse();
  });
}

// idle → downloading → ready → installing; "installing" is also true while the user waits for a download
const update = { state: 'idle', version: '', percent: 0, installing: false, error: '' };
let updater = null;
let updateTimer = null;
let fakeUpdates = false;

function setUpdate(patch) {
  const stateChanged = patch.state !== undefined && patch.state !== update.state;
  Object.assign(update, patch);
  sendToMain('update:changed', { ...update });
  if (stateChanged) refreshTray();
}

function getUpdater() {
  if (updater) return updater;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch {
    return null;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-available', (info) => setUpdate({ state: 'downloading', version: info.version, percent: 0, error: '' }));
  updater.on('download-progress', (p) => setUpdate({ percent: Math.round(p.percent || 0) }));
  updater.on('update-downloaded', (info) => updateReady(info.version));
  updater.on('error', (err) => {
    console.warn('[update]', err.message);
    // stay quiet offline; only speak up when someone is watching the install screen
    if (update.installing) setUpdate({ state: 'error', installing: false, error: 'The update could not be downloaded. Check your connection and try again later.' });
    else if (update.state === 'downloading') setUpdate({ state: 'idle' });
  });
  return updater;
}

function updateReady(version) {
  setUpdate({ state: 'ready', version, percent: 100 });
  if (update.installing) {
    installUpdate();
    return;
  }
  if (Notification.isSupported() && !(mainWindow && mainWindow.isVisible())) {
    const note = new Notification({ title: 'TalkPeak update ready', body: `Version ${version} is ready to install.` });
    note.on('click', () => showMain());
    note.show();
  }
}

function checkForUpdates() {
  if (!settings().autoUpdate || !canSelfUpdate) return;
  if (!app.isPackaged) {
    if (process.argv.includes('--fake-update')) simulateUpdate();
    return;
  }
  const u = getUpdater();
  if (!u) return;
  if (update.state === 'idle' || update.state === 'error') u.checkForUpdates().catch(() => {});
  if (!updateTimer) {
    updateTimer = setInterval(() => {
      if (settings().autoUpdate && update.state === 'idle') u.checkForUpdates().catch(() => {});
    }, 6 * 3600 * 1000);
    updateTimer.unref?.();
  }
}

function installUpdate() {
  if (update.state === 'downloading') {
    setUpdate({ installing: true });
    return;
  }
  if (update.state !== 'ready') return;
  setUpdate({ state: 'installing', installing: true });
  // give the install screen a moment before the window closes
  setTimeout(() => {
    if (fakeUpdates) {
      setUpdate({ state: 'idle', version: '', percent: 0, installing: false });
      return;
    }
    quitting = true;
    updater.quitAndInstall(true, true);
  }, 1800);
}

// npm start -- --fake-update plays the whole update flow without a real release
function simulateUpdate() {
  fakeUpdates = true;
  setTimeout(() => {
    setUpdate({ state: 'downloading', version: '9.9.9', percent: 0, error: '' });
    let percent = 0;
    const timer = setInterval(() => {
      percent = Math.min(100, percent + 3 + Math.random() * 6);
      if (percent < 100) {
        setUpdate({ percent: Math.round(percent) });
        return;
      }
      clearInterval(timer);
      updateReady('9.9.9');
    }, 350);
  }, 2500);
}

app.on('second-instance', () => showMain());
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => {
  hotkeys?.dispose();
  activeApp.dispose();
});
app.on('window-all-closed', (e) => e.preventDefault());
app.on('activate', () => showMain());

// without this a startup error leaves a windowless process holding the single-instance lock
function startupFailed(err) {
  const detail = (err && err.stack) || String(err);
  const logFile = path.join(userData, 'startup-error.log');
  try {
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${detail}\n\n`);
  } catch {}
  dialog.showErrorBox('TalkPeak could not start', `${detail}\n\nThis was saved to:\n${logFile}`);
  app.exit(1);
}

app.whenReady().then(() => {
  apiKey = readSecret(keyStore);
  // a transcription that was running when TalkPeak closed can't finish now; a kept recording can be tried again
  if (transcripts().some((t) => t.status === 'transcribing')) {
    transcriptStore.replace({
      items: transcripts().map((t) => (t.status === 'transcribing' ? { ...t, status: 'failed', error: 'TalkPeak closed before this finished.' } : t)),
    });
  }
  if (process.platform === 'win32') app.setAppUserModelId('app.talkpeak.desktop');

  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'media' && wc.getURL().startsWith('file://'));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media' && Boolean(wc?.getURL().startsWith('file://')));

  if (!settings().bindings) settingsStore.set({ bindings: keymap.defaults() });
  if (!BAR_STYLES.includes(settings().appearance.barStyle)) settingsStore.set({ appearance: { barStyle: 'default' } });
  nativeTheme.themeSource = ['light', 'dark'].includes(settings().appearance.theme) ? settings().appearance.theme : 'system';
  nativeTheme.on('updated', () => {
    if (!isMac && mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitleBarOverlay(titleBarColors());
  });

  registerIpc();
  createFlowWindow();
  createMainWindow();
  setupDictation();
  createTray();
  activeApp.warmUp();
  checkForUpdates();

  const hidden = app.getLoginItemSettings().wasOpenedAtLogin || process.argv.includes('--hidden');
  if (!ready() || !settings().onboarded || !hidden) showMain(ready() && settings().onboarded ? 'home' : 'setup');
}).catch(startupFailed);
