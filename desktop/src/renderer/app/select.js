'use strict';

// native <select> popups ignore the theme on Windows and Linux; the hidden <select> keeps the value
(function () {
  const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  let open = null;

  const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function labelFor(select) {
    const opt = select.options[select.selectedIndex];
    return opt ? opt.textContent : '';
  }

  function sync(select) {
    const btn = select._tpButton;
    if (!btn) return;
    btn.querySelector('.tp-select-label').textContent = labelFor(select) || 'Choose…';
    btn.disabled = select.disabled;
  }

  function close(focusButton = false) {
    if (!open) return;
    const { pop, button } = open;
    pop.remove();
    button.setAttribute('aria-expanded', 'false');
    button.classList.remove('open');
    open = null;
    window.removeEventListener('resize', onWindowChange);
    document.removeEventListener('scroll', onWindowChange, true);
    if (focusButton) button.focus();
  }

  function onWindowChange(e) {
    if (open && e && e.target && open.pop.contains(e.target)) return;
    close();
  }

  function choose(select, value) {
    if (valueDesc.get.call(select) !== value) {
      valueDesc.set.call(select, value);
      sync(select);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    close(true);
  }

  function setActive(index) {
    const visible = open.items.filter((i) => !i.hidden);
    if (!visible.length) return;
    const i = Math.max(0, Math.min(visible.length - 1, index));
    open.items.forEach((it) => it.classList.remove('active'));
    visible[i].classList.add('active');
    visible[i].scrollIntoView({ block: 'nearest' });
    open.active = i;
  }

  function place(pop, button) {
    const r = button.getBoundingClientRect();
    const width = Math.max(r.width, 220);
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const maxH = Math.min(320, Math.max(below, above));
    pop.style.width = `${width}px`;
    pop.style.maxHeight = `${maxH}px`;
    const left = Math.min(r.left, window.innerWidth - width - 12);
    pop.style.left = `${Math.max(12, left)}px`;
    if (below >= Math.min(220, pop.scrollHeight) || below >= above) {
      pop.style.top = `${r.bottom + 6}px`;
      pop.classList.remove('up');
    } else {
      pop.style.top = `${Math.max(12, r.top - 6 - Math.min(maxH, pop.scrollHeight))}px`;
      pop.classList.add('up');
    }
  }

  function openFor(select) {
    close();
    const button = select._tpButton;
    const pop = document.createElement('div');
    pop.className = 'tp-select-pop';
    pop.setAttribute('role', 'listbox');

    const searchable = select.options.length > 10;
    let search = null;
    if (searchable) {
      search = document.createElement('input');
      search.type = 'search';
      search.className = 'tp-select-search';
      search.placeholder = 'Search';
      search.setAttribute('aria-label', 'Search options');
      pop.appendChild(search);
    }
    const list = document.createElement('div');
    list.className = 'tp-select-list';
    pop.appendChild(list);

    const current = valueDesc.get.call(select);
    const items = [];
    for (const opt of select.options) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'tp-select-item';
      item.setAttribute('role', 'option');
      item.dataset.value = opt.value;
      if (opt.dataset.group) {
        item.classList.add('grouped');
      }
      const selected = opt.value === current;
      item.setAttribute('aria-selected', String(selected));
      if (selected) item.classList.add('selected');
      item.innerHTML = `<span class="tp-select-check">${CHECK}</span>`;
      const text = document.createElement('span');
      text.className = 'tp-select-text';
      text.textContent = opt.textContent;
      item.appendChild(text);
      if (opt.dataset.note) {
        const note = document.createElement('span');
        note.className = 'tp-select-note';
        note.textContent = opt.dataset.note;
        item.appendChild(note);
      }
      item.disabled = opt.disabled;
      item.addEventListener('click', () => choose(select, opt.value));
      item.addEventListener('mousemove', () => {
        const visible = items.filter((i) => !i.hidden);
        const idx = visible.indexOf(item);
        if (idx >= 0 && idx !== open.active) setActive(idx);
      });
      list.appendChild(item);
      items.push(item);
    }

    document.body.appendChild(pop);
    open = { select, pop, button, items, active: 0 };
    button.setAttribute('aria-expanded', 'true');
    button.classList.add('open');
    place(pop, button);
    const start = Math.max(0, items.findIndex((i) => i.classList.contains('selected')));
    setActive(start);

    if (search) {
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        items.forEach((it) => { it.hidden = q && !it.textContent.toLowerCase().includes(q); });
        const visible = items.filter((i) => !i.hidden);
        const prefix = visible.findIndex((i) => i.querySelector('.tp-select-text').textContent.toLowerCase().startsWith(q));
        setActive(prefix >= 0 ? prefix : 0);
      });
      search.addEventListener('keydown', onKey);
      search.focus();
    } else {
      pop.tabIndex = -1;
      pop.addEventListener('keydown', onKey);
      pop.focus();
    }
    window.addEventListener('resize', onWindowChange);
    document.addEventListener('scroll', onWindowChange, true);
  }

  function onKey(e) {
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(open.active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(open.active - 1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(Infinity); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const visible = open.items.filter((i) => !i.hidden);
      if (visible[open.active]) choose(open.select, visible[open.active].dataset.value);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      close(true);
    }
  }

  function enhance(select) {
    if (select._tpButton || select.multiple) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tp-select';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    if (select.id) {
      document.querySelectorAll(`label[for="${select.id}"]`).forEach((l) => l.addEventListener('click', (e) => { e.preventDefault(); button.click(); }));
    }
    for (const cls of select.classList) button.classList.add(cls);
    button.innerHTML = `<span class="tp-select-label"></span><span class="tp-select-chevron">${CHEVRON}</span>`;
    button.addEventListener('click', () => (open && open.select === select ? close() : openFor(select)));
    button.addEventListener('keydown', (e) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openFor(select);
      }
    });
    select._tpButton = button;
    select.classList.add('tp-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.after(button);

    Object.defineProperty(select, 'value', {
      configurable: true,
      get() { return valueDesc.get.call(this); },
      set(v) { valueDesc.set.call(this, v); sync(this); },
    });
    new MutationObserver(() => sync(select)).observe(select, { childList: true, subtree: true, attributes: true });
    select.addEventListener('change', () => sync(select));
    sync(select);
  }

  document.addEventListener('mousedown', (e) => {
    if (open && !open.pop.contains(e.target) && !open.button.contains(e.target)) close();
  });
  window.addEventListener('blur', () => close());

  function enhanceAll(root = document) {
    root.querySelectorAll('select').forEach(enhance);
  }
  new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'SELECT') enhance(n);
        else enhanceAll(n);
      });
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => enhanceAll());
  enhanceAll();

  window.TPSelect = { enhance, sync, close };
})();
