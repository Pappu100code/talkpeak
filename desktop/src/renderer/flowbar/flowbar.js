'use strict';

const pill = document.getElementById('pill');
const waveEl = document.getElementById('wave');
const timerEl = document.getElementById('timer');
const messageEl = document.getElementById('message');
const hintEl = document.getElementById('hint');
const modeEl = document.getElementById('mode');
const workingEl = document.getElementById('working-text');
const card = document.getElementById('card');
const cardText = document.getElementById('card-text');
const cardTitle = document.getElementById('card-title');
const cardMeta = document.getElementById('card-meta');
const cardCopy = document.getElementById('card-copy');
const cardCopyLabel = document.getElementById('card-copy-label');
const cardProgress = document.getElementById('card-progress');

// mirrored wave, newest level in the middle
const HALF = 9;
const BAR_COUNT = HALF * 2;
const MAX_BAR = 24;
const MIN_BAR = 3;
const bars = [];
for (let i = 0; i < BAR_COUNT; i++) {
  const b = document.createElement('i');
  const fromCenter = Math.abs(i - (BAR_COUNT - 1) / 2);
  if (fromCenter > HALF - 2) b.className = 'edge';
  else if (fromCenter > HALF - 4) b.className = 'mid';
  waveEl.appendChild(b);
  bars.push(b);
}

function setView(name, extra) {
  pill.className = `pill ${name}${extra ? ` ${extra}` : ''}`;
  reportHitAreas();
}

// main uses these rects to decide when the window takes clicks
let lastHitAreas = '';
function reportHitAreas() {
  const rects = [];
  for (const el of [pill, card]) {
    if (el.classList.contains('hidden')) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) rects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  }
  const key = JSON.stringify(rects);
  if (key === lastHitAreas) return;
  lastHitAreas = key;
  window.flowbar.hitAreas(rects);
}
setInterval(reportHitAreas, 150);

let soundCtx = null;
function beep(kind) {
  try {
    soundCtx ??= new AudioContext();
    const ctx = soundCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    const [from, to] = kind === 'start' ? [560, 840] : kind === 'stop' ? [760, 500] : [320, 230];
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + 0.08);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.06, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  } catch {}
}

// -58 dB (room noise) to -14 dB (loud speech); linear made normal speech look flat
function levelFromRms(rms) {
  if (rms <= 0) return 0;
  const db = 20 * Math.log10(rms);
  return Math.max(0, Math.min(1, (db + 58) / 44));
}

function drawWave(levels, shown, t) {
  for (let i = 0; i < BAR_COUNT; i++) {
    const dist = Math.abs(i - (BAR_COUNT - 1) / 2);
    const idx = Math.min(levels.length - 1, Math.floor(dist));
    const taper = 1 - (dist / HALF) * 0.45;
    const ripple = 0.04 * (1 + Math.sin(t / 180 + i * 0.7));
    const target = Math.max(levels[idx] * taper, ripple);
    shown[i] += (target - shown[i]) * (target > shown[i] ? 0.55 : 0.22);
    bars[i].style.height = `${MIN_BAR + shown[i] * (MAX_BAR - MIN_BAR)}px`;
  }
}

function restWave() {
  bars.forEach((b) => { b.style.height = `${MIN_BAR}px`; });
}

let rec = null;

function micErrorMessage(err) {
  if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) return 'Microphone is blocked. Allow it in Settings.';
  if (err && (err.name === 'NotFoundError' || err.name === 'OverconstrainedError')) return 'No microphone found. Pick one in Settings.';
  return 'Could not start the microphone.';
}

function cleanup(r) {
  clearInterval(r.meterTimer);
  r.stream?.getTracks().forEach((t) => t.stop());
  r.audioCtx?.close().catch(() => {});
}

async function startRecording({ deviceId, sounds, mode, source }) {
  if (rec) return;
  const r = { stopRequested: false, cancelled: false, chunks: [], peak: 0, sounds };
  rec = r;
  const label = mode === 'command' ? 'Command' : source === 'toggle' || source === 'click' ? 'Hands-free' : '';
  modeEl.textContent = label;
  modeEl.classList.toggle('hidden', !label);
  timerEl.textContent = '0:00';
  restWave();
  setView('recording');

  try {
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
    if (deviceId && deviceId !== 'default') audio.deviceId = { exact: deviceId };
    r.stream = await navigator.mediaDevices.getUserMedia({ audio });
  } catch (err) {
    rec = null;
    window.flowbar.error(micErrorMessage(err));
    return;
  }
  if (r.cancelled) {
    cleanup(r);
    return;
  }

  r.audioCtx = new AudioContext();
  r.audioCtx.resume().catch(() => {});
  const analyser = r.audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  r.audioCtx.createMediaStreamSource(r.stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const levels = new Array(HALF).fill(0);
  const shown = new Array(BAR_COUNT).fill(0);

  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  r.recorder = new MediaRecorder(r.stream, { mimeType, audioBitsPerSecond: 32000 });
  r.recorder.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
  r.recorder.onstop = async () => {
    const durationMs = performance.now() - r.startedAt;
    cleanup(r);
    if (rec === r) rec = null;
    if (r.cancelled) return;
    if (r.sounds) beep('stop');
    const buffer = await new Blob(r.chunks, { type: mimeType }).arrayBuffer();
    window.flowbar.sendAudio({ buffer, mimeType, durationMs, peak: r.peak });
  };

  r.recorder.start(250);
  r.startedAt = performance.now();
  if (sounds) beep('start');

  let quietSince = performance.now();
  let tick = 0;
  r.meterTimer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / samples.length);
    r.peak = Math.max(r.peak, rms);
    const level = levelFromRms(rms);

    if (tick++ % 2 === 0) {
      levels.pop();
      levels.unshift(level);
    } else {
      levels[0] = Math.max(levels[0], level);
    }
    const now = performance.now();
    drawWave(levels, shown, now);

    if (level > 0.12) quietSince = now;
    pill.classList.toggle('quiet', now - quietSince > 3000);

    const secs = Math.floor((now - r.startedAt) / 1000);
    timerEl.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  }, 40);

  if (r.stopRequested) r.recorder.stop();
}

function stopRecording() {
  const r = rec;
  if (!r) return;
  if (r.recorder && r.recorder.state === 'recording') r.recorder.stop();
  else r.stopRequested = true;
  workingEl.textContent = 'Writing…';
  setView('processing');
}

function cancelRecording() {
  const r = rec;
  if (!r) return;
  r.cancelled = true;
  rec = null;
  if (r.recorder && r.recorder.state === 'recording') r.recorder.stop();
  else cleanup(r);
}

const result = { text: '', remaining: 0, total: 0, last: 0, raf: 0, hovered: false };

function hideCard(notify = true) {
  cancelAnimationFrame(result.raf);
  result.raf = 0;
  card.classList.add('hidden');
  result.hovered = false;
  reportHitAreas();
  if (notify) window.flowbar.resultDone();
}

function tickCard(now) {
  if (!result.hovered) result.remaining -= now - result.last;
  result.last = now;
  cardProgress.style.transform = `scaleX(${Math.max(0, result.remaining / result.total)})`;
  if (result.remaining <= 0) {
    hideCard();
    return;
  }
  result.raf = requestAnimationFrame(tickCard);
}

function showResult({ text, words, pasted, showCard }) {
  messageEl.textContent = pasted ? `${words} ${words === 1 ? 'word' : 'words'}` : 'Copied to clipboard';
  setView('result', pasted ? '' : 'copied-only');
  if (!showCard) {
    hideCard(false);
    setTimeout(() => { if (pill.classList.contains('result')) window.flowbar.resultDone(); }, 1800);
    return;
  }
  result.text = text;
  cardText.textContent = text;
  cardText.scrollTop = 0;
  cardTitle.textContent = pasted ? 'Hands-free · typed for you' : 'Hands-free · on your clipboard';
  card.classList.toggle('warn', !pasted);
  cardMeta.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
  cardCopy.classList.remove('copied');
  cardCopyLabel.textContent = 'Copy';
  card.classList.remove('hidden');
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = '';
  cancelAnimationFrame(result.raf);
  result.total = result.remaining = pasted ? 7000 : 15000;
  result.last = performance.now();
  result.raf = requestAnimationFrame(tickCard);
  reportHitAreas();
}

// pointerdown, click is flaky in a window that never has focus
cardCopy.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  window.flowbar.copy(result.text);
  cardCopy.classList.add('copied');
  cardCopyLabel.textContent = 'Copied';
  result.remaining = Math.max(result.remaining, 1500);
});
document.getElementById('card-close').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  hideCard();
});

window.flowbar.onStart((opts) => {
  hideCard(false);
  startRecording(opts);
});
window.flowbar.onStop(stopRecording);
window.flowbar.onCancel(cancelRecording);
window.flowbar.onState((s) => {
  if (s.state !== 'result' && s.state !== 'idle') hideCard(false);
  if (s.state === 'result') {
    showResult(s);
  } else if (s.state === 'idle') {
    if (rec) return;
    hideCard(false);
    hintEl.textContent = s.hint || 'TalkPeak';
    setView('idle');
  } else if (s.state === 'processing') {
    workingEl.textContent = s.mode === 'command' ? 'Rewriting…' : 'Writing…';
    setView('processing');
  } else if (s.state === 'message') {
    messageEl.textContent = s.message || '';
    if (s.kind === 'error' && rec === null) beep('error');
    setView('message', s.kind || 'info');
  }
});

window.flowbar.onAppearance((a) => {
  const [v, h] = String(a.position || 'bottom-center').split('-');
  document.body.dataset.v = v;
  document.body.dataset.h = h;
  document.body.dataset.accent = a.accent || 'clay';
  document.body.style.setProperty('--scale', String(a.scale || 1));
});

card.addEventListener('mouseenter', () => { result.hovered = true; });
card.addEventListener('mouseleave', () => { result.hovered = false; });
document.getElementById('cancel').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); window.flowbar.cancel(); });
document.getElementById('stop').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); window.flowbar.click(); });
pill.addEventListener('click', () => {
  if (pill.classList.contains('idle')) window.flowbar.click();
});
