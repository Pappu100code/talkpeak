'use strict';

/* global tp */

(function () {
  function h(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) node.setAttribute(k, v);
    }
    for (const c of children) if (c != null) node.append(c);
    return node;
  }

  const ICONS = {
    key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L19 4M16 7l2.5 2.5M14 9l2 2"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    server: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01M8 16.5h.01"/></svg>',
    pulse: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4l2-5 4 10 2-5h6"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  };
  // speed and accuracy, 0-100, for the model cards
  const MODEL_STATS = { fast: [95, 70], v1: [80, 85], v2: [65, 95], slow: [45, 100] };

  function svg(name, cls) {
    const span = h('span', { class: cls || 'pe-icon' });
    span.innerHTML = ICONS[name];
    return span;
  }

  function mount(root, { presets, models, resolved, hasKey, keyHint, submitLabel, getName, onSaved, onDelete }) {
    const state = {
      preset: resolved.preset,
      model: resolved.model,
      baseUrl: resolved.preset === 'custom' ? resolved.baseUrl : '',
      stt: resolved.model === 'custom' ? resolved.sttModel : '',
      llm: resolved.model === 'custom' ? resolved.llmModel : '',
    };
    const saved = { has: hasKey, preset: resolved.preset, key: '', hint: keyHint };
    let keyEdited = false;
    root.textContent = '';

    const providerGrid = h('div', { class: 'pe-providers', role: 'radiogroup', 'aria-label': 'Where the AI runs' });
    const baseUrlInput = h('input', { id: 'pe-baseurl', type: 'url', placeholder: 'https://your-server.example.com/v1', spellcheck: 'false' });
    baseUrlInput.value = state.baseUrl;
    baseUrlInput.addEventListener('input', () => { state.baseUrl = baseUrlInput.value.trim(); });
    const baseUrlWrap = h('div', { class: 'pe-server hidden' }, h('label', { for: 'pe-baseurl', text: 'Server address' }), baseUrlInput);

    const modelGrid = h('div', { class: 'pe-models', role: 'radiogroup', 'aria-label': 'Model' });
    const modelRuns = h('div', { class: 'pe-runs' });
    const sttInput = h('input', { type: 'text', spellcheck: 'false', placeholder: 'e.g. whisper-large-v3-turbo', 'aria-label': 'Speech model' });
    const llmInput = h('input', { type: 'text', spellcheck: 'false', placeholder: 'e.g. llama-3.3-70b', 'aria-label': 'Writing model' });
    sttInput.value = state.stt;
    llmInput.value = state.llm;
    sttInput.addEventListener('input', () => { state.stt = sttInput.value.trim(); });
    llmInput.addEventListener('input', () => { state.llm = llmInput.value.trim(); });
    const customWrap = h('div', { class: 'model-grid hidden mt-8' },
      h('div', {}, h('label', { text: 'Speech to text' }), sttInput),
      h('div', {}, h('label', { text: 'Writing and cleanup' }), llmInput),
    );

    const keyChip = h('span', { class: 'chip' });
    const keyInput = h('input', { id: 'pe-key', type: 'password', autocomplete: 'off', spellcheck: 'false' });
    keyInput.addEventListener('input', () => {
      keyEdited = true;
      showTest(null);
      renderKeyChip();
    });
    const showBtn = h('button', { type: 'button', class: 'btn ghost', text: 'Show' });
    const testBtn = h('button', { type: 'button', class: 'btn ghost', title: 'Check that this key works' });
    testBtn.append(svg('pulse'), h('span', { text: 'Test' }));
    const deleteBtn = onDelete ? h('button', { type: 'button', class: 'btn ghost danger-text key-delete', title: 'Delete this API key', 'aria-label': 'Delete API key' }) : null;
    if (deleteBtn) deleteBtn.append(svg('trash'), h('span', { text: 'Delete' }));
    const keyHelp = h('p', { class: 'muted small pe-help' });
    const testResult = h('div', { class: 'pe-test hidden', role: 'status' });
    const error = h('div', { class: 'alert err hidden', role: 'alert' });
    const submit = h('button', { type: 'submit', class: 'btn primary wide', text: submitLabel });

    const section = (title, icon, ...content) => h('div', { class: 'pe-section' },
      h('div', { class: 'pe-head' }, h('span', { class: 'pe-title' }, title), icon),
      ...content);

    const form = h('form', { class: 'provider-editor', novalidate: '' },
      section('Where should the AI run?', null, providerGrid, baseUrlWrap),
      section('Model', null, modelGrid, modelRuns, customWrap),
      section('API key', keyChip,
        h('div', { class: 'pe-key-row' },
          h('div', { class: 'pe-key' }, svg('key'), keyInput),
          showBtn, testBtn, deleteBtn),
        keyHelp,
        testResult),
      error,
      submit,
    );
    root.append(form);

    const preset = () => presets[state.preset];
    const onSavedKey = () => saved.has && state.preset === saved.preset;
    const modelChosen = (id) => state.model === id || (id === 'v1' && state.model === 'default');

    function showError(err) {
      error.textContent = err ? err.message || String(err) : '';
      error.classList.toggle('hidden', !err);
    }

    function showTest(kind, message) {
      testResult.className = `pe-test${kind ? ` ${kind}` : ' hidden'}`;
      testResult.textContent = '';
      if (!kind) return;
      testResult.append(svg(kind === 'ok' ? 'check' : 'pulse'), h('span', { text: message }));
    }

    function config() {
      const custom = state.model === 'custom';
      return {
        preset: state.preset,
        model: state.model,
        baseUrl: state.preset === 'custom' ? state.baseUrl : '',
        sttModel: custom ? state.stt : '',
        llmModel: custom ? state.llm : '',
      };
    }

    function chosenModels() {
      const p = preset();
      if (state.model === 'custom' || !p.models) return [state.stt, state.llm].filter(Boolean);
      const profile = p.models[state.model === 'default' ? 'v1' : state.model];
      return [profile.stt, profile.llm];
    }

    function renderProviders() {
      providerGrid.textContent = '';
      for (const [id, p] of Object.entries(presets)) {
        const on = id === state.preset;
        const mark = id === 'custom' ? svg('server', 'pe-mark') : h('span', { class: 'pe-mark', text: p.label[0] });
        providerGrid.append(h('button', {
          type: 'button',
          role: 'radio',
          'aria-checked': String(on),
          class: `pe-provider${on ? ' active' : ''}`,
          onclick: () => {
            if (state.preset === id) return;
            state.preset = id;
            keyEdited = false;
            if (id === 'custom') state.model = 'custom';
            else if (state.model === 'custom' && !state.stt && !state.llm) state.model = 'default';
            showError(null);
            showTest(null);
            render();
          },
        },
        h('span', { class: 'pe-provider-top' }, mark, h('span', { class: `pc-badge ${p.badge.toLowerCase()}`, text: p.badge })),
        h('span', { class: 'pe-provider-name', text: p.label }),
        h('span', { class: 'pe-provider-blurb', text: p.blurb }),
        svg('check', 'pe-check')));
      }
      baseUrlWrap.classList.toggle('hidden', state.preset !== 'custom');
    }

    function modelCard(id, label, note, badge) {
      const stats = MODEL_STATS[id];
      const meters = stats ? h('span', { class: 'pe-meters' },
        ...[['Speed', stats[0]], ['Accuracy', stats[1]]].map(([name, value]) => {
          const fill = h('b');
          fill.style.width = `${value}%`;
          return h('span', { class: 'pe-meter' }, h('span', { text: name }), h('i', {}, fill));
        })) : null;
      return h('button', {
        type: 'button',
        role: 'radio',
        'aria-checked': String(modelChosen(id)),
        class: `pe-model${modelChosen(id) ? ' active' : ''}${id === 'custom' ? ' custom' : ''}`,
        onclick: () => pickModel(id),
      },
      h('span', { class: 'pe-model-top' },
        id === 'custom' ? svg('sliders', 'pe-model-icon') : null,
        h('span', { class: 'pe-model-name', text: label }),
        badge ? h('span', { class: 'pe-model-badge', text: badge }) : null),
      h('span', { class: 'pe-model-note', text: note }),
      meters);
    }

    function pickModel(id) {
      state.model = id === 'v1' ? 'default' : id;
      if (state.model === 'custom' && !state.stt && preset().models) {
        state.stt = preset().models.v1.stt;
        state.llm = preset().models.v1.llm;
        sttInput.value = state.stt;
        llmInput.value = state.llm;
      }
      showTest(null);
      renderModels();
    }

    function renderModels() {
      const p = preset();
      modelGrid.textContent = '';
      modelGrid.classList.toggle('hidden', !p.models);
      if (p.models) {
        for (const m of models) modelGrid.append(modelCard(m.id, m.label, m.note, m.id === 'v1' ? 'Default' : ''));
        modelGrid.append(modelCard('custom', 'Custom', 'Type any two model names'));
      }
      const custom = state.model === 'custom';
      customWrap.classList.toggle('hidden', !custom);
      modelRuns.textContent = '';
      if (custom) {
        modelRuns.append(state.preset === 'custom' ? 'Enter the model names your server serves.' : `Type any ${p.label} models your key can use.`);
        return;
      }
      const [stt, llm] = chosenModels();
      modelRuns.append('Runs', h('span', { class: 'pe-chip', text: stt }), 'for speech and', h('span', { class: 'pe-chip llm', text: llm }), `for writing on ${p.label}.`);
    }

    function renderKeyChip() {
      if (testResult.classList.contains('ok')) {
        keyChip.textContent = 'Working';
        keyChip.className = 'chip ok';
      } else if (onSavedKey() && !keyEdited) {
        keyChip.textContent = 'Saved';
        keyChip.className = 'chip ok';
      } else if (keyInput.value.trim()) {
        keyChip.textContent = 'Not saved yet';
        keyChip.className = 'chip';
      } else {
        keyChip.textContent = preset().keyUrl ? 'Needed' : 'Optional';
        keyChip.className = 'chip';
      }
    }

    function renderKey() {
      const p = preset();
      const mine = onSavedKey();
      if (!keyEdited) keyInput.value = mine ? saved.key : '';
      keyInput.placeholder = mine && saved.hint ? `Saved ${saved.hint}` : p.keyPrefix ? `${p.keyPrefix}...` : 'API key (optional)';
      deleteBtn?.classList.toggle('hidden', !mine);
      keyHelp.textContent = '';
      if (p.keyUrl) {
        keyHelp.append(
          'Get one at ',
          h('a', { href: '#', text: p.keyUrl.replace(/^https:\/\//, ''), onclick: (e) => { e.preventDefault(); tp.invoke('app:openExternal', p.keyUrl); } }),
          '. Stored encrypted on this computer only.',
        );
      } else {
        keyHelp.textContent = 'Leave empty if your server does not need a key.';
      }
      renderKeyChip();
    }

    function render() {
      renderProviders();
      renderModels();
      renderKey();
    }

    showBtn.addEventListener('click', () => {
      keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
      showBtn.textContent = keyInput.type === 'password' ? 'Show' : 'Hide';
    });
    deleteBtn?.addEventListener('click', () => onDelete());

    testBtn.addEventListener('click', async () => {
      const key = keyInput.value.trim();
      if (!key && !onSavedKey() && state.preset !== 'custom') {
        showTest('err', 'Paste a key first.');
        renderKeyChip();
        return;
      }
      testBtn.disabled = true;
      testBtn.lastChild.textContent = 'Testing…';
      try {
        const res = await tp.invoke('engine:testKey', { key, provider: config() });
        const available = res.models || [];
        const missing = available.length ? chosenModels().filter((m) => !available.includes(m)) : [];
        if (missing.length) showTest('warn', `The key works, but it can't use ${missing.join(' or ')}. Pick another model.`);
        else showTest('ok', available.length ? `The key works. ${available.length} models are available.` : 'The key works.');
      } catch (err) {
        showTest('err', err.message || 'That key did not work.');
      } finally {
        testBtn.disabled = false;
        testBtn.lastChild.textContent = 'Test';
        renderKeyChip();
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError(null);
      const key = keyInput.value.trim();
      const cfg = config();
      if (!key && !onSavedKey() && state.preset !== 'custom') return showError(new Error('Paste your API key.'));
      if (state.preset === 'custom' && !/^https?:\/\//.test(cfg.baseUrl)) return showError(new Error('Enter your server address, starting with https://'));
      if (cfg.model === 'custom' && (!cfg.sttModel || !cfg.llmModel)) return showError(new Error('Type both model names.'));
      submit.disabled = true;
      const original = submit.textContent;
      submit.textContent = 'Checking your key…';
      try {
        const res = await tp.invoke('engine:saveKey', { key, provider: cfg, name: getName ? getName() : undefined });
        Object.assign(saved, { has: true, preset: state.preset, key: key || saved.key, hint: res.keyHint || saved.hint });
        keyEdited = false;
        renderKey();
        onSaved?.(res);
      } catch (err) {
        showError(err);
      } finally {
        submit.disabled = false;
        submit.textContent = original;
      }
      return undefined;
    });

    render();
    if (hasKey) {
      tp.invoke('engine:getKey')
        .then((key) => {
          saved.key = key || '';
          renderKey();
        })
        .catch(() => {});
    }
  }

  window.ProviderEditor = { mount };
})();
