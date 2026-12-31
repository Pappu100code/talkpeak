'use strict';

/* global tp, confirmDialog */

// Record (the default) or upload a file; every item is saved in the list below and transcribed there.
// Small files go to the speech service as they are. Bigger ones, and formats it can't read,
// are decoded here at 16 kHz mono and sent as 10-minute WAV parts (about 19 MB each, under the 25 MB limit).
(function () {
  const $ = (id) => document.getElementById(id);
  const MAX_DIRECT = 24 * 1024 * 1024;
  const MAX_DECODE = 300 * 1024 * 1024;
  const RATE = 16000;
  const PART_SECONDS = 600;
  const BAR_MS = 60;
  const UPLOAD_TYPES = {
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a',
    'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/webm': 'webm', 'audio/ogg': 'ogg',
    'audio/flac': 'flac', 'audio/x-flac': 'flac', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/mpeg': 'mpeg',
  };
  const UPLOAD_EXT = /\.(mp3|mp4|m4a|wav|webm|ogg|oga|flac|mpeg|mpga)$/i;
  const HINTS = {
    live: 'Speak normally. TalkPeak records until you press Stop.',
    quiet: "TalkPeak can't hear anything. Check the microphone in Settings, General.",
    paused: 'Paused. Press Resume to carry on.',
  };
  const ICONS = {
    record: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
    upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13v3M12 11v7M15 13v3"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>',
  };

  let items = [];
  let loaded = false;
  // id -> { token, label, fraction } while that item is being transcribed
  const jobs = new Map();
  // the audio for each item, kept while the app is open so Try again doesn't need the file again
  const blobs = new Map();
  const open = new Set();
  let tokens = 0;
  let fresh = '';
  let recording = null;
  let hint = '';

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'icon') node.innerHTML = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (const c of children) if (c != null) node.append(c);
    return node;
  }

  function clock(seconds) {
    const s = Math.floor(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rest = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
  }

  const fmtDate = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

  function showError(message) {
    $('tx-error').textContent = message || '';
    $('tx-error').classList.toggle('hidden', !message);
  }

  function flash(button, text) {
    const before = button.textContent;
    button.textContent = text;
    setTimeout(() => { button.textContent = before; }, 1400);
  }

  // the speech service tells formats apart by the file name, so make sure it ends in one it knows
  function uploadName(name, type) {
    if (UPLOAD_EXT.test(name)) return name;
    return `${name || 'recording'}.${UPLOAD_TYPES[type] || 'webm'}`;
  }

  function encodeWav(samples) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const ascii = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
    ascii(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    ascii(8, 'WAVE');
    ascii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, RATE, true);
    view.setUint32(28, RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    ascii(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return buffer;
  }

  // one part, mixed down to mono, built only when it's about to be sent so long files don't fill memory
  function mixDown(audio, start, end) {
    const out = new Float32Array(end - start);
    const n = audio.numberOfChannels;
    for (let c = 0; c < n; c++) {
      const data = audio.getChannelData(c);
      for (let i = start; i < end; i++) out[i - start] += data[i] / n;
    }
    return out;
  }

  // free API plans have a per-minute limit that long files can hit, so wait it out a few times
  async function sendPart(part, onProgress, isStale) {
    for (let attempt = 0; ; attempt++) {
      try {
        return (await tp.invoke('transcribe:part', part)).text;
      } catch (err) {
        if (err.code !== 'rate_limited' || attempt >= 3 || isStale()) throw err;
        for (let s = 30; s > 0 && !isStale(); s--) {
          onProgress(`Your API plan's limit was reached. Trying again in ${s} s…`);
          await sleep(1000);
        }
      }
    }
  }

  async function transcribeBlob(blob, name, onProgress, isStale) {
    const type = (blob.type || '').split(';')[0].toLowerCase();
    if (blob.size <= MAX_DIRECT && (type in UPLOAD_TYPES || UPLOAD_EXT.test(name))) {
      onProgress('Transcribing…', 0.25);
      const text = await sendPart({ buffer: await blob.arrayBuffer(), mimeType: type || 'audio/webm', name: uploadName(name, type) }, onProgress, isStale);
      return { text, seconds: 0 };
    }
    if (blob.size > MAX_DECODE) throw new Error('This file is too big. Try one under 300 MB, or about 2 hours of audio.');
    onProgress('Getting the audio ready…', 0.05);
    let audio;
    try {
      audio = await new OfflineAudioContext(1, RATE, RATE).decodeAudioData(await blob.arrayBuffer());
    } catch {
      throw new Error("TalkPeak can't read the sound in this file. Try an MP3, M4A, WAV or MP4.");
    }
    const size = RATE * PART_SECONDS;
    const total = Math.ceil(audio.length / size);
    const texts = [];
    for (let n = 0; n < total; n++) {
      if (isStale()) return { text: '', seconds: 0 };
      onProgress(total > 1 ? `Transcribing part ${n + 1} of ${total}…` : 'Transcribing…', (n + 0.25) / total);
      const wav = encodeWav(mixDown(audio, n * size, Math.min(audio.length, (n + 1) * size)));
      texts.push(await sendPart({ buffer: wav, mimeType: 'audio/wav', name: `part-${n + 1}.wav` }, onProgress, isStale));
    }
    return { text: texts.filter(Boolean).join('\n\n'), seconds: audio.duration };
  }

  async function save(id, patch) {
    const updated = await tp.invoke('transcripts:update', { id, patch });
    items = items.map((t) => (t.id === id ? updated : t));
    render();
    return updated;
  }

  // updates the progress line of one item in place, so the rest of the list isn't redrawn
  function progress(id, token, label, fraction) {
    const job = jobs.get(id);
    if (!job || job.token !== token) return;
    job.label = label;
    if (fraction !== undefined) job.fraction = fraction;
    const row = document.querySelector(`.tx-item[data-id="${id}"]`);
    if (!row) return;
    row.querySelector('.tx-status').textContent = job.label;
    row.querySelector('.tx-meter i').style.width = `${Math.round(job.fraction * 100)}%`;
  }

  async function transcribeItem(item, blob) {
    const token = ++tokens;
    const isStale = () => jobs.get(item.id)?.token !== token;
    jobs.set(item.id, { token, label: 'Getting ready…', fraction: 0.02 });
    render();
    try {
      const { text, seconds } = await transcribeBlob(blob, item.name, (label, fraction) => progress(item.id, token, label, fraction), isStale);
      if (isStale()) return;
      if (!text.trim()) throw new Error('No speech was found in this recording.');
      jobs.delete(item.id);
      await save(item.id, { status: 'done', text, error: '', ...(seconds ? { seconds } : {}) });
    } catch (err) {
      if (isStale()) return;
      jobs.delete(item.id);
      await save(item.id, { status: 'failed', error: err.message || 'Something went wrong.' }).catch(() => {});
    }
  }

  async function cancel(item) {
    jobs.delete(item.id);
    await save(item.id, { status: 'failed', error: 'Cancelled.' });
  }

  async function retry(item) {
    showError('');
    let blob = blobs.get(item.id);
    if (!blob && item.hasAudio) {
      try {
        blob = new Blob([await tp.invoke('transcripts:audio', item.id)], { type: 'audio/webm' });
      } catch (err) {
        showError(err.message);
        return;
      }
    }
    if (!blob) {
      showError(`Upload "${item.name}" again to transcribe it.`);
      setMode('upload');
      return;
    }
    blobs.set(item.id, blob);
    transcribeItem(await save(item.id, { status: 'transcribing', error: '' }), blob);
  }

  async function remove(item) {
    const sure = await confirmDialog({
      title: 'Delete this recording?',
      message: `"${item.name}" and its text will be deleted${item.hasAudio ? ', along with the audio' : ''}. You can't undo this.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!sure) return;
    jobs.delete(item.id);
    blobs.delete(item.id);
    open.delete(item.id);
    await tp.invoke('transcripts:remove', item.id);
    items = items.filter((t) => t.id !== item.id);
    render();
  }

  async function summarize(item, button) {
    button.disabled = true;
    button.textContent = 'Summarizing…';
    showError('');
    try {
      const { text } = await tp.invoke('transcribe:summarize', { text: item.text });
      open.add(item.id);
      await save(item.id, { notes: text });
    } catch (err) {
      showError(err.message);
      button.disabled = false;
      button.textContent = item.notes ? 'Summarize again' : 'Summarize';
    }
  }

  async function saveText(item, button) {
    const text = item.notes ? `${item.notes}\n\n---\n\n${item.text}` : item.text;
    try {
      if ((await tp.invoke('transcribe:save', { name: item.name, text })).saved) flash(button, 'Saved');
    } catch (err) {
      showError(err.message);
    }
  }

  function rename(item, title) {
    const input = el('input', { type: 'text', maxlength: '120', class: 'tx-rename', 'aria-label': 'Name' });
    input.value = item.name;
    let done = false;
    const finish = async (keep) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (keep && name && name !== item.name) await save(item.id, { name }).catch((err) => showError(err.message));
      else render();
    };
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    title.replaceWith(input);
    input.focus();
    input.select();
  }

  function copyButton(text, label, primary = false) {
    const button = el('button', { class: `btn ${primary ? 'primary' : 'ghost'} tiny`, type: 'button', text: label });
    button.addEventListener('click', async () => {
      await tp.invoke('clipboard:write', text);
      flash(button, 'Copied');
    });
    return button;
  }

  function renderItem(item) {
    const job = jobs.get(item.id);
    const busy = Boolean(job);
    const failed = !busy && item.status !== 'done';
    const isOpen = !busy && !failed && open.has(item.id);
    const li = el('li', { class: `tx-item${busy ? ' busy' : ''}${failed ? ' failed' : ''}${isOpen ? ' open' : ''}${fresh === item.id ? ' fresh' : ''}`, 'data-id': item.id });

    const title = el('span', { class: 'tx-item-title', text: item.name });
    const meta = [fmtDate(item.createdAt), item.seconds ? clock(item.seconds) : '', item.words ? `${item.words.toLocaleString()} words` : '']
      .filter(Boolean).join(' · ');
    const head = el('div', { class: 'tx-item-head', role: 'button', tabindex: '0', 'aria-expanded': String(isOpen) },
      el('span', { class: `tx-kind ${item.source}`, icon: ICONS[item.source] || ICONS.record }),
      el('span', { class: 'tx-item-main' }, title, el('span', { class: 'tx-item-meta', text: meta })),
      busy ? el('span', { class: 'chip', text: 'Transcribing' }) : null,
      failed ? el('span', { class: 'chip bad', text: 'Not transcribed' }) : null,
      !busy && !failed ? el('span', { class: 'tx-chevron', icon: ICONS.chevron }) : null,
    );
    const toggle = () => {
      if (busy || failed) return;
      if (open.has(item.id)) open.delete(item.id);
      else open.add(item.id);
      render();
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggle();
    });
    li.append(head);

    if (busy) {
      const bar = el('i');
      bar.style.width = `${Math.round(job.fraction * 100)}%`;
      li.append(el('div', { class: 'tx-progress' },
        el('div', { class: 'row between' },
          el('span', { class: 'row' }, el('span', { class: 'tx-spin', 'aria-hidden': 'true' }), el('span', { class: 'tx-status', text: job.label })),
          el('button', { class: 'btn ghost tiny', type: 'button', text: 'Cancel', onclick: () => cancel(item) })),
        el('div', { class: 'tx-meter' }, bar)));
      return li;
    }
    if (failed) {
      li.append(el('p', { class: 'tx-item-error', text: item.error || 'This one stopped before it finished.' }));
      li.append(el('div', { class: 'tx-actions' },
        el('button', { class: 'btn primary tiny', type: 'button', text: 'Try again', onclick: () => retry(item) }),
        el('button', { class: 'btn ghost tiny danger-text', type: 'button', text: 'Delete', onclick: () => remove(item) })));
      return li;
    }

    if (isOpen) {
      if (item.notes) {
        li.append(el('div', { class: 'tx-notes' },
          el('div', { class: 'row between' }, el('strong', { text: 'Summary and action items' }), copyButton(item.notes, 'Copy summary')),
          el('div', { class: 'tx-notes-text', text: item.notes })));
      }
      li.append(el('div', { class: 'tx-text', text: item.text }));
    } else {
      li.append(el('p', { class: 'tx-preview', text: item.text }));
    }
    const summarizeButton = el('button', { class: 'btn ghost tiny', type: 'button', text: item.notes ? 'Summarize again' : 'Summarize' });
    summarizeButton.addEventListener('click', () => summarize(item, summarizeButton));
    li.append(el('div', { class: 'tx-actions' },
      copyButton(item.text, 'Copy text', true),
      summarizeButton,
      el('button', { class: 'btn ghost tiny', type: 'button', text: 'Save as text', onclick: (e) => saveText(item, e.currentTarget) }),
      el('button', { class: 'btn ghost tiny', type: 'button', text: 'Rename', onclick: () => rename(item, title) }),
      el('button', { class: 'btn ghost tiny danger-text', type: 'button', text: 'Delete', onclick: () => remove(item) })));
    return li;
  }

  function render() {
    const q = $('tx-search').value.trim().toLowerCase();
    const list = $('tx-list');
    const shown = items.filter((t) => !q || [t.name, t.text, t.notes].some((s) => String(s || '').toLowerCase().includes(q)));
    list.textContent = '';
    shown.forEach((t) => list.append(renderItem(t)));
    $('tx-count').textContent = items.length ? `· ${items.length}` : '';
    $('tx-empty').textContent = items.length ? 'Nothing matches your search.' : 'Your recordings and uploads show up here, with their text.';
    $('tx-empty').classList.toggle('hidden', shown.length > 0);
    if (fresh) {
      list.querySelector(`[data-id="${fresh}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      fresh = '';
    }
  }

  function setMode(next) {
    document.querySelectorAll('#tx-mode [data-mode]').forEach((b) => {
      const on = b.dataset.mode === next;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    $('tx-panel-record').classList.toggle('hidden', next !== 'record');
    $('tx-panel-upload').classList.toggle('hidden', next !== 'upload');
  }

  async function addItem(details, blob) {
    try {
      const item = await tp.invoke('transcripts:create', details);
      items.unshift(item);
      blobs.set(item.id, blob);
      fresh = item.id;
      transcribeItem(item, blob);
    } catch (err) {
      showError(err.message);
    }
  }

  function addUpload(file) {
    showError('');
    setMode('upload');
    $('tx-file-name').textContent = file.name;
    $('tx-file-info').textContent = `${fmtSize(file.size)} · saved below and turned into text`;
    addItem({ name: file.name, source: 'upload' }, file);
  }

  // -58 dB (room noise) to -14 dB (loud speech), the same scale as the Flow Bar
  function levelFromRms(rms) {
    if (rms <= 0) return 0;
    return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 58) / 44));
  }

  const elapsed = (rec) => (rec.elapsed + (rec.paused ? 0 : Date.now() - rec.resumedAt)) / 1000;

  function setHint(kind) {
    if (kind === hint) return;
    hint = kind;
    $('tx-hint').textContent = HINTS[kind];
    $('tx-hint').classList.toggle('warn', kind === 'quiet');
  }

  // the recording so far as bars, newest on the right; older ones fade out to the left
  function paintWave(canvas, bars, color, line) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const mid = h / 2;
    g.fillStyle = line;
    g.fillRect(0, mid - 0.5, w, 1);
    const step = 5;
    const shown = bars.slice(-Math.floor((w - 8) / step));
    g.fillStyle = color;
    shown.forEach((v, i) => {
      const x = w - 4 - (shown.length - i) * step;
      const half = Math.max(1.5, v * (mid - 8));
      g.globalAlpha = 0.25 + 0.75 * (x / w);
      g.beginPath();
      g.roundRect(x, mid - half, 3, half * 2, 1.5);
      g.fill();
    });
    g.globalAlpha = 1;
  }

  // reads the microphone every frame: the ring follows the voice, and a new bar is added every 60 ms
  function watchLevel(rec) {
    const m = rec.meter;
    const tick = (now) => {
      m.analyser.getFloatTimeDomainData(m.samples);
      let sum = 0;
      for (let i = 0; i < m.samples.length; i++) sum += m.samples[i] * m.samples[i];
      const level = levelFromRms(Math.sqrt(sum / m.samples.length));
      m.level += (level - m.level) * (level > m.level ? 0.5 : 0.12);
      $('tx-rec').style.setProperty('--lv', m.level.toFixed(3));
      if (level > 0.12) m.quietSince = now;
      if (!rec.paused && now - m.lastBar >= BAR_MS) {
        m.lastBar = now;
        m.bars.push(m.level);
        if (m.bars.length > 800) m.bars.splice(0, m.bars.length - 800);
      }
      setHint(rec.paused ? 'paused' : now - m.quietSince > 4000 ? 'quiet' : 'live');
      paintWave($('tx-wave'), m.bars, m.color, m.line);
      m.raf = requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  }

  const micName = (label) => String(label || '').replace(/^(Default|Communications) - /, '');

  // the same microphone as dictation, falling back to the default one if it's unplugged
  async function openMic() {
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
    let deviceId = 'default';
    try {
      deviceId = (await tp.invoke('settings:get')).micDeviceId || 'default';
    } catch {}
    if (deviceId !== 'default') {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: deviceId } } });
      } catch {}
    }
    return navigator.mediaDevices.getUserMedia({ audio });
  }

  async function describeMic() {
    try {
      const id = (await tp.invoke('settings:get')).micDeviceId || 'default';
      const mics = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
      const mic = mics.find((d) => d.deviceId === id) || mics.find((d) => d.deviceId === 'default') || mics[0];
      const name = micName(mic?.label);
      $('tx-idle-mic').textContent = name
        ? `Uses ${name}. It's saved below and turned into text as soon as you stop.`
        : "It's saved below and turned into text as soon as you stop.";
    } catch {}
  }

  function showLive(on) {
    $('tx-idle').classList.toggle('hidden', on);
    $('tx-live').classList.toggle('hidden', !on);
  }

  async function startRecording() {
    if (recording) return;
    showError('');
    let stream;
    try {
      stream = await openMic();
    } catch {
      showError('TalkPeak could not use your microphone. Check Settings, Permissions.');
      return;
    }
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    const css = getComputedStyle(document.documentElement);
    const ctx = new AudioContext();
    ctx.resume().catch(() => {});
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const rec = {
      stream,
      chunks: [],
      startedAt: Date.now(),
      resumedAt: Date.now(),
      elapsed: 0,
      paused: false,
      keep: false,
      timer: 0,
      meter: {
        ctx, analyser, samples: new Float32Array(analyser.fftSize), bars: [], level: 0, lastBar: 0, quietSince: performance.now(), raf: 0,
        color: css.getPropertyValue('--accent').trim() || '#c96442',
        line: css.getPropertyValue('--line-2').trim() || '#d6d3c8',
      },
    };
    rec.recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
    rec.recorder.ondataavailable = (e) => { if (e.data && e.data.size) rec.chunks.push(e.data); };
    rec.recorder.onstop = () => {
      clearInterval(rec.timer);
      cancelAnimationFrame(rec.meter.raf);
      rec.meter.ctx.close().catch(() => {});
      rec.stream.getTracks().forEach((t) => t.stop());
      if (recording === rec) recording = null;
      showLive(false);
      if (!rec.keep) return;
      const when = new Date(rec.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      const blob = new Blob(rec.chunks, { type: 'audio/webm' });
      blob.arrayBuffer().then((audio) => addItem({ name: `Recording ${when}`, source: 'record', seconds: elapsed(rec), audio }, blob));
    };
    recording = rec;
    rec.recorder.start(1000);

    $('tx-mic').textContent = micName(stream.getAudioTracks()[0]?.label) ? `From ${micName(stream.getAudioTracks()[0].label)}` : 'From your microphone';
    $('tx-live-label').textContent = 'Recording';
    $('tx-pause').textContent = 'Pause';
    $('tx-live').classList.remove('paused');
    $('tx-clock').textContent = '0:00';
    hint = '';
    setHint('live');
    rec.timer = setInterval(() => { $('tx-clock').textContent = clock(elapsed(rec)); }, 250);
    showLive(true);
    watchLevel(rec);
  }

  function togglePause() {
    const rec = recording;
    if (!rec || rec.recorder.state === 'inactive') return;
    if (rec.paused) {
      rec.recorder.resume();
      rec.resumedAt = Date.now();
    } else {
      rec.recorder.pause();
      rec.elapsed += Date.now() - rec.resumedAt;
    }
    rec.paused = !rec.paused;
    rec.meter.quietSince = performance.now();
    $('tx-live').classList.toggle('paused', rec.paused);
    $('tx-live-label').textContent = rec.paused ? 'Paused' : 'Recording';
    $('tx-pause').textContent = rec.paused ? 'Resume' : 'Pause';
  }

  function stopRecording(keep) {
    const rec = recording;
    if (!rec) return;
    if (!rec.paused) rec.elapsed += Date.now() - rec.resumedAt;
    rec.paused = true;
    rec.keep = keep;
    rec.recorder.stop();
  }

  // a few seconds is nothing to lose, but a longer recording gets a question first
  async function discard() {
    const rec = recording;
    if (!rec) return;
    if (elapsed(rec) > 5) {
      const sure = await confirmDialog({ title: 'Discard this recording?', message: "It won't be saved or turned into text.", confirmLabel: 'Discard', danger: true });
      if (!sure || recording !== rec) return;
    }
    stopRecording(false);
  }

  document.querySelectorAll('#tx-mode [data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('tx-record').addEventListener('click', startRecording);
  $('tx-pause').addEventListener('click', togglePause);
  $('tx-stop').addEventListener('click', () => stopRecording(true));
  $('tx-discard').addEventListener('click', discard);
  $('tx-upload').addEventListener('click', () => $('tx-file').click());
  $('tx-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) addUpload(file);
  });
  $('tx-search').addEventListener('input', render);

  // a file can be dropped anywhere on the page, not only on the upload box
  const page = $('view-transcribe');
  page.addEventListener('dragover', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    $('tx-drop').classList.add('over');
  });
  page.addEventListener('dragleave', (e) => {
    if (!page.contains(e.relatedTarget)) $('tx-drop').classList.remove('over');
  });
  page.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    $('tx-drop').classList.remove('over');
    addUpload(file);
  });

  window.Transcriber = {
    async open() {
      describeMic();
      if (!loaded) {
        try {
          items = await tp.invoke('transcripts:list');
          loaded = true;
        } catch (err) {
          showError(err.message);
        }
      }
      render();
    },
  };
})();
