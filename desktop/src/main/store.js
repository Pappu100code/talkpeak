'use strict';

const fs = require('node:fs');
const path = require('node:path');

class JsonStore {
  constructor(file, defaults) {
    this.file = file;
    this.defaults = defaults;
    this.data = this.load();
  }

  load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return mergeDefaults(structuredClone(this.defaults), parsed);
    } catch {
      return structuredClone(this.defaults);
    }
  }

  get() {
    return this.data;
  }

  set(patch) {
    this.data = mergeDefaults(this.data, patch);
    this.save();
    return this.data;
  }

  replace(data) {
    this.data = data;
    this.save();
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function mergeDefaults(base, patch) {
  if (!isPlainObject(patch)) return base;
  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(base[key])) base[key] = mergeDefaults(base[key], value);
    else base[key] = value;
  }
  return base;
}

const MAX_HISTORY = 500;

class History {
  constructor(file) {
    this.store = new JsonStore(file, { items: [] });
  }

  list() {
    return this.store.get().items;
  }

  add(entry) {
    const item = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, createdAt: new Date().toISOString(), ...entry };
    const items = [item, ...this.list()].slice(0, MAX_HISTORY);
    this.store.replace({ items });
    return item;
  }

  update(id, patch) {
    let updated = null;
    const items = this.list().map((i) => {
      if (i.id !== id) return i;
      updated = { ...i, ...patch };
      return updated;
    });
    if (updated) this.store.replace({ items });
    return updated;
  }

  remove(id) {
    this.store.replace({ items: this.list().filter((i) => i.id !== id) });
  }

  clear() {
    this.store.replace({ items: [] });
  }
}

module.exports = { JsonStore, History, mergeDefaults };
