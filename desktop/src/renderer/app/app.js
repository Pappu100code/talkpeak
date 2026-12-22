'use strict';

/* global tp, ProviderEditor */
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

function applyAccent() {
  document.documentElement.dataset.accent = state.settings?.appearance?.accent || 'clay';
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
  const loaders = { home: loadHome, insights: loadInsights, dictionary: loadDictionary, snippets: loadSnippets, style: renderStyle, settings: loadSettings };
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
  $('home-command').textContent = labels.command;

  const usage = state.app?.usage || {};
  $('stat-week').textContent = (usage.wordsThisWeek || 0).toLocaleString();
  $('stat-total').textContent = (usage.totalWords || 0).toLocaleString();
  $('stat-saved').textContent = `${Math.round((usage.totalWords || 0) / 40).toLocaleString()} min`;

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
    const raw = el('div', { class: 'raw hidden', text: item.mode === 'command' ? `Instruction: ${item.raw}` : `Heard: ${item.raw}` });
    const copy = async (e) => {
      await tp.invoke('clipboard:write', item.text);
      e.target.textContent = 'Copied';
      setTimeout(() => { e.target.textContent = 'Copy'; }, 1200);
    };
    const remove = async () => {
      await tp.invoke('history:remove', item.id);
      state.history = state.history.filter((h) => h.id !== item.id);
      renderHistory();
    };
    list.append(el('li', {},
      el('div', { class: 'meta' },
        el('span', { text: fmtTime(item.createdAt) }),
        item.appName ? el('span', { class: 'tag', text: item.appName }) : null,
        item.mode === 'command' ? el('span', { class: 'tag', text: 'Command' }) : null,
        el('span', { text: `${item.words} words` }),
        el('span', { class: 'actions' },
          el('button', { class: 'btn ghost tiny', type: 'button', text: 'Copy', onclick: copy }),
          item.raw ? el('button', { class: 'btn ghost tiny', type: 'button', text: 'Original', onclick: () => raw.classList.toggle('hidden') }) : null,
          el('button', { class: 'btn ghost tiny', type: 'button', text: 'Delete', onclick: remove }),
        ),
      ),
      el('div', { class: 'text', text: item.text }),
      raw,
    ));
  }
  $('history-empty').classList.toggle('hidden', items.length > 0);
  $('history-clear').disabled = state.history.length === 0;
  $('history-export').disabled = state.history.length === 0;
}
$('history-search').addEventListener('input', renderHistory);
$('history-export').addEventListener('click', async (e) => {
  const n = await tp.invoke('history:export');
  e.target.textContent = `Copied ${n}`;
  setTimeout(() => { e.target.textContent = 'Copy all'; }, 1500);
});
$('history-clear').addEventListener('click', async () => {
  if (!confirm('Delete all dictation history on this computer?')) return;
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

async function loadInsights() {
  state.history = await tp.invoke('history:list');
  renderInsights();
}

function renderInsights() {
  const items = state.history;
  const usage = state.app?.usage || {};
  const total = usage.totalWords || 0;
  const sessions = usage.totalSessions || 0;
  $('ins-words').textContent = total.toLocaleString();
  $('ins-words-sub').textContent = `in ${sessions.toLocaleString()} ${sessions === 1 ? 'dictation' : 'dictations'}`;
  $('ins-saved').textContent = `${Math.round(total / 40).toLocaleString()} min`;

  const timed = items.filter((h) => h.durationMs > 0 && h.words > 0);
  const minutes = timed.reduce((n, h) => n + h.durationMs, 0) / 60000;
  const spoken = timed.reduce((n, h) => n + h.words, 0);
  $('ins-wpm').textContent = minutes > 0 ? Math.round(spoken / minutes).toLocaleString() : '–';

  const days = new Set(items.map((h) => dayKey(h.createdAt)));
  const cursor = startOfToday();
  if (!days.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(cursor.getTime())) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  $('ins-streak').textContent = streak.toLocaleString();
  $('ins-streak-sub').textContent = streak === 1 ? 'day in a row' : 'days in a row';

  const perDay = sumBy(items, (h) => dayKey(h.createdAt));
  const first = startOfToday();
  first.setDate(first.getDate() - 13);
  const series = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(first);
    d.setDate(first.getDate() + i);
    series.push({ date: d, words: perDay.get(d.getTime()) || 0 });
  }
  const peak = Math.max(1, ...series.map((s) => s.words));
  const chart = $('ins-chart');
  chart.textContent = '';
  for (const s of series) {
    const bar = el('div', { class: s.words ? 'ins-bar' : 'ins-bar zero' });
    bar.style.height = `${Math.round((s.words / peak) * 100)}%`;
    const label = s.date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    chart.append(el('div', { class: 'ins-col', title: `${label}: ${s.words.toLocaleString()} words` },
      el('div', { class: 'ins-bar-wrap' }, bar),
      el('span', { class: 'ins-day', text: s.date.toLocaleDateString([], { weekday: 'narrow' }) }),
    ));
  }
  $('ins-range').textContent = `${series[0].date.toLocaleDateString([], { month: 'short', day: 'numeric' })} to today`;

  const apps = [...sumBy(items.filter((h) => h.appName), (h) => h.appName)]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, value]) => ({ label, value }));
  renderInsightBars('ins-apps', 'ins-apps-empty', apps);

  const labels = state.info.categories || {};
  const cats = [...sumBy(items, (h) => h.category || 'other')]
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => ({ label: labels[key] || key, value }));
  renderInsightBars('ins-cats', 'ins-cats-empty', cats);

  let note = '';
  if (!state.settings.saveHistory) note = 'History is off in Settings, so new dictations are not counted in speed, streak or the charts.';
  else if (items.length) note = `Speed, streak and charts use your last ${items.length.toLocaleString()} saved ${items.length === 1 ? 'dictation' : 'dictations'}.`;
  else note = 'Dictate something and your insights show up here.';
  $('ins-note').textContent = note;
}

function renderInsightBars(listId, emptyId, rows) {
  const list = $(listId);
  list.textContent = '';
  const top = Math.max(1, ...rows.map((r) => r.value));
  for (const r of rows) {
    const fill = el('i');
    fill.style.width = `${Math.max(2, Math.round((r.value / top) * 100))}%`;
    list.append(el('li', {},
      el('div', { class: 'ins-row' }, el('span', { text: r.label }), el('span', { class: 'muted', text: `${r.value.toLocaleString()} words` })),
      el('div', { class: 'ins-meter' }, fill),
    ));
  }
  $(emptyId).classList.toggle('hidden', rows.length > 0);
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
}

function showSettingsTab(name) {
  state.settingsTab = name;
  document.querySelectorAll('#settings-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('[data-tab-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.tabPanel !== name));
  if (name === 'permissions') renderPermissions();
}
document.querySelectorAll('#settings-tabs button').forEach((b) => b.addEventListener('click', () => {
  cancelRecording();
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
  $('set-login').checked = s.launchAtLogin;
  $('set-history').checked = s.saveHistory;
  $('set-autoupdate').checked = s.autoUpdate !== false;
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
  $('set-margin').value = a.barMargin;
  $('margin-value').textContent = a.barMargin;
  $('set-screen').value = a.barScreen;
  $('set-resultcard').value = a.resultCard || 'handsfree';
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
$('prov-remove').addEventListener('click', async () => {
  if (!confirm('Remove your API key from this computer? Dictation stops until you add one again.')) return;
  state.app = await tp.invoke('engine:clearKey');
  state.step = 1;
  go('setup');
});

function wireSegmented(id, key) {
  document.querySelectorAll(`#${id} [data-value]`).forEach((b) => b.addEventListener('click', async () => {
    setSegmented(id, b.dataset.value);
    await saveSetting({ appearance: { [key]: b.dataset.value } });
    if (key === 'accent') applyAccent();
  }));
}
wireSegmented('set-theme', 'theme');
wireSegmented('set-accent', 'accent');
wireSegmented('set-position', 'barPosition');
wireSegmented('set-size', 'barSize');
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

(async function boot() {
  [state.info, state.settings, state.app] = await Promise.all([tp.invoke('app:info'), tp.invoke('settings:get'), tp.invoke('state:get')]);
  document.body.dataset.platform = state.info.platform;
  applyAccent();
  renderMe();
  setStatus(await tp.invoke('status:get'));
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
