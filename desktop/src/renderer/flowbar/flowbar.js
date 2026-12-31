'use strict';

const body = document.body;
const pill = document.getElementById('pill');
const waveEl = document.getElementById('wave');
const lineEl = document.getElementById('line');
const linePaths = [...lineEl.querySelectorAll('path')];
const rings = [...document.querySelectorAll('#ripple i')];
const spectrumEl = document.getElementById('spectrum');
const meterEl = document.getElementById('meter');
const traceEl = document.getElementById('trace');
const tracePath = traceEl.querySelector('path');
const traceDot = traceEl.querySelector('circle');
const traceFade = document.getElementById('trace-fade');
const bloomEl = document.getElementById('bloom');
const blocksEl = document.getElementById('blocks');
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
const rewriteButtons = [...document.querySelectorAll('[data-rewrite]')];

// mirrored bars, newest level in the middle
const HALF = 9;
const BAR_COUNT = HALF * 2;
const MAX_BAR = 24;
const MIN_BAR = 3;
const BANDS = 14;
const SEGMENTS = 12;
const TRACE_POINTS = 56;
const LINE_LENGTH = 112;
const LINE_DEPTH = 28;
const PETALS = 12;
const BLOCK_COLS = 7;
const BLOCK_ROWS = 4;
// styles that draw tones (frequency bands) rather than plain volume
const BAND_STYLES = new Set(['spectrum', 'bloom', 'blocks']);

function makeChildren(parent, count, setup) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('i');
    setup?.(el, i);
    parent.appendChild(el);
    list.push(el);
  }
  return list;
}

const bars = makeChildren(waveEl, BAR_COUNT, (b, i) => {
  const fromCenter = Math.abs(i - (BAR_COUNT - 1) / 2);
  if (fromCenter > HALF - 2) b.className = 'edge';
  else if (fromCenter > HALF - 4) b.className = 'mid';
});
const bandBars = makeChildren(spectrumEl, BANDS);
// segments shade from the accent into its lighter tint
const segments = makeChildren(meterEl, SEGMENTS, (s, i) => s.style.setProperty('--mix', `${Math.round(100 - (i / (SEGMENTS - 1)) * 60)}%`));
const petals = makeChildren(bloomEl, PETALS, (p, i) => p.style.setProperty('--a', `${i * (360 / PETALS)}deg`));
// block i sits in column floor(i / rows), row i % rows counted from the bottom; higher rows are lighter
const blocks = makeChildren(blocksEl, BLOCK_COLS * BLOCK_ROWS, (b, i) => b.style.setProperty('--mix', `${Math.round(100 - ((i % BLOCK_ROWS) / (BLOCK_ROWS - 1)) * 55)}%`));
const blockLit = new Array(BLOCK_COLS).fill(0);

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

// each tone is [wave, start Hz, end Hz, delay s, length s]
const SOUND_PACKS = {
  soft: { gain: 0.06, start: [['sine', 560, 840, 0, 0.13]], stop: [['sine', 760, 500, 0, 0.13]], error: [['sine', 320, 230, 0, 0.13]] },
  chime: {
    gain: 0.05,
    start: [['sine', 660, 660, 0, 0.32], ['sine', 990, 990, 0.07, 0.38]],
    stop: [['sine', 990, 990, 0, 0.32], ['sine', 660, 660, 0.07, 0.38]],
    error: [['triangle', 330, 330, 0, 0.28], ['triangle', 262, 262, 0.1, 0.32]],
  },
  pop: { gain: 0.08, start: [['sine', 1200, 320, 0, 0.07]], stop: [['sine', 900, 240, 0, 0.07]], error: [['sine', 420, 140, 0, 0.12]] },
  click: {
    gain: 0.03,
    start: [['square', 2200, 2200, 0, 0.012]],
    stop: [['square', 1800, 1800, 0, 0.012], ['square', 1800, 1800, 0.06, 0.012]],
    error: [['square', 200, 180, 0, 0.12]],
  },
};
let soundPack = 'soft';
let soundCtx = null;

function beep(kind, pack = soundPack) {
  try {
    soundCtx ??= new AudioContext();
    const ctx = soundCtx;
    const set = SOUND_PACKS[pack] || SOUND_PACKS.soft;
    for (const [type, from, to, delay, length] of set[kind] || []) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + delay;
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + Math.min(0.08, length * 0.7));
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(set.gain, t + Math.min(0.012, length / 3));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + length + 0.01);
    }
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
    // --s is a length for bars, --k the same level as a 0-1 number for dots
    bars[i].style.setProperty('--s', `${(MIN_BAR + shown[i] * (MAX_BAR - MIN_BAR)).toFixed(1)}px`);
    bars[i].style.setProperty('--k', shown[i].toFixed(3));
  }
}

// three sine strands that follow the voice and fade to nothing at both ends
const STRANDS = [[1.5, 1, 0.0042], [2.2, -0.65, 0.0058], [3.1, 0.4, 0.0071]];
function drawLine(level, t) {
  const vertical = body.classList.contains('vertical');
  const mid = LINE_DEPTH / 2;
  const amp = 1.5 + level * (mid - 3);
  STRANDS.forEach(([freq, scale, speed], k) => {
    let d = '';
    for (let i = 0; i <= 48; i++) {
      const u = i / 48;
      const along = u * LINE_LENGTH;
      const across = mid + Math.sin(u * Math.PI * 2 * freq + t * speed) * Math.sin(Math.PI * u) ** 2 * amp * scale;
      const [x, y] = vertical ? [across, along] : [along, across];
      d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    linePaths[k].setAttribute('d', d);
  });
}

function drawSpectrum(bands, shown) {
  for (let i = 0; i < BANDS; i++) {
    const v = bands[i];
    shown[i] += (v - shown[i]) * (v > shown[i] ? 0.6 : 0.25);
    bandBars[i].style.setProperty('--s', `${(2 + shown[i] * 22).toFixed(1)}px`);
  }
}

// two bands per petal, mirrored so both sides match: low tones at the top, high tones at the bottom
function drawBloom(bands, shown) {
  const half = PETALS / 2;
  for (let j = 0; j <= half; j++) {
    const v = Math.max(bands[2 * j], bands[2 * j + 1]);
    shown[j] += (v - shown[j]) * (v > shown[j] ? 0.55 : 0.2);
    const k = shown[j].toFixed(2);
    petals[j].style.setProperty('--k', k);
    if (j > 0 && j < half) petals[PETALS - j].style.setProperty('--k', k);
  }
}

// two bands per column; only columns whose height changed are touched
function drawBlocks(bands, shown) {
  for (let c = 0; c < BLOCK_COLS; c++) {
    const v = Math.max(bands[2 * c], bands[2 * c + 1]);
    shown[c] += (v - shown[c]) * (v > shown[c] ? 0.6 : 0.25);
    const lit = Math.min(BLOCK_ROWS, Math.floor((shown[c] + 0.15) * BLOCK_ROWS));
    if (lit === blockLit[c]) continue;
    blockLit[c] = lit;
    for (let r = 0; r < BLOCK_ROWS; r++) blocks[c * BLOCK_ROWS + r].classList.toggle('on', r < lit);
  }
}

// stand-in frequencies for the preview, which has no microphone
function fakeBands(level, now) {
  const out = [];
  for (let i = 0; i < BANDS; i++) {
    const shape = 1 - (i / (BANDS - 1)) * 0.55;
    const flicker = 0.55 + 0.45 * Math.abs(Math.sin(now * 0.008 + i * 1.3));
    out.push(Math.min(1, level * shape * flicker * 1.25));
  }
  return out;
}

// log-spaced bands over the speech range, as [firstBin, endBin)
function bandEdges(sampleRate, fftSize) {
  const binHz = sampleRate / fftSize;
  const low = 90;
  const high = 6000;
  const edges = [];
  let start = Math.max(1, Math.round(low / binHz));
  for (let i = 1; i <= BANDS; i++) {
    const end = Math.max(start + 1, Math.round((low * (high / low) ** (i / BANDS)) / binHz));
    edges.push([start, end]);
    start = end;
  }
  return edges;
}

const meterState = { peak: -1, hold: 0, decay: 0, states: new Array(SEGMENTS).fill(0) };

// lit segments plus a peak marker that hangs on for a moment, like a studio meter
function drawMeter(m, level) {
  const lit = Math.round(Math.min(1, level * 1.15) * SEGMENTS);
  if (lit - 1 >= m.peak) {
    m.peak = lit - 1;
    m.hold = 18;
  } else if (m.hold > 0) {
    m.hold -= 1;
  } else if (m.peak >= 0) {
    m.decay = (m.decay + 1) % 2;
    if (m.decay === 0) m.peak -= 1;
  }
  for (let i = 0; i < SEGMENTS; i++) {
    const state = i < lit ? 1 : i === m.peak ? 2 : 0;
    if (state === m.states[i]) continue;
    m.states[i] = state;
    segments[i].classList.toggle('on', state === 1);
    segments[i].classList.toggle('peak', state === 2);
  }
}

// scrolling trace, newest point at the end; signs alternate so it reads like a waveform
function drawTrace(values) {
  const vertical = body.classList.contains('vertical');
  const mid = LINE_DEPTH / 2;
  const amp = mid - 2;
  const span = LINE_LENGTH - 3;
  let d = '';
  for (let i = 0; i < TRACE_POINTS; i++) {
    const along = (i / (TRACE_POINTS - 1)) * span;
    const across = mid + values[i] * amp;
    const [x, y] = vertical ? [across, along] : [along, across];
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  tracePath.setAttribute('d', d);
  const end = mid + values[TRACE_POINTS - 1] * amp;
  traceDot.setAttribute('cx', (vertical ? end : span).toFixed(1));
  traceDot.setAttribute('cy', (vertical ? span : end).toFixed(1));
}

function tickRipple(r, level, now) {
  if (level < 0.18 || now - r.last < 260) return;
  r.last = now;
  const i = r.next;
  r.next = (i + 1) % rings.length;
  r.anims[i]?.cancel();
  r.anims[i] = rings[i].animate(
    [{ transform: 'scale(0.3)', opacity: (0.35 + level * 0.55).toFixed(2) }, { transform: 'scale(1)', opacity: 0 }],
    { duration: 900, easing: 'cubic-bezier(0.25, 0.6, 0.35, 1)' },
  );
}

const FLAT_TRACE = new Array(TRACE_POINTS).fill(0);

function setLineBox() {
  const vertical = body.classList.contains('vertical');
  const box = vertical ? `0 0 ${LINE_DEPTH} ${LINE_LENGTH}` : `0 0 ${LINE_LENGTH} ${LINE_DEPTH}`;
  lineEl.setAttribute('viewBox', box);
  traceEl.setAttribute('viewBox', box);
  traceFade.setAttribute('x2', vertical ? '0' : String(LINE_LENGTH));
  traceFade.setAttribute('y2', vertical ? String(LINE_LENGTH) : '0');
}

function restVisuals() {
  bars.forEach((b) => {
    b.style.setProperty('--s', `${MIN_BAR}px`);
    b.style.setProperty('--k', '0');
  });
  bandBars.forEach((b) => b.style.setProperty('--s', '2px'));
  segments.forEach((s) => s.classList.remove('on', 'peak'));
  Object.assign(meterState, { peak: -1, hold: 0, decay: 0 });
  meterState.states.fill(0);
  rings.forEach((r) => r.getAnimations().forEach((a) => a.cancel()));
  petals.forEach((p) => p.style.setProperty('--k', '0'));
  blocks.forEach((b) => b.classList.remove('on'));
  blockLit.fill(0);
  pill.style.setProperty('--lv', '0');
  drawLine(0, performance.now());
  drawTrace(FLAT_TRACE);
}

// takes one level reading per tick and draws only the visual the current style shows
function createVisuals() {
  const levels = new Array(HALF).fill(0);
  const shown = new Array(BAR_COUNT).fill(0);
  const shownBands = new Array(BANDS).fill(0);
  const shownPetals = new Array(PETALS / 2 + 1).fill(0);
  const shownColumns = new Array(BLOCK_COLS).fill(0);
  const trace = new Array(TRACE_POINTS).fill(0);
  const ripple = { last: 0, next: 0, anims: [] };
  let tick = 0;
  let smooth = 0;
  let sign = 1;
  return (level, now, bands) => {
    if (tick++ % 2 === 0) {
      levels.pop();
      levels.unshift(level);
    } else {
      levels[0] = Math.max(levels[0], level);
    }
    smooth += (level - smooth) * (level > smooth ? 0.5 : 0.15);
    sign = -sign;
    trace.shift();
    trace.push(sign * (0.05 + level * 0.95));
    switch (body.dataset.style) {
      case 'wave': drawLine(smooth, now); break;
      case 'orb':
      case 'mic':
      case 'orbit': pill.style.setProperty('--lv', smooth.toFixed(3)); break;
      case 'ripple':
        pill.style.setProperty('--lv', smooth.toFixed(3));
        tickRipple(ripple, smooth, now);
        break;
      case 'spectrum': drawSpectrum(bands || fakeBands(level, now), shownBands); break;
      case 'bloom': drawBloom(bands || fakeBands(level, now), shownPetals); break;
      case 'blocks': drawBlocks(bands || fakeBands(level, now), shownColumns); break;
      case 'meter': drawMeter(meterState, smooth); break;
      case 'pulse': drawTrace(trace); break;
      default: drawWave(levels, shown, now);
    }
  };
}

function clock(ms) {
  const secs = Math.floor(ms / 1000);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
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

async function startRecording({ deviceId, sounds, soundPack: pack, quietVoice, source }) {
  if (rec) return;
  stopDemo();
  if (pack) soundPack = pack;
  const r = { stopRequested: false, cancelled: false, chunks: [], peak: 0, sounds };
  rec = r;
  modeEl.textContent = 'Hands-free';
  modeEl.classList.toggle('hidden', source !== 'toggle' && source !== 'click');
  timerEl.textContent = '0:00';
  restVisuals();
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
  let input = r.audioCtx.createMediaStreamSource(r.stream);
  let recordStream = r.stream;
  // quiet voice: lift a soft voice, with a limiter so normal speech doesn't clip
  if (quietVoice) {
    const boost = r.audioCtx.createGain();
    boost.gain.value = 3;
    const limiter = r.audioCtx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    const out = r.audioCtx.createMediaStreamDestination();
    input = input.connect(boost).connect(limiter);
    input.connect(out);
    recordStream = out.stream;
  }
  input.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const freq = new Uint8Array(analyser.frequencyBinCount);
  const edges = bandEdges(r.audioCtx.sampleRate, analyser.fftSize);
  const readBands = () => {
    analyser.getByteFrequencyData(freq);
    return edges.map(([lo, hi], i) => {
      let sum = 0;
      for (let k = lo; k < hi; k++) sum += freq[k];
      // speech is loudest low down, so lift the upper bands a little
      const v = ((sum / (hi - lo) / 255 - 0.3) / 0.55) * (0.85 + (0.35 * i) / (BANDS - 1));
      return Math.max(0, Math.min(1, v));
    });
  };
  const draw = createVisuals();

  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  r.recorder = new MediaRecorder(recordStream, { mimeType, audioBitsPerSecond: 32000 });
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
  r.meterTimer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / samples.length);
    r.peak = Math.max(r.peak, rms);
    const level = levelFromRms(rms);
    const now = performance.now();
    draw(level, now, BAND_STYLES.has(body.dataset.style) ? readBands() : null);

    if (level > 0.12) quietSince = now;
    pill.classList.toggle('quiet', now - quietSince > 3000);
    timerEl.textContent = clock(now - r.startedAt);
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

// pretend dictation for the settings page (no mic); "short" is the quick look while picking a style
const PEEK_MS = 2400;
let demo = null;

function stopDemo() {
  if (!demo) return;
  clearInterval(demo.meter);
  clearTimeout(demo.end);
  demo.timers.forEach(clearTimeout);
  demo = null;
}

function runDemo({ text = '', short = false }) {
  if (rec) return;
  if (demo && short) {
    if (demo.short) {
      clearTimeout(demo.end);
      demo.end = setTimeout(endDemo, PEEK_MS);
    }
    return;
  }
  stopDemo();
  hideCard(false);
  const d = { timers: [], short };
  demo = d;
  modeEl.textContent = 'Preview';
  modeEl.classList.remove('hidden');
  timerEl.textContent = '0:00';
  restVisuals();
  setView('recording');
  const draw = createVisuals();
  const started = performance.now();
  d.meter = setInterval(() => {
    const now = performance.now();
    const s = (now - started) / 1000;
    // about four syllables a second, with a short breath in the middle
    const voice = Math.abs(Math.sin(s * 6.5)) * (0.55 + 0.45 * Math.sin(s * 1.9));
    const pause = !short && s > 1.25 && s < 1.6;
    const level = pause ? 0.05 : Math.max(0, Math.min(1, 0.2 + voice * 0.65 + (Math.random() - 0.5) * 0.12));
    draw(level, now, null);
    timerEl.textContent = clock(now - started);
  }, 40);
  if (short) {
    d.end = setTimeout(endDemo, PEEK_MS);
    return;
  }
  d.timers.push(setTimeout(() => {
    clearInterval(d.meter);
    workingEl.textContent = 'Writing…';
    setView('processing');
  }, 2800));
  d.timers.push(setTimeout(() => {
    demo = null;
    const words = text.split(/\s+/).filter(Boolean).length;
    showResult({ text, words, pasted: true, showCard: true, preview: true });
  }, 3700));
}

function endDemo() {
  stopDemo();
  hideCard(false);
  setView('idle');
  window.flowbar.resultDone();
}

const result = { text: '', remaining: 0, total: 0, last: 0, raf: 0, hovered: false };

function hideCard(notify = true) {
  cancelAnimationFrame(result.raf);
  result.raf = 0;
  card.classList.add('hidden');
  card.classList.remove('busy');
  pill.classList.remove('with-card');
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

function showResult({ text, words, pasted, showCard, preview = false }) {
  messageEl.textContent = pasted ? `${words} ${words === 1 ? 'word' : 'words'}` : 'Copied to clipboard';
  setView('result', pasted ? '' : 'copied-only');
  if (!showCard) {
    hideCard(false);
    setTimeout(() => { if (pill.classList.contains('result')) window.flowbar.resultDone(); }, 1800);
    return;
  }
  result.text = text;
  result.preview = preview;
  cardText.textContent = text;
  cardText.scrollTop = 0;
  cardTitle.textContent = preview ? 'Preview' : pasted ? 'Typed for you' : 'No text box · copied for you';
  card.classList.toggle('warn', !pasted);
  card.classList.toggle('preview', preview);
  rewriteButtons.forEach((b) => b.classList.remove('working'));
  cardMeta.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
  cardCopy.classList.remove('copied');
  cardCopyLabel.textContent = 'Copy';
  card.classList.remove('hidden');
  pill.classList.add('with-card');
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = '';
  cancelAnimationFrame(result.raf);
  result.total = result.remaining = pasted ? 7000 : 15000;
  result.last = performance.now();
  result.raf = requestAnimationFrame(tickCard);
  reportHitAreas();
}

// Windows throws away the mouse-down on a window that can't take focus, so no
// pointerdown or click ever arrives here. Act on the release instead.
function onRelease(el, fn) {
  el.addEventListener('pointerup', (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    fn(e);
  });
}

onRelease(cardCopy, () => {
  window.flowbar.copy(result.text);
  cardCopy.classList.add('copied');
  cardCopyLabel.textContent = 'Copied';
  result.remaining = Math.max(result.remaining, 1500);
});
onRelease(document.getElementById('card-close'), () => hideCard());
// main rewrites the card's text, copies it and sends it back through onRewritten
rewriteButtons.forEach((b) => onRelease(b, () => {
  if (result.preview || card.classList.contains('busy')) return;
  card.classList.add('busy');
  b.classList.add('working');
  cardMeta.textContent = 'Rewriting…';
  result.remaining = Math.max(result.remaining, 8000);
  window.flowbar.rewrite(b.dataset.rewrite);
}));
window.flowbar.onRewritten((r) => {
  card.classList.remove('busy');
  rewriteButtons.forEach((b) => b.classList.remove('working'));
  if (r.error) {
    cardMeta.textContent = r.error;
    return;
  }
  result.text = r.text;
  cardText.textContent = r.text;
  cardText.scrollTop = 0;
  cardMeta.textContent = `${r.words} ${r.words === 1 ? 'word' : 'words'} · copied`;
  cardCopy.classList.add('copied');
  cardCopyLabel.textContent = 'Copied';
  result.remaining = Math.max(result.remaining, 6000);
  reportHitAreas();
});
onRelease(document.getElementById('cancel'), () => (demo ? endDemo() : window.flowbar.cancel()));
// anywhere else on the pill: start when idle, finish while recording
onRelease(pill, () => {
  if (demo) endDemo();
  else if (pill.classList.contains('idle') || pill.classList.contains('recording')) window.flowbar.click();
});

card.addEventListener('mouseenter', () => { result.hovered = true; });
card.addEventListener('mouseleave', () => { result.hovered = false; });

const HEX6 = /^#[0-9a-f]{6}$/i;
const toRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const toHex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const tint = (c, t) => c.map((v) => Math.round(v + (255 - v) * t));
function luminance(c) {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function applyCustomAccent(value) {
  const props = ['--a-dark', '--a-dark-2', '--on-accent'];
  if (!HEX6.test(value || '')) {
    props.forEach((p) => body.style.removeProperty(p));
    return false;
  }
  const picked = toRgb(value);
  // a very dark pick is lifted a little so it still shows on the dark bar
  let base = picked;
  for (let t = 0.1; luminance(base) < 0.1 && t <= 0.6; t += 0.1) base = tint(picked, t);
  body.style.setProperty('--a-dark', toHex(base));
  body.style.setProperty('--a-dark-2', toHex(tint(base, 0.45)));
  body.style.setProperty('--on-accent', luminance(base) > 0.3 ? '#1c1b1a' : '#ffffff');
  return true;
}

window.flowbar.onStart((opts) => {
  hideCard(false);
  startRecording(opts);
});
window.flowbar.onStop(stopRecording);
window.flowbar.onCancel(cancelRecording);
window.flowbar.onDemo(runDemo);
// picking a sound in Settings plays it here, where the Flow Bar's sounds come from
window.flowbar.onSound(({ pack }) => {
  if (pack) soundPack = pack;
  beep('start');
  setTimeout(() => beep('stop'), 450);
});
window.flowbar.onState((s) => {
  stopDemo();
  if (s.state !== 'result' && s.state !== 'idle') hideCard(false);
  if (s.state === 'result') {
    showResult(s);
  } else if (s.state === 'idle') {
    if (rec) return;
    hideCard(false);
    hintEl.textContent = s.hint || 'TalkPeak';
    setView('idle');
  } else if (s.state === 'processing') {
    workingEl.textContent = 'Writing…';
    setView('processing');
  } else if (s.state === 'message') {
    messageEl.textContent = s.message || '';
    if (s.kind === 'error' && rec === null) beep('error');
    setView('message', s.kind || 'info');
  }
});

window.flowbar.onAppearance((a) => {
  const [v, h] = String(a.position || 'bottom-center').split('-');
  body.dataset.v = v;
  body.dataset.h = h;
  const custom = applyCustomAccent(a.accent === 'custom' ? a.customAccent : null);
  body.dataset.accent = custom ? 'custom' : a.accent && a.accent !== 'custom' ? a.accent : 'clay';
  body.dataset.style = a.style || 'default';
  if (a.soundPack) soundPack = a.soundPack;
  body.classList.toggle('vertical', v === 'middle' && (h === 'left' || h === 'right'));
  body.style.setProperty('--scale', String(a.scale || 1));
  setLineBox();
  restVisuals();
  reportHitAreas();
});
