'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.join(__dirname, '..', '..');

test('mobile engine files match the desktop ones (run scripts/sync-engine.mjs)', () => {
  for (const f of ['presets.js', 'prompts.js', 'text.js']) {
    const a = fs.readFileSync(path.join(root, 'desktop/src/main/engine', f), 'utf8');
    const b = fs.readFileSync(path.join(root, 'mobile/src/engine', f), 'utf8');
    assert.equal(b, a, `${f} is out of sync`);
  }
});
