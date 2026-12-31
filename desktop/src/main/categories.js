'use strict';

const RULES = [
  { category: 'email', apps: ['mail', 'outlook', 'olk', 'spark', 'superhuman', 'thunderbird', 'airmail', 'mimestream', 'hey'], titles: ['gmail', 'outlook', 'inbox', 'proton mail', 'yahoo mail'] },
  { category: 'chat', apps: ['slack', 'discord', 'teams', 'ms-teams', 'whatsapp', 'telegram', 'messages', 'signal', 'messenger', 'skype', 'zoom', 'element', 'beeper'], titles: ['slack', 'whatsapp', 'discord', 'messenger', 'telegram', 'linkedin messaging'] },
  { category: 'ai', apps: ['chatgpt', 'claude', 'perplexity', 'copilot'], titles: ['chatgpt', 'claude', 'perplexity', 'gemini', 'copilot'] },
  { category: 'code', apps: ['code', 'cursor', 'windsurf', 'xcode', 'idea', 'pycharm', 'webstorm', 'rider', 'goland', 'clion', 'android studio', 'studio64', 'sublime_text', 'sublime text', 'zed', 'terminal', 'iterm2', 'iterm', 'warp', 'windowsterminal', 'powershell', 'cmd', 'ghostty', 'alacritty', 'kitty', 'wezterm', 'nova', 'fleet', 'neovide'], titles: ['github', 'gitlab', 'visual studio code', 'stack overflow', 'replit', 'codesandbox'] },
  { category: 'docs', apps: ['winword', 'word', 'microsoft word', 'pages', 'notion', 'obsidian', 'notes', 'evernote', 'bear', 'craft', 'logseq', 'onenote', 'textedit', 'notepad', 'ulysses', 'scrivener'], titles: ['google docs', 'notion', 'confluence', 'coda', 'dropbox paper', 'quip'] },
];

function categorize({ appName = '', title = '' } = {}) {
  const app = String(appName).toLowerCase().replace(/\.exe$/, '').trim();
  const t = String(title).toLowerCase();
  // titles first, a browser's title says more than its process name
  for (const rule of RULES) {
    if (rule.titles.some((k) => t.includes(k))) return rule.category;
  }
  for (const rule of RULES) {
    if (rule.apps.some((k) => app === k || app.startsWith(`${k} `))) return rule.category;
  }
  return 'other';
}

// the user's own rules for one app; "Gmail" also matches a Gmail tab in any browser
function appRulesFor(rules, { appName = '', title = '' } = {}) {
  const app = String(appName).toLowerCase().replace(/\.exe$/, '');
  const t = String(title).toLowerCase();
  return (Array.isArray(rules) ? rules : [])
    .filter((r) => {
      const name = String(r?.app || '').toLowerCase().trim();
      return name.length >= 2 && r.rule && (app.includes(name) || t.includes(name));
    })
    .map((r) => `- ${String(r.rule).trim()}`)
    .join('\n');
}

const CATEGORY_LABELS = {
  email: 'Email',
  chat: 'Work and personal chat',
  docs: 'Documents and notes',
  code: 'Coding',
  ai: 'AI assistants',
  other: 'Everything else',
};

module.exports = { categorize, appRulesFor, CATEGORY_LABELS };
