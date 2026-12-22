'use strict';

// copied into mobile/src/engine by scripts/sync-engine.mjs
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;

function countWords(text) {
  const s = String(text || '');
  const cjk = (s.match(CJK) || []).length;
  return cjk + s.replace(CJK, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function applySnippets(text, snippets) {
  let out = String(text || '');
  const sorted = [...snippets].sort((a, b) => b.trigger.length - a.trigger.length);
  for (const s of sorted) {
    const words = s.trigger.trim().split(/\s+/).filter(Boolean).map(escapeRe);
    if (!words.length) continue;
    const re = new RegExp(
      `(^|[^\\p{L}\\p{N}])${words.join('[\\s,]+')}(?:[.!?](?=\\s|$))?(?=$|[^\\p{L}\\p{N}])`,
      'giu',
    );
    out = out.replace(re, (_m, pre) => pre + s.expansion);
  }
  return out;
}

function weekStart(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getTime();
}

module.exports = { countWords, applySnippets, weekStart };
