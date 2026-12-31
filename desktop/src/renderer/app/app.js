'use strict';

/* global tp, ProviderEditor, ColorPicker, Transcriber */
const $ = (id) => document.getElementById(id);

const LANGUAGES = [
  ['auto', 'Detect automatically'], ['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'],
  ['de', 'German'], ['pt', 'Portuguese'], ['it', 'Italian'], ['nl', 'Dutch'], ['ja', 'Japanese'], ['ko', 'Korean'],
  ['zh', 'Chinese'], ['ar', 'Arabic'], ['ru', 'Russian'], ['tr', 'Turkish'], ['bn', 'Bengali'], ['ta', 'Tamil'],
  ['te', 'Telugu'], ['mr', 'Marathi'], ['gu', 'Gujarati'], ['ur', 'Urdu'], ['pa', 'Punjabi'], ['id', 'Indonesian'],
  ['vi', 'Vietnamese'], ['pl', 'Polish'], ['uk', 'Ukrainian'], ['sv', 'Swedish'],
];
const STYLE_OPTIONS = [['formal', 'Formal'], ['casual', 'Casual'], ['very_casual', 'Very casual']];
const STATUS_LABELS = { ready: 'Ready', recording: 'Listening', processing: 'Writing', setup: 'Add API key' };

const state = { info: null, app: null, settings: null, history: [], view: 'home', step: 1, settingsTab: 'general', recording: null };

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function confirmDialog({ title, message, confirmLabel = 'OK', danger = false }) {
  return new Promise((resolve) => {
    const previous = document.activeElement;
    const cancel = el('button', { class: 'btn ghost', type: 'button', text: 'Cancel' });
    const ok = el('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', text: confirmLabel });
    const backdrop = el('div', { class: 'modal-backdrop' },
      el('div', { class: 'modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title', 'aria-describedby': 'modal-text' },
        el('h2', { id: 'modal-title', text: title }),
        el('p', { id: 'modal-text', text: message }),
        el('div', { class: 'row end' }, cancel, ok),
      ),
    );
    let done = false;
    const close = (value) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.classList.add('closing');
      setTimeout(() => backdrop.remove(), 140);
      previous?.focus?.();
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === ok ? cancel : ok).focus();
      }
    };
    cancel.addEventListener('click', () => close(false));
    ok.addEventListener('click', () => close(true));
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(false); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(backdrop);
    (danger ? cancel : ok).focus();
  });
}

function showError(id, err) {
  const box = $(id);
  box.textContent = err ? err.message || String(err) : '';
  box.classList.toggle('hidden', !err);
}

function fmtTime(iso) {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function normalizeHex(value) {
  const m = HEX.exec(String(value || '').trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join('') : h}`;
}

// dark text on light colours, white on the rest
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.3 ? '#1f1e1d' : '#ffffff';
}

// preview is a colour being tried in the custom picker, not saved yet
function applyAccent(preview) {
  const a = state.settings?.appearance || {};
  const root = document.documentElement;
  const saved = normalizeHex(a.customAccent);
  const custom = preview || (a.accent === 'custom' ? saved : null);
  root.dataset.accent = custom ? 'custom' : a.accent && a.accent !== 'custom' ? a.accent : 'clay';
  if (custom) {
    root.style.setProperty('--accent', custom);
    root.style.setProperty('--on-accent', textOn(custom));
  } else {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--on-accent');
  }
  const swatch = document.querySelector('#set-accent [data-value="custom"]');
  swatch.classList.toggle('has-color', Boolean(saved));
  if (saved) swatch.style.setProperty('--custom', saved);
  else swatch.style.removeProperty('--custom');
}

async function refreshInfo() {
  state.info = await tp.invoke('app:info');
}

function setStatus(s) {
  const box = $('tb-status');
  box.dataset.status = s;
  $('tb-label').textContent = STATUS_LABELS[s] || 'Ready';
}

function showOnly(which) {
  for (const id of ['view-setup', 'shell']) $(id).classList.toggle('hidden', id !== which);
}

function go(view) {
  closeCustomAccent();
  if (view.startsWith('settings:')) {
    state.settingsTab = view.split(':')[1];
    view = 'settings';
  }
  if (!state.app?.ready && view !== 'setup') {
    view = 'setup';
    state.step = 1;
  }
  if (view === 'setup') {
    showOnly('view-setup');
    renderSetup();
    return;
  }
  showOnly('shell');
  state.view = view;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('hidden', v.id !== `view-${view}`));
  $('content').scrollTop = 0;
  const loaders = {
    home: loadHome, insights: loadInsights, transcribe: () => Transcriber.open(), dictionary: loadDictionary, snippets: loadSnippets, style: renderStyle, settings: loadSettings,
  };
  loaders[view]?.();
}

document.querySelectorAll('#nav a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); go(a.dataset.view); }));
$('me').addEventListener('click', () => go('settings:ai'));

// "2m59.56s", "7.66s"
function fmtReset(v) {
  if (!v) return '';
  const m = /(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/.exec(v);
  if (!m) return '';
  const hours = Number(m[1] || 0);
  const mins = Number(m[2] || 0);
  const secs = Math.ceil(Number(m[3] || 0));
  if (hours) return `${hours}h ${mins}m`;
  if (mins) return `${mins}m`;
  return `${secs}s`;
}

function renderMe() {
  const app = state.app;
  const name = app?.name || '';
  $('me-name').textContent = name || 'You';
  $('me-avatar').textContent = (name || 'T').trim()[0].toUpperCase();
  const p = app?.provider;
  $('me-sub').textContent = p ? `${state.info.presets[p.preset]?.label || 'Custom'} · ${p.modelLabel.replace(' (default)', '')}` : '';

  const u = app?.usage || {};
  $('use-today').textContent = `${(u.sessionsToday || 0).toLocaleString()} ${u.sessionsToday === 1 ? 'dictation' : 'dictations'} · ${(u.wordsToday || 0).toLocaleString()} words today`;

  const rl = app?.rateLimits?.completions || app?.rateLimits?.transcriptions;
  const box = $('use-rate');
  if (rl && rl.limitRequests && rl.remainingRequests != null) {
    const pct = Math.max(0, Math.min(100, (rl.remainingRequests / rl.limitRequests) * 100));
    box.classList.remove('hidden');
    $('use-rate-label').textContent = `${rl.remainingRequests.toLocaleString()} / ${rl.limitRequests.toLocaleString()} API requests left`;
    $('use-rate-bar').style.width = `${pct}%`;
    $('use-rate-bar').classList.toggle('low', rl.remainingRequests / rl.limitRequests < 0.1);
    const reset = fmtReset(rl.resetRequests);
    $('use-rate-reset').textContent = reset ? `Refills in ${reset}` : '';
    box.title = rl.limitTokens ? `Tokens: ${(rl.remainingTokens ?? 0).toLocaleString()} of ${rl.limitTokens.toLocaleString()} left${rl.resetTokens ? `, refills in ${fmtReset(rl.resetTokens)}` : ''}` : '';
  } else {
    box.classList.add('hidden');
  }
}

function setStep(n) {
  state.step = n;
  renderSetup();
}

async function renderSetup() {
  const n = state.step;
  document.querySelectorAll('#setup-steps li').forEach((li) => {
    const s = Number(li.dataset.step);
    li.classList.toggle('active', s === n);
    li.classList.toggle('done', s < n);
  });
  document.querySelectorAll('[data-step-panel]').forEach((p) => p.classList.toggle('hidden', Number(p.dataset.stepPanel) !== n));
  if (n === 1) {
    $('setup-name').value = state.app?.name || '';
    ProviderEditor.mount($('setup-provider'), {
      presets: state.info.presets,
      models: state.info.models,
      resolved: state.app.provider,
      hasKey: state.app.hasApiKey,
      keyHint: state.app.keyHint,
      submitLabel: 'Check key and continue',
      getName: () => $('setup-name').value.trim(),
      onSaved: async (app) => {
        state.app = app;
        state.settings = await tp.invoke('settings:get');
        renderMe();
        if (state.settings.onboarded) go('home');
        else setStep(2);
      },
    });
    setTimeout(() => $('setup-name').focus(), 50);
  }
  if (n === 2) await renderPermissions();
  if (n === 3) {
    $('setup-holdkey').textContent = state.info.bindingLabels.hold;
    setTimeout(() => $('setup-try').focus(), 50);
  }
}

function permChip(chipId, ok, okText, badText) {
  const chip = $(chipId);
  chip.textContent = ok ? okText : badText;
  chip.className = `chip ${ok ? 'ok' : 'bad'}`;
}

async function renderPermissions() {
  const p = await tp.invoke('permissions:status');
  const micOk = p.microphone === 'granted';
  const mac = p.platform === 'darwin';
  for (const prefix of ['perm', 'set-perm']) {
    permChip(`${prefix}-mic`, micOk, 'Allowed', p.microphone === 'denied' ? 'Blocked' : 'Not allowed yet');
    permChip(`${prefix}-ax`, p.accessibility, 'Allowed', 'Not allowed yet');
    $(`${prefix}-mic-btn`).classList.toggle('hidden', micOk);
    $(`${prefix}-ax-btn`).classList.toggle('hidden', p.accessibility);
    $(`${prefix}-ax-row`).classList.toggle('hidden', !mac);
    $(`${prefix}-wayland`).classList.toggle('hidden', !p.wayland);
  }
  return p;
}

async function requestMic() {
  await tp.invoke('permissions:requestMic');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
  } catch {}
  renderPermissions();
}
async function requestAx() {
  await tp.invoke('permissions:requestAccessibility');
  renderPermissions();
}
$('perm-mic-btn').addEventListener('click', requestMic);
$('perm-ax-btn').addEventListener('click', requestAx);
$('set-perm-mic-btn').addEventListener('click', requestMic);
$('set-perm-ax-btn').addEventListener('click', requestAx);
$('setup-next-2').addEventListener('click', () => setStep(3));
$('setup-finish').addEventListener('click', async () => {
  state.settings = (await tp.invoke('settings:set', { onboarded: true })).settings;
  go('home');
});
window.addEventListener('focus', () => {
  if (!$('view-setup').classList.contains('hidden') && state.step === 2) renderPermissions();
  if (state.view === 'settings' && state.settingsTab === 'permissions') renderPermissions();
});

async function loadHome() {
  const name = state.app?.name;
  $('home-title').textContent = name ? `Welcome back, ${name.split(' ')[0]}` : 'Welcome back';
  const labels = state.info.bindingLabels;
  $('home-holdkey').textContent = labels.hold;
  $('home-toggle').textContent = labels.toggle;
  $('home-paste').textContent = labels.pasteLast;

  const usage = state.app?.usage || {};
  $('stat-week').textContent = (usage.wordsThisWeek || 0).toLocaleString();
  $('stat-total').textContent = (usage.totalWords || 0).toLocaleString();
  $('stat-saved').textContent = fmtMinutes((usage.totalWords || 0) / 40);

  $('history-off').classList.toggle('hidden', state.settings.saveHistory);
  $('history-off').textContent = 'History is turned off in Settings. New dictations are not saved.';
  state.history = await tp.invoke('history:list');
  renderHistory();
}

function renderHistory() {
  const q = $('history-search').value.trim().toLowerCase();
  const list = $('history');
  list.textContent = '';
  const items = state.history.filter((h) => !q || h.text.toLowerCase().includes(q) || (h.appName || '').toLowerCase().includes(q));
  for (const item of items.slice(0, 200)) {
    const raw = el('div', { class: 'raw hidden', text: `Heard: ${item.raw}` });
    const copy = async (e) => {
      await tp.invoke('clipboard:write', item.text);
      e.target.textContent = 'Copied';
      setTimeout(() => { e.target.textContent = 'Copy'; }, 1200);
    };
    const remove = async () => {
      const text = item.text.length > 80 ? `${item.text.slice(0, 80).trimEnd()}…` : item.text;
      const sure = await confirmDialog({
        title: 'Delete this dictation?',
        message: `"${text}" will be removed from your history. You can't undo this.`,
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!sure) return;
      await tp.invoke('history:remove', item.id);
      state.history = state.history.filter((h) => h.id !== item.id);
      renderHistory();
    };
    const text = el('div', { class: 'text', text: item.text });
    // holds the spelling fix or the rewrite buttons for this item
    const extra = el('div', { class: 'item-extra' });
    text.addEventListener('mouseup', () => {
      const picked = selectedWord(text);
      if (picked) openFixWord(item, picked, extra);
    });
    list.append(el('li', {},
      el('div', { class: 'meta' },
        el('span', { text: fmtTime(item.createdAt) }),
        item.appName ? el('span', { class: 'tag', text: item.appName }) : null,
        el('span', { text: `${item.words} words` }),
        el('span', { class: 'actions' },
          el('button', { class: 'btn ghost tiny', type: 'button', text: 'Copy', onclick: copy }),
          el('button', { class: 'btn ghost tiny', type: 'button', text: 'Rewrite', onclick: () => openRewrite(item, extra) }),
          item.raw ? el('button', { class: 'btn ghost tiny', type: 'button', text: 'Original', onclick: () => raw.classList.toggle('hidden') }) : null,
          el('button', { class: 'btn ghost tiny', type: 'button', text: 'Delete', onclick: remove }),
        ),
      ),
      text,
      extra,
      raw,
    ));
  }
  $('history-tip').classList.toggle('hidden', state.history.length === 0);
  $('history-empty').classList.toggle('hidden', items.length > 0);
  $('history-clear').disabled = state.history.length === 0;
  $('history-export').disabled = state.history.length === 0;
}
function replaceInHistory(updated) {
  if (updated) state.history = state.history.map((h) => (h.id === updated.id ? updated : h));
}

let historyNoteTimer = 0;
function historyNote(message) {
  const tip = $('history-tip');
  tip.dataset.text ??= tip.textContent;
  tip.textContent = message;
  tip.classList.add('ok');
  clearTimeout(historyNoteTimer);
  historyNoteTimer = setTimeout(() => {
    tip.textContent = tip.dataset.text;
    tip.classList.remove('ok');
  }, 4000);
}

// the word or short phrase selected inside one history item, without the punctuation around it
function selectedWord(container) {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !container.contains(sel.anchorNode) || !container.contains(sel.focusNode)) return '';
  const picked = sel.toString().trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!picked || picked.length > 40 || picked.split(/\s+/).length > 4) return '';
  return picked;
}

function openFixWord(item, wrong, box) {
  const input = el('input', { type: 'text', maxlength: '100', 'aria-label': 'Correct spelling' });
  input.value = wrong;
  const error = el('span', { class: 'fix-error' });
  const close = () => { box.textContent = ''; };
  const save = async (e) => {
    e.preventDefault();
    const right = input.value.trim();
    if (!right) return;
    try {
      await tp.invoke('dictionary:add', right);
      if (right !== wrong) replaceInHistory(await tp.invoke('history:fixWord', { id: item.id, from: wrong, to: right }));
      renderHistory();
      historyNote(`Saved. TalkPeak will spell it "${right}" from now on.`);
    } catch (err) {
      error.textContent = err.message;
    }
  };
  const form = el('form', { class: 'fix-word', onsubmit: save },
    el('span', { class: 'from', text: wrong }),
    el('span', { class: 'arrow', text: '→' }),
    input,
    el('button', { class: 'btn primary tiny', type: 'submit', text: 'Save spelling' }),
    el('button', { class: 'btn ghost tiny', type: 'button', text: 'Cancel', onclick: close }),
    error,
  );
  form.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  box.textContent = '';
  box.append(form);
  input.focus();
  input.select();
}

const REWRITE_ACTIONS = [['shorter', 'Shorter'], ['formal', 'More formal'], ['friendly', 'Friendlier'], ['grammar', 'Fix grammar']];

function openRewrite(item, box) {
  if (box.querySelector('.rewrite-bar')) {
    box.textContent = '';
    return;
  }
  const out = el('div', { class: 'rewrite-out hidden' });
  const lang = el('select', { 'aria-label': 'Translate into' });
  for (const [code, name] of Object.entries(state.info.languages)) lang.append(el('option', { value: code, text: name }));
  lang.value = state.settings.outputLanguage in state.info.languages ? state.settings.outputLanguage : 'en';
  const buttons = [];
  const rewrite = async (action, button) => {
    const label = button.textContent;
    buttons.forEach((b) => { b.disabled = true; });
    button.textContent = 'Rewriting…';
    try {
      const res = await tp.invoke('engine:rewrite', { text: item.text, action, language: lang.value });
      showRewrite(item, res.text, out);
    } catch (err) {
      out.textContent = '';
      out.append(el('div', { class: 'alert err', text: err.message }));
      out.classList.remove('hidden');
    } finally {
      button.textContent = label;
      buttons.forEach((b) => { b.disabled = false; });
    }
  };
  for (const [action, label] of [...REWRITE_ACTIONS, ['translate', 'Translate']]) {
    const b = el('button', { class: 'btn ghost tiny', type: 'button', text: label });
    b.addEventListener('click', () => rewrite(action, b));
    buttons.push(b);
  }
  const translate = buttons.pop();
  box.textContent = '';
  box.append(el('div', { class: 'rewrite-bar' }, ...buttons, el('span', { class: 'rewrite-gap' }), lang, translate), out);
  buttons.push(translate);
}

function showRewrite(item, text, out) {
  const copy = el('button', { class: 'btn ghost tiny', type: 'button', text: 'Copy' });
  copy.addEventListener('click', async () => {
    await tp.invoke('clipboard:write', text);
    copy.textContent = 'Copied';
    setTimeout(() => { copy.textContent = 'Copy'; }, 1200);
  });
  const keep = el('button', { class: 'btn primary tiny', type: 'button', text: 'Replace in history' });
  keep.addEventListener('click', async () => {
    replaceInHistory(await tp.invoke('history:update', { id: item.id, text }));
    renderHistory();
    historyNote('Replaced with the new version.');
  });
  out.textContent = '';
  out.append(el('div', { class: 'text', text }), el('div', { class: 'row' }, copy, keep));
  out.classList.remove('hidden');
}

$('history-search').addEventListener('input', renderHistory);
$('history-export').addEventListener('click', async (e) => {
  const n = await tp.invoke('history:export');
  e.target.textContent = `Copied ${n}`;
  setTimeout(() => { e.target.textContent = 'Copy all'; }, 1500);
});
$('history-clear').addEventListener('click', async () => {
  const sure = await confirmDialog({
    title: 'Clear history?',
    message: "This deletes every saved dictation on this computer. You can't undo it.",
    confirmLabel: 'Clear history',
    danger: true,
  });
  if (!sure) return;
  await tp.invoke('history:clear');
  state.history = [];
  renderHistory();
});

const dayKey = (value) => {
  const d = new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function sumBy(items, keyOf) {
  const totals = new Map();
  for (const item of items) {
    const key = keyOf(item);
    totals.set(key, (totals.get(key) || 0) + (item.words || 0));
  }
  return totals;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

const wordsIn = (list) => list.reduce((n, h) => n + (h.words || 0), 0);
const plural = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function fmtMinutes(min) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const hours = Math.floor(m / 60).toLocaleString();
  const rest = m % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function niceCeil(v) {
  if (v <= 10) return 10;
  const step = 10 ** Math.floor(Math.log10(v));
  const n = v / step;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * step;
}

function speakingSpeed(list) {
  const timed = list.filter((h) => h.durationMs > 0 && h.words > 0);
  const minutes = timed.reduce((n, h) => n + h.durationMs, 0) / 60000;
  return minutes > 0 ? wordsIn(timed) / minutes : 0;
}

function streaks(list) {
  const days = [...new Set(list.map((h) => dayKey(h.createdAt)))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const d of days) {
    run = prev !== null && addDays(prev, 1).getTime() === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  const set = new Set(days);
  let cursor = startOfToday();
  if (!set.has(cursor.getTime())) cursor = addDays(cursor, -1);
  let current = 0;
  while (set.has(cursor.getTime())) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  return { current, best };
}

const APP_NAMES = {
  msedge: 'Microsoft Edge', chrome: 'Google Chrome', firefox: 'Firefox', brave: 'Brave', opera: 'Opera', arc: 'Arc', safari: 'Safari',
  code: 'VS Code', cursor: 'Cursor', windsurf: 'Windsurf', kiro: 'Kiro', idea64: 'IntelliJ IDEA', pycharm64: 'PyCharm', devenv: 'Visual Studio',
  discord: 'Discord', discordptb: 'Discord', discordcanary: 'Discord', slack: 'Slack', teams: 'Teams', 'ms-teams': 'Teams',
  whatsapp: 'WhatsApp', telegram: 'Telegram', signal: 'Signal', zoom: 'Zoom', messenger: 'Messenger',
  winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', outlook: 'Outlook', olk: 'Outlook', onenote: 'OneNote',
  notion: 'Notion', obsidian: 'Obsidian', notepad: 'Notepad', 'notepad++': 'Notepad++', explorer: 'File Explorer',
  windowsterminal: 'Windows Terminal', powershell: 'PowerShell', pwsh: 'PowerShell', cmd: 'Command Prompt',
  chatgpt: 'ChatGPT', claude: 'Claude', spotify: 'Spotify', talkpeak: 'TalkPeak', electron: 'TalkPeak',
};
const SWATCHES = ['#c96442', '#4a86ec', '#3d9a70', '#9370e0', '#d39b32', '#2f9aa8'];
const CATEGORY_COLORS = { chat: '#c96442', email: '#4a86ec', docs: '#3d9a70', code: '#9370e0', ai: '#d39b32', other: '#8f8c84' };

function prettyApp(name) {
  const key = String(name || '').toLowerCase().replace(/\.exe$/, '').trim();
  if (APP_NAMES[key]) return APP_NAMES[key];
  return key ? key[0].toUpperCase() + key.slice(1) : 'Other apps';
}

function swatchFor(text) {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SWATCHES[hash % SWATCHES.length];
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

async function loadInsights() {
  state.history = await tp.invoke('history:list');
  renderInsights();
}

document.querySelectorAll('#ins-range-pick [data-value]').forEach((b) => b.addEventListener('click', () => {
  state.insightsRange = b.dataset.value;
  renderInsights();
}));

function renderInsights() {
  state.insightsRange ??= '7';
  setSegmented('ins-range-pick', state.insightsRange);
  const all = state.history;
  const days = state.insightsRange === 'all' ? null : Number(state.insightsRange);
  const today = startOfToday();
  const from = days ? addDays(today, -(days - 1)).getTime() : 0;
  const before = days ? addDays(today, -(2 * days - 1)).getTime() : 0;
  const items = all.filter((h) => new Date(h.createdAt).getTime() >= from);
  const prev = days ? all.filter((h) => { const t = new Date(h.createdAt).getTime(); return t >= before && t < from; }) : [];

  renderKpis(all, items, prev, days);
  renderActivity(all, days, today);
  renderApps(items);
  renderCategories(items);
  renderHeatmap(items);
  renderRecords(items);

  let note = '';
  if (!state.settings.saveHistory) note = 'History is off in Settings, so new dictations are not counted here.';
  else if (all.length >= 500) note = 'Insights use your last 500 saved dictations.';
  $('ins-note').textContent = note;
}

function setDelta(id, now, then, show) {
  const node = $(id);
  node.className = 'kpi-delta';
  node.textContent = '';
  node.title = '';
  if (!show || !then || !now) return;
  const change = Math.round(((now - then) / then) * 100);
  if (!Number.isFinite(change) || change === 0) return;
  node.textContent = `${change > 0 ? '↑' : '↓'} ${Math.abs(change)}%`;
  node.classList.add(change > 0 ? 'up' : 'down');
  node.title = `Compared with the ${days7or30(state.insightsRange)} before`;
}

const days7or30 = (range) => (range === '30' ? 'previous 30 days' : 'previous 7 days');

function renderKpis(all, items, prev, days) {
  const words = days ? wordsIn(items) : Math.max(state.app?.usage?.totalWords || 0, wordsIn(all));
  $('kpi-words').textContent = words.toLocaleString();
  $('kpi-words-sub').textContent = days ? plural(items.length, 'dictation', 'dictations') : 'all time';
  setDelta('kpi-words-delta', words, wordsIn(prev), Boolean(days));

  const wpm = speakingSpeed(items);
  $('kpi-speed').textContent = wpm ? Math.round(wpm).toLocaleString() : '–';
  $('kpi-speed-sub').textContent = wpm ? `${(wpm / 40).toFixed(1)}× faster than typing` : 'words per minute';
  setDelta('kpi-speed-delta', wpm, speakingSpeed(prev), Boolean(days));

  const { current, best } = streaks(all);
  $('kpi-streak').textContent = current.toLocaleString();
  $('kpi-streak-sub').textContent = best > current ? `Best: ${plural(best, 'day', 'days')}` : current ? 'Your best so far' : 'days in a row';

  $('kpi-saved').textContent = fmtMinutes(words / 40);
  $('kpi-saved-sub').textContent = 'vs. typing at 40 wpm';
  setDelta('kpi-saved-delta', words, wordsIn(prev), Boolean(days));
}

function activityBuckets(all, days, today) {
  const bucket = new Map();
  const keyOf = days
    ? (t) => dayKey(t)
    : (t) => {
      const d = new Date(dayKey(t));
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return d.getTime();
    };
  for (const h of all) {
    const k = keyOf(h.createdAt);
    const b = bucket.get(k) || { words: 0, count: 0 };
    b.words += h.words || 0;
    b.count += 1;
    bucket.set(k, b);
  }
  if (days) {
    return Array.from({ length: days }, (_, i) => {
      const date = addDays(today, i - (days - 1));
      const showLabel = days <= 7 || i % 5 === 4 || i === days - 1;
      return {
        ...(bucket.get(date.getTime()) || { words: 0, count: 0 }),
        current: i === days - 1,
        label: !showLabel ? '' : days <= 7 ? date.toLocaleDateString([], { weekday: 'short' }) : String(date.getDate()),
        title: date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }),
      };
    });
  }
  const thisWeek = keyOf(Date.now());
  const first = all.length ? Math.min(...all.map((h) => new Date(h.createdAt).getTime())) : Date.now();
  const span = Math.round((thisWeek - keyOf(first)) / (7 * 864e5)) + 1;
  const weeks = Math.max(8, Math.min(26, span));
  return Array.from({ length: weeks }, (_, i) => {
    const date = addDays(thisWeek, -7 * (weeks - 1 - i));
    return {
      ...(bucket.get(date.getTime()) || { words: 0, count: 0 }),
      current: i === weeks - 1,
      label: i % 4 === 3 || i === weeks - 1 ? date.toLocaleDateString([], { month: 'short', day: 'numeric' }) : '',
      title: `Week of ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`,
    };
  });
}

function renderActivity(all, days, today) {
  const buckets = activityBuckets(all, days, today);
  const total = buckets.reduce((n, b) => n + b.words, 0);
  const top = niceCeil(Math.max(0, ...buckets.map((b) => b.words)));
  const avg = total / buckets.length;
  $('ins-chart-wrap').style.setProperty('--cols', String(buckets.length));
  $('ins-activity-sub').textContent = total
    ? `${total.toLocaleString()} words · ${Math.round(avg).toLocaleString()} a ${days ? 'day' : 'week'} on average`
    : 'Nothing dictated in this period yet';

  const axis = $('ins-axis');
  axis.textContent = '';
  for (const v of [top, top / 2, 0]) axis.append(el('span', { text: v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : String(Math.round(v)) }));

  const chart = $('ins-chart');
  const labels = $('ins-xlabels');
  chart.textContent = '';
  labels.textContent = '';
  for (const b of buckets) {
    const bar = el('div', { class: `ins-bar${b.words ? '' : ' zero'}${b.current ? ' current' : ''}` });
    bar.style.height = `${(b.words / top) * 100}%`;
    const col = el('div', { class: 'ins-col' }, bar);
    col.addEventListener('mouseenter', () => showChartTip(col, bar, b));
    col.addEventListener('mouseleave', () => $('ins-tip').classList.add('hidden'));
    chart.append(col);
    labels.append(el('span', { class: b.current ? 'current' : '', text: b.label }));
  }

  const line = $('ins-avg');
  line.classList.toggle('hidden', !total);
  line.style.bottom = `${(avg / top) * 100}%`;
  $('ins-avg-label').textContent = `avg ${Math.round(avg).toLocaleString()}`;
}

function showChartTip(col, bar, b) {
  const plot = $('ins-plot').getBoundingClientRect();
  const c = col.getBoundingClientRect();
  const r = bar.getBoundingClientRect();
  const tip = $('ins-tip');
  tip.textContent = '';
  tip.append(el('strong', { text: plural(b.words, 'word', 'words') }), el('span', { text: `${b.title} · ${plural(b.count, 'dictation', 'dictations')}` }));
  const x = c.left - plot.left + c.width / 2;
  tip.style.left = `${Math.max(90, Math.min(plot.width - 90, x))}px`;
  tip.style.top = `${Math.min(r.top, plot.bottom - 3) - plot.top}px`;
  tip.classList.remove('hidden');
}

function renderApps(items) {
  const totals = new Map();
  for (const h of items) {
    if (!h.appName) continue;
    const name = prettyApp(h.appName);
    const t = totals.get(name) || { words: 0, count: 0 };
    t.words += h.words || 0;
    t.count += 1;
    totals.set(name, t);
  }
  const all = [...totals].sort((a, b) => b[1].words - a[1].words);
  const sum = all.reduce((n, [, t]) => n + t.words, 0) || 1;
  const top = all[0]?.[1].words || 1;
  const list = $('ins-apps');
  list.textContent = '';
  for (const [name, t] of all.slice(0, 6)) {
    const color = swatchFor(name);
    const avatar = el('span', { class: 'ins-avatar', text: name[0].toUpperCase() });
    avatar.style.background = color;
    const fill = el('i');
    fill.style.width = `${Math.max(3, (t.words / top) * 100)}%`;
    fill.style.background = color;
    list.append(el('li', { class: 'ins-app' },
      avatar,
      el('span', { class: 'ins-app-name', text: name }),
      el('span', { class: 'ins-app-value', text: `${t.words.toLocaleString()} · ${Math.round((t.words / sum) * 100)}%` }),
      el('span', { class: 'ins-meter' }, fill),
    ));
  }
  $('ins-apps-empty').classList.toggle('hidden', all.length > 0);
}

function renderCategories(items) {
  const labels = state.info.categories || {};
  const entries = [...sumBy(items, (h) => h.category || 'other')].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((n, [, v]) => n + v, 0);
  const svg = $('ins-donut');
  svg.textContent = '';
  const radius = 46;
  const ring = 2 * Math.PI * radius;
  svg.append(svgEl('circle', { cx: 60, cy: 60, r: radius, class: 'donut-track' }));
  let offset = 0;
  for (const [key, value] of entries) {
    const length = (value / total) * ring;
    const seg = svgEl('circle', {
      cx: 60, cy: 60, r: radius, class: 'donut-seg',
      'stroke-dasharray': `${Math.max(0.5, length - (entries.length > 1 ? 2 : 0))} ${ring}`,
      'stroke-dashoffset': -offset,
    });
    seg.style.stroke = CATEGORY_COLORS[key] || CATEGORY_COLORS.other;
    svg.append(seg);
    offset += length;
  }
  $('ins-donut-total').textContent = total.toLocaleString();

  const legend = $('ins-cats');
  legend.textContent = '';
  for (const [key, value] of entries) {
    const dot = el('span', { class: 'dot' });
    dot.style.background = CATEGORY_COLORS[key] || CATEGORY_COLORS.other;
    legend.append(el('li', {}, dot, el('span', { text: labels[key] || key }), el('span', { class: 'pct', text: `${Math.round((value / total) * 100)}%` })));
  }
  $('ins-cats-empty').classList.toggle('hidden', entries.length > 0);
  $('ins-donut-wrap').classList.toggle('hidden', entries.length === 0);
}

function renderHeatmap(items) {
  const counts = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const h of items) {
    const d = new Date(h.createdAt);
    counts[(d.getDay() + 6) % 7][d.getHours()] += 1;
  }
  const max = Math.max(0, ...counts.flat());
  const monday = new Date(2024, 0, 1);
  const dayName = (i) => addDays(monday, i).toLocaleDateString([], { weekday: 'short' });
  const hourName = (hr) => new Date(2000, 0, 1, hr).toLocaleTimeString([], { hour: 'numeric' });
  const grid = $('ins-heat');
  grid.textContent = '';
  let peak = null;
  counts.forEach((row, day) => {
    grid.append(el('span', { class: 'ins-heat-day', text: dayName(day) }));
    row.forEach((n, hour) => {
      const cell = el('i', { title: `${dayName(day)} ${hourName(hour)}: ${plural(n, 'dictation', 'dictations')}` });
      if (n) cell.style.background = `color-mix(in srgb, var(--accent) ${Math.round(25 + (n / max) * 75)}%, var(--bg-2))`;
      if (n && (!peak || n > peak.n)) peak = { n, day, hour };
      grid.append(cell);
    });
  });
  const hours = $('ins-heat-hours');
  hours.textContent = '';
  hours.append(el('span'));
  for (const hr of [0, 6, 12, 18]) hours.append(el('span', { text: hourName(hr) }));
  $('ins-heat-sub').textContent = peak
    ? `You dictate most on ${addDays(monday, peak.day).toLocaleDateString([], { weekday: 'long' })}s around ${hourName(peak.hour)}.`
    : 'Your busiest hours show up here.';
}

function renderRecords(items) {
  const list = $('ins-records');
  list.textContent = '';
  const add = (label, value, sub) => list.append(el('div', { class: 'ins-record' },
    el('dt', { text: label }),
    el('dd', {}, el('strong', { text: value }), el('span', { text: sub || '' })),
  ));
  if (!items.length) {
    add('Dictations', '0', 'in this period');
    add('Longest dictation', '–', '');
    add('Best day', '–', '');
    add('Time speaking', '0 min', 'microphone on');
    return;
  }
  const total = wordsIn(items);
  const longest = items.reduce((a, b) => ((b.words || 0) > (a.words || 0) ? b : a));
  const [bestDay, bestWords] = [...sumBy(items, (h) => dayKey(h.createdAt))].sort((a, b) => b[1] - a[1])[0];
  const spoken = items.reduce((n, h) => n + (h.durationMs || 0), 0) / 60000;
  add('Dictations', items.length.toLocaleString(), `${Math.round(total / items.length).toLocaleString()} words on average`);
  add('Longest dictation', plural(longest.words || 0, 'word', 'words'), `${longest.appName ? `${prettyApp(longest.appName)} · ` : ''}${fmtTime(longest.createdAt)}`);
  add('Best day', plural(bestWords, 'word', 'words'), new Date(bestDay).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }));
  add('Time speaking', fmtMinutes(spoken), 'microphone on');
}

async function loadDictionary() {
  showError('dict-error', null);
  try {
    renderDictionary(await tp.invoke('dictionary:list'));
  } catch (err) {
    showError('dict-error', err);
  }
}

function renderDictionary(words) {
  const list = $('dict-list');
  list.textContent = '';
  for (const w of words) {
    const remove = async () => {
      try {
        await tp.invoke('dictionary:remove', w.id);
        loadDictionary();
      } catch (err) {
        showError('dict-error', err);
      }
    };
    list.append(el('span', { class: 'word' }, w.word, el('button', { type: 'button', 'aria-label': `Remove ${w.word}`, text: '×', onclick: remove })));
  }
  $('dict-empty').classList.toggle('hidden', words.length > 0);
}

$('dict-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const word = $('dict-input').value.trim();
  if (!word) return;
  try {
    await tp.invoke('dictionary:add', word);
    $('dict-input').value = '';
    loadDictionary();
  } catch (err) {
    showError('dict-error', err);
  }
});

async function loadSnippets() {
  showError('snip-error', null);
  try {
    renderSnippets(await tp.invoke('snippets:list'));
  } catch (err) {
    showError('snip-error', err);
  }
}

function renderSnippets(snippets) {
  const list = $('snip-list');
  list.textContent = '';
  for (const s of snippets) {
    const edit = () => {
      $('snip-trigger').value = s.trigger;
      $('snip-expansion').value = s.expansion;
      $('snip-trigger').focus();
    };
    const remove = async () => {
      const sure = await confirmDialog({
        title: 'Delete this snippet?',
        message: `Saying "${s.trigger}" will no longer type its text. You can't undo this.`,
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!sure) return;
      try {
        await tp.invoke('snippets:remove', s.id);
        loadSnippets();
      } catch (err) {
        showError('snip-error', err);
      }
    };
    list.append(el('li', {},
      el('div', {}, el('div', { class: 'trigger', text: `"${s.trigger}"` }), el('div', { class: 'expansion', text: s.expansion })),
      el('div', { class: 'row' },
        el('button', { class: 'btn ghost tiny', type: 'button', text: 'Edit', onclick: edit }),
        el('button', { class: 'btn ghost tiny', type: 'button', text: 'Delete', onclick: remove }),
      ),
    ));
  }
  $('snip-empty').classList.toggle('hidden', snippets.length > 0);
}

$('snip-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await tp.invoke('snippets:save', { trigger: $('snip-trigger').value.trim(), expansion: $('snip-expansion').value });
    $('snip-trigger').value = '';
    $('snip-expansion').value = '';
    showError('snip-error', null);
    loadSnippets();
  } catch (err) {
    showError('snip-error', err);
  }
});

function renderStyle() {
  const grid = $('style-grid');
  grid.textContent = '';
  for (const [category, label] of Object.entries(state.info.categories)) {
    const select = el('select', { id: `style-${category}` });
    for (const [value, text] of STYLE_OPTIONS) select.append(el('option', { value, text }));
    select.value = state.settings.styles[category] || 'casual';
    select.addEventListener('change', async () => {
      state.settings = (await tp.invoke('settings:set', { styles: { [category]: select.value } })).settings;
    });
    grid.append(el('div', { class: 'card' }, el('label', { for: `style-${category}`, text: label }), select));
  }
  renderRules();
}

function renderRules() {
  const rules = state.settings.appRules || [];
  const list = $('rule-list');
  list.textContent = '';
  rules.forEach((r, i) => {
    const remove = async () => {
      const sure = await confirmDialog({
        title: 'Delete this rule?',
        message: `TalkPeak will stop following "${r.rule}" in ${r.app}.`,
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!sure) return;
      await saveSetting({ appRules: rules.filter((_, j) => j !== i) });
      renderRules();
    };
    list.append(el('li', {},
      el('div', {}, el('div', { class: 'trigger', text: r.app }), el('div', { class: 'expansion', text: r.rule })),
      el('div', { class: 'row' }, el('button', { class: 'btn ghost tiny', type: 'button', text: 'Delete', onclick: remove })),
    ));
  });
  $('rule-empty').classList.toggle('hidden', rules.length > 0);
}

$('rule-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const app = $('rule-app').value.trim();
  const rule = $('rule-text').value.trim();
  const rules = state.settings.appRules || [];
  showError('rule-error', null);
  if (app.length < 2 || !rule) {
    showError('rule-error', new Error('Type the app or website and the rule.'));
    return;
  }
  if (rules.length >= 30) {
    showError('rule-error', new Error('You can add up to 30 app rules.'));
    return;
  }
  await saveSetting({ appRules: [...rules, { app, rule }] });
  $('rule-app').value = '';
  $('rule-text').value = '';
  renderRules();
});

function showSettingsTab(name) {
  state.settingsTab = name;
  document.querySelectorAll('#settings-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('[data-tab-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.tabPanel !== name));
  if (name === 'permissions') renderPermissions();
}
document.querySelectorAll('#settings-tabs button').forEach((b) => b.addEventListener('click', () => {
  cancelRecording();
  closeCustomAccent();
  showSettingsTab(b.dataset.tab);
}));

async function saveSetting(patch) {
  const res = await tp.invoke('settings:set', patch);
  state.settings = res.settings;
  await refreshInfo();
  return res;
}

function setSegmented(id, value) {
  document.querySelectorAll(`#${id} [data-value]`).forEach((b) => b.classList.toggle('active', b.dataset.value === value));
}

async function loadSettings() {
  const s = state.settings;
  showSettingsTab(state.settingsTab);

  $('set-name').value = state.app.name || '';
  const lang = $('set-language');
  lang.textContent = '';
  for (const [code, name] of LANGUAGES) lang.append(el('option', { value: code, text: name }));
  lang.value = s.language || 'auto';
  $('set-sounds').checked = s.sounds;
  $('set-soundpack').value = s.soundPack || 'soft';
  $('set-quietvoice').checked = Boolean(s.quietVoice);
  $('set-login').checked = s.launchAtLogin;
  $('set-history').checked = s.saveHistory;
  $('set-autoupdate').checked = s.autoUpdate !== false;
  // the Store version can't do either, and unsigned Mac builds can't install their own updates
  $('set-login').closest('.setting').classList.toggle('hidden', Boolean(state.info.store));
  $('set-autoupdate').closest('.setting').classList.toggle('hidden', !state.info.selfUpdate);
  $('app-version').textContent = `TalkPeak ${state.info.version} · ${state.info.platform}`;

  ProviderEditor.mount($('settings-provider'), {
    presets: state.info.presets,
    models: state.info.models,
    resolved: state.app.provider,
    hasKey: state.app.hasApiKey,
    keyHint: state.app.keyHint,
    submitLabel: 'Save provider and models',
    onSaved: async (app) => {
      state.app = app;
      state.settings = await tp.invoke('settings:get');
      renderMe();
    },
    onDelete: deleteApiKey,
  });
  const out = $('set-output');
  out.textContent = '';
  out.append(el('option', { value: 'same', text: 'The language I speak' }));
  for (const [code, name] of Object.entries(state.info.languages)) out.append(el('option', { value: code, text: name }));
  out.value = s.outputLanguage || 'same';
  $('set-custom').value = s.customInstructions || '';

  renderBindings();
  $('set-doubletap').checked = s.doubleTapHandsFree !== false;

  const a = s.appearance;
  setSegmented('set-theme', a.theme);
  setSegmented('set-accent', a.accent);
  setSegmented('set-position', a.barPosition);
  setSegmented('set-size', a.barSize);
  setSegmented('set-barstyle', a.barStyle || 'default');
  $('set-margin').value = a.barMargin;
  $('margin-value').textContent = a.barMargin;
  $('set-screen').value = a.barScreen;
  $('set-resultcard').value = a.resultCard === 'always' || a.resultCard === 'never' ? a.resultCard : 'auto';
  $('set-flowbar').checked = s.showFlowBar;

  await renderPermissions();
  await loadMics();
}

async function loadMics() {
  const select = $('set-mic');
  let devices = [];
  try {
    devices = (await navigator.mediaDevices.enumerateDevices())
      .filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
  } catch {}
  select.textContent = '';
  select.append(el('option', { value: 'default', text: 'System default' }));
  devices.forEach((d, i) => select.append(el('option', { value: d.deviceId, text: d.label || `Microphone ${i + 1}` })));
  select.value = devices.some((d) => d.deviceId === state.settings.micDeviceId) ? state.settings.micDeviceId : 'default';
}

$('set-name-save').addEventListener('click', async (e) => {
  await saveSetting({ profile: { name: $('set-name').value.trim() } });
  state.app = await tp.invoke('state:get');
  renderMe();
  e.target.textContent = 'Saved';
  setTimeout(() => { e.target.textContent = 'Save'; }, 1200);
});
$('set-mic').addEventListener('change', (e) => saveSetting({ micDeviceId: e.target.value }));
$('set-language').addEventListener('change', (e) => saveSetting({ language: e.target.value }));
$('set-sounds').addEventListener('change', (e) => saveSetting({ sounds: e.target.checked }));
$('set-soundpack').addEventListener('change', (e) => saveSetting({ soundPack: e.target.value }));
$('set-quietvoice').addEventListener('change', (e) => saveSetting({ quietVoice: e.target.checked }));
$('backup-export').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  try {
    if (!(await tp.invoke('backup:export')).saved) return;
    button.textContent = 'Saved';
    setTimeout(() => { button.textContent = 'Export'; }, 1500);
  } catch (err) {
    $('backup-note').textContent = err.message;
  }
});
$('backup-import').addEventListener('click', async () => {
  const sure = await confirmDialog({
    title: 'Import a backup?',
    message: 'Your settings and shortcuts are replaced with the ones in the file, and its Dictionary words and Snippets are added to yours.',
    confirmLabel: 'Choose file',
  });
  if (!sure) return;
  try {
    const res = await tp.invoke('backup:import');
    if (!res.imported) return;
    state.settings = await tp.invoke('settings:get');
    await refreshInfo();
    applyAccent();
    await loadSettings();
    $('backup-note').textContent = `Imported ${res.settings} settings, ${res.words} words and ${res.snippets} snippets.`;
  } catch (err) {
    $('backup-note').textContent = err.message;
  }
});
$('set-login').addEventListener('change', (e) => saveSetting({ launchAtLogin: e.target.checked }));
$('set-history').addEventListener('change', (e) => saveSetting({ saveHistory: e.target.checked }));
$('set-autoupdate').addEventListener('change', (e) => saveSetting({ autoUpdate: e.target.checked }));
$('set-flowbar').addEventListener('change', (e) => saveSetting({ showFlowBar: e.target.checked }));
$('set-doubletap').addEventListener('change', (e) => saveSetting({ doubleTapHandsFree: e.target.checked }));
$('set-output').addEventListener('change', (e) => saveSetting({ outputLanguage: e.target.value }));
$('set-custom-save').addEventListener('click', async () => {
  await saveSetting({ customInstructions: $('set-custom').value.trim() });
  $('custom-saved').textContent = 'Saved';
  setTimeout(() => { $('custom-saved').textContent = ''; }, 1500);
});
async function deleteApiKey() {
  const sure = await confirmDialog({
    title: 'Delete your API key?',
    message: 'The key is removed from this computer. Dictation stops until you add one again.',
    confirmLabel: 'Delete key',
    danger: true,
  });
  if (!sure) return;
  state.app = await tp.invoke('engine:clearKey');
  state.step = 1;
  go('setup');
}

function wireSegmented(id, key) {
  document.querySelectorAll(`#${id} [data-value]:not([data-value="custom"])`).forEach((b) => b.addEventListener('click', async () => {
    setSegmented(id, b.dataset.value);
    if (key === 'accent') closeCustomAccent();
    await saveSetting({ appearance: { [key]: b.dataset.value } });
    if (key === 'accent') applyAccent();
  }));
}

const customBox = $('custom-accent');
const customSwatch = document.querySelector('#set-accent [data-value="custom"]');

const picker = ColorPicker.mount($('ca-picker'), { onInput: (hex) => tryCustomAccent(hex) });

// shows a colour in the code box and the preview and tries it on the app; typed codes keep the cursor where it is
function tryCustomAccent(hex, { typed = false } = {}) {
  if (!typed) $('ca-hex').value = hex;
  $('ca-preview').style.background = hex;
  $('ca-error').classList.add('hidden');
  applyAccent(hex);
}

function openCustomAccent() {
  const a = state.settings.appearance;
  const start = normalizeHex(a.customAccent)
    || normalizeHex(getComputedStyle(document.documentElement).getPropertyValue('--accent'))
    || '#c96442';
  picker.set(start);
  $('ca-hex').value = start;
  $('ca-preview').style.background = start;
  $('ca-error').classList.add('hidden');
  customBox.classList.remove('hidden');
  customSwatch.setAttribute('aria-expanded', 'true');
  $('ca-hex').focus();
  $('ca-hex').select();
}

function closeCustomAccent() {
  if (customBox.classList.contains('hidden')) return;
  customBox.classList.add('hidden');
  customSwatch.setAttribute('aria-expanded', 'false');
  applyAccent();
}

async function saveCustomAccent() {
  const hex = normalizeHex($('ca-hex').value);
  if (!hex) {
    $('ca-error').classList.remove('hidden');
    $('ca-hex').focus();
    return;
  }
  customBox.classList.add('hidden');
  customSwatch.setAttribute('aria-expanded', 'false');
  setSegmented('set-accent', 'custom');
  await saveSetting({ appearance: { accent: 'custom', customAccent: hex } });
  applyAccent();
}

customSwatch.addEventListener('click', () => (customBox.classList.contains('hidden') ? openCustomAccent() : closeCustomAccent()));
$('ca-hex').addEventListener('input', (e) => {
  const hex = normalizeHex(e.target.value);
  $('ca-error').classList.add('hidden');
  if (!hex) return;
  picker.set(hex);
  tryCustomAccent(hex, { typed: true });
});
customBox.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    closeCustomAccent();
    customSwatch.focus();
  } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    saveCustomAccent();
  }
});
// not every Chromium build has the eyedropper, so the button stays hidden without it
if ('EyeDropper' in window) {
  $('ca-dropper').classList.remove('hidden');
  $('ca-dropper').addEventListener('click', async () => {
    try {
      const hex = normalizeHex((await new window.EyeDropper().open()).sRGBHex);
      if (!hex) return;
      picker.set(hex);
      tryCustomAccent(hex);
    } catch {}
  });
}
$('ca-cancel').addEventListener('click', closeCustomAccent);
$('ca-save').addEventListener('click', saveCustomAccent);
wireSegmented('set-theme', 'theme');
wireSegmented('set-accent', 'accent');
wireSegmented('set-position', 'barPosition');
wireSegmented('set-size', 'barSize');
wireSegmented('set-barstyle', 'barStyle');
$('set-screen').addEventListener('change', (e) => saveSetting({ appearance: { barScreen: e.target.value } }));
$('set-resultcard').addEventListener('change', (e) => saveSetting({ appearance: { resultCard: e.target.value } }));
$('set-margin').addEventListener('input', (e) => { $('margin-value').textContent = e.target.value; });
$('set-margin').addEventListener('change', (e) => saveSetting({ appearance: { barMargin: Number(e.target.value) } }));
$('preview-bar').addEventListener('click', () => tp.invoke('flowbar:preview'));

function renderBindings() {
  const labels = state.info.bindingLabels;
  document.querySelectorAll('[data-binding]').forEach((row) => {
    const name = row.dataset.binding;
    const recording = state.recording === name;
    const label = row.querySelector('[data-binding-label]');
    const change = row.querySelector('[data-binding-change]');
    label.classList.toggle('live', recording);
    if (!recording) label.textContent = labels[name];
    change.textContent = recording ? 'Cancel' : 'Change';
    change.classList.toggle('recording', recording);
    row.querySelector('[data-binding-clear]').disabled = recording || labels[name] === 'Off';
  });
}

function bindingResult(res) {
  state.settings.bindings = res.bindings;
  state.info.bindingLabels = res.labels;
  showError('shortcut-error', res.errors?.length ? new Error(res.errors.join(' ')) : null);
}

async function startRecording(name) {
  if (state.recording) return;
  state.recording = name;
  showError('shortcut-error', null);
  renderBindings();
  document.querySelector(`[data-binding="${name}"] [data-binding-label]`).textContent = 'Press keys or a mouse button…';
  try {
    bindingResult(await tp.invoke('hotkeys:record', name));
  } catch (err) {
    showError('shortcut-error', err);
  } finally {
    state.recording = null;
    await refreshInfo();
    renderBindings();
  }
}

function cancelRecording() {
  if (state.recording) tp.invoke('hotkeys:cancelRecord');
}

document.querySelectorAll('[data-binding]').forEach((row) => {
  const name = row.dataset.binding;
  row.querySelector('[data-binding-change]').addEventListener('click', () => {
    if (state.recording === name) cancelRecording();
    else startRecording(name);
  });
  row.querySelector('[data-binding-clear]').addEventListener('click', async () => {
    try {
      bindingResult(await tp.invoke('hotkeys:set', { target: name, codes: [] }));
      await refreshInfo();
      renderBindings();
    } catch (err) {
      showError('shortcut-error', err);
    }
  });
});
$('shortcuts-reset').addEventListener('click', async () => {
  cancelRecording();
  bindingResult(await tp.invoke('hotkeys:reset'));
  await refreshInfo();
  renderBindings();
});
// stop Space from pressing a button while a shortcut is being recorded
window.addEventListener('keydown', (e) => { if (state.recording) e.preventDefault(); }, true);

function refreshLiveView() {
  if ($('shell').classList.contains('hidden')) return;
  if (state.view === 'home') loadHome();
  else if (state.view === 'insights') loadInsights();
}

tp.on('state:changed', (app) => {
  state.app = app;
  renderMe();
  refreshLiveView();
});
tp.on('history:changed', refreshLiveView);
tp.on('navigate', (view) => {
  if (!state.info) {
    state.pendingView = view;
    return;
  }
  go(view);
});
tp.on('permissions:changed', () => renderPermissions().catch(() => {}));
tp.on('hotkeys:recording', ({ target, label }) => {
  if (state.recording !== target) return;
  const node = document.querySelector(`[data-binding="${target}"] [data-binding-label]`);
  if (node) node.textContent = label;
});
tp.on('status', setStatus);

const RING = 2 * Math.PI * 52;
let update = { state: 'idle' };

function renderUpdate(next) {
  if (next) update = next;
  const { state: s, version, installing } = update;
  const percent = Math.max(0, Math.min(100, update.percent || 0));
  const offered = (s === 'downloading' || s === 'ready') && !installing;
  const button = $('tb-update');
  button.classList.toggle('hidden', !offered);
  if (offered) {
    const done = s === 'ready';
    button.classList.toggle('downloading', !done);
    button.title = done ? `Install TalkPeak ${version}` : `Downloading TalkPeak ${version}`;
    $('tb-update-fill').style.width = `${done ? 100 : percent}%`;
    $('tb-update-label').textContent = done ? 'Install update' : `Updating ${percent}%`;
  }

  const overlay = $('update-overlay');
  const failed = s === 'error';
  const finishing = s === 'installing' || s === 'ready';
  overlay.classList.toggle('hidden', !(installing || s === 'installing' || failed));
  overlay.classList.toggle('installing', finishing);
  overlay.classList.toggle('failed', failed);
  const shown = failed ? 0 : finishing ? 100 : percent;
  $('uo-progress').setAttribute('stroke-dasharray', String(RING));
  $('uo-progress').setAttribute('stroke-dashoffset', String(RING * (1 - shown / 100)));
  $('uo-bar').style.width = `${shown}%`;
  $('uo-pct').textContent = failed ? '' : finishing ? 'Restarting…' : `${percent}%`;
  $('uo-close').classList.toggle('hidden', !failed);
  if (failed) {
    $('uo-title').textContent = 'Update failed';
    $('uo-sub').textContent = update.error || 'Something went wrong.';
  } else if (finishing) {
    $('uo-title').textContent = 'Installing update';
    $('uo-sub').textContent = `TalkPeak ${version} is being installed and will open again by itself.`;
  } else {
    $('uo-title').textContent = 'Updating TalkPeak';
    $('uo-sub').textContent = `Downloading version ${version}`;
  }
}

$('tb-update').addEventListener('click', () => tp.invoke('update:install').then(renderUpdate));
$('uo-close').addEventListener('click', () => tp.invoke('update:dismiss').then(renderUpdate));
tp.on('update:changed', renderUpdate);

(async function boot() {
  [state.info, state.settings, state.app] = await Promise.all([tp.invoke('app:info'), tp.invoke('settings:get'), tp.invoke('state:get')]);
  document.body.dataset.platform = state.info.platform;
  applyAccent();
  renderMe();
  setStatus(await tp.invoke('status:get'));
  renderUpdate(await tp.invoke('update:get'));
  if (!state.app.ready) {
    state.step = 1;
    go('setup');
  } else if (!state.settings.onboarded) {
    state.step = 2;
    go('setup');
  } else {
    go(state.pendingView && state.pendingView !== 'setup' ? state.pendingView : 'home');
  }
})();
