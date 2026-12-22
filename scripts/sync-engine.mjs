// node scripts/sync-engine.mjs after editing any shared engine file
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SHARED = ['presets.js', 'prompts.js', 'text.js'];
const from = path.join(root, 'desktop/src/main/engine');
const to = path.join(root, 'mobile/src/engine');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(to, { recursive: true });
  for (const f of SHARED) {
    fs.copyFileSync(path.join(from, f), path.join(to, f));
    console.log(`copied ${f}`);
  }
}
