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

  function mount(root, { presets, models, resolved, hasKey, keyHint, submitLabel, getName, onSaved }) {
    const state = {
      preset: resolved.preset,
      model: resolved.model,
      baseUrl: resolved.preset === 'custom' ? resolved.baseUrl : '',
      stt: resolved.model === 'custom' ? resolved.sttModel : '',
      llm: resolved.model === 'custom' ? resolved.llmModel : '',
    };
    const savedPreset = resolved.preset;
    root.textContent = '';

    const providerList = h('div', { class: 'provider-list', role: 'radiogroup', 'aria-label': 'Where the AI runs' });

    const baseUrlInput = h('input', { id: 'pe-baseurl', type: 'url', placeholder: 'https://your-server.example.com/v1', spellcheck: 'false' });
    baseUrlInput.value = state.baseUrl;
    baseUrlInput.addEventListener('input', () => { state.baseUrl = baseUrlInput.value.trim(); });
    const baseUrlWrap = h('div', { class: 'hidden' }, h('label', { for: 'pe-baseurl', text: 'Server address' }), baseUrlInput);

    const modelSelect = h('select', { id: 'pe-model', class: 'block' });
    const modelNote = h('p', { class: 'muted small model-note' });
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

    const keyInput = h('input', { id: 'pe-key', type: 'password', autocomplete: 'off', spellcheck: 'false' });
    const showBtn = h('button', { type: 'button', class: 'btn ghost', text: 'Show' });
    const keyHelp = h('p', { class: 'muted small' });
    const error = h('div', { class: 'alert err hidden', role: 'alert' });
    const submit = h('button', { type: 'submit', class: 'btn primary wide', text: submitLabel });

    const form = h('form', { class: 'provider-editor', novalidate: '' },
      h('div', { class: 'pe-section' }, h('label', { class: 'pe-title', text: 'Where should the AI run?' }), providerList, baseUrlWrap),
      h('div', { class: 'pe-section' }, h('label', { class: 'pe-title', for: 'pe-model', text: 'Model' }), modelSelect, modelNote, customWrap),
      h('div', { class: 'pe-section' }, h('label', { class: 'pe-title', for: 'pe-key', text: 'API key' }), h('div', { class: 'row' }, keyInput, showBtn), keyHelp),
      error,
      submit,
    );
    root.append(form);

    const preset = () => presets[state.preset];

    function showError(err) {
      error.textContent = err ? err.message || String(err) : '';
      error.classList.toggle('hidden', !err);
    }

    function renderProviders() {
      providerList.textContent = '';
      for (const [id, p] of Object.entries(presets)) {
        const on = id === state.preset;
        providerList.append(h('button', {
          type: 'button',
          role: 'radio',
          'aria-checked': String(on),
          class: `provider-card${on ? ' active' : ''}`,
          onclick: () => {
            if (state.preset === id) return;
            state.preset = id;
            if (id === 'custom') state.model = 'custom';
            else if (state.model === 'custom' && !state.stt && !state.llm) state.model = 'default';
            showError(null);
            render();
          },
        },
        h('span', { class: 'pc-radio' }),
        h('span', { class: 'pc-body' },
          h('span', { class: 'pc-title' }, p.label, h('span', { class: `pc-badge ${p.badge.toLowerCase()}`, text: p.badge })),
          h('span', { class: 'pc-blurb', text: p.blurb }))));
      }
      baseUrlWrap.classList.toggle('hidden', state.preset !== 'custom');
    }

    function renderModels() {
      const p = preset();
      modelSelect.textContent = '';
      if (p.models) {
        const def = models.find((m) => m.id === 'v1');
        const opt = h('option', { value: 'default', text: 'Use default models' });
        opt.dataset.note = def.label;
        modelSelect.append(opt);
        for (const m of models) {
          const o = h('option', { value: m.id, text: m.label });
          o.dataset.note = m.note;
          modelSelect.append(o);
        }
      }
      const c = h('option', { value: 'custom', text: 'Custom models…' });
      c.dataset.note = 'Type model names';
      modelSelect.append(c);
      modelSelect.value = state.model;
      renderModelNote();
    }

    function renderModelNote() {
      const p = preset();
      const custom = state.model === 'custom';
      customWrap.classList.toggle('hidden', !custom);
      modelNote.textContent = '';
      if (custom) {
        modelNote.textContent = state.preset === 'custom'
          ? 'Enter the model names your server serves.'
          : `Type any ${p.label} model your key can use.`;
        return;
      }
      const profile = p.models[state.model === 'default' ? 'v1' : state.model];
      modelNote.append('Runs ', h('code', { text: profile.stt }), ' for speech and ', h('code', { text: profile.llm }), ` for writing, on ${p.label}.`);
    }
    modelSelect.addEventListener('change', () => {
      state.model = modelSelect.value;
      if (state.model === 'custom' && !state.stt && preset().models) {
        state.stt = preset().models.v1.stt;
        state.llm = preset().models.v1.llm;
        sttInput.value = state.stt;
        llmInput.value = state.llm;
      }
      renderModelNote();
    });

    function renderKey() {
      const p = preset();
      const keep = hasKey && state.preset === savedPreset;
      keyInput.placeholder = keep ? `Saved ${keyHint} · leave empty to keep it` : p.keyPrefix ? `${p.keyPrefix}...` : 'API key (optional)';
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

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError(null);
      const key = keyInput.value.trim();
      const custom = state.model === 'custom';
      const cfg = {
        preset: state.preset,
        model: state.model,
        baseUrl: state.preset === 'custom' ? state.baseUrl : '',
        sttModel: custom ? state.stt : '',
        llmModel: custom ? state.llm : '',
      };
      const keep = hasKey && state.preset === savedPreset;
      if (!key && !keep && state.preset !== 'custom') return showError(new Error('Paste your API key.'));
      if (state.preset === 'custom' && !/^https?:\/\//.test(cfg.baseUrl)) return showError(new Error('Enter your server address, starting with https://'));
      if (custom && (!cfg.sttModel || !cfg.llmModel)) return showError(new Error('Type both model names.'));
      submit.disabled = true;
      const original = submit.textContent;
      submit.textContent = 'Checking your key…';
      try {
        const res = await tp.invoke('engine:saveKey', { key, provider: cfg, name: getName ? getName() : undefined });
        keyInput.value = '';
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
  }

  window.ProviderEditor = { mount };
})();
