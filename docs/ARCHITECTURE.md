# How TalkPeak works

TalkPeak has no backend. Every install talks directly to the AI provider the user picked, using the user's own API key.

## Desktop (Electron)

```
Main process
  hotkeys.js       global key + mouse hook (uiohook-napi); bindings.js labels/validates shortcuts
  dictation.js     idle → recording → processing → idle
  activeApp.js     frontmost app: lsappinfo (macOS), PowerShell (Windows), xdotool (Linux/X11)
  typer.js         paste via clipboard + Ctrl/⌘+V, then restore the clipboard
  engine/          presets.js (providers + models), prompts.js, text.js (shared with mobile),
                   provider.js (HTTP calls), localBackend.js (dictionary, snippets, stats)
Flow Bar window    microphone, waveform, results card with Copy
Main window        setup, home, insights, dictionary, snippets, style, settings (themed title bar + dropdowns)
```

### One dictation

1. The hold key goes down. `HoldDetector` waits for the combo to be held on its own; another key within 0.5 s means it was a shortcut, so it cancels.
2. The Flow Bar opens the mic (echo cancellation and noise suppression on) and records WebM/Opus. The frontmost app is looked up in parallel.
3. On release, recordings under 0.35 s or quieter than the silence level are dropped.
4. `engine/localBackend.js` sends the audio to `/audio/transcriptions`, with the dictionary as a spelling hint. It then calls `/chat/completions` with the cleanup prompt: remove fillers, apply self-corrections, punctuate, use the app's style, translate if asked, follow custom instructions, and never answer the dictated text. Output that looks like an answer falls back to the raw transcript.
5. Snippets are expanded. The app waits for modifier keys to be released, pastes, and restores the clipboard.
6. The Flow Bar shows the results card. History is saved locally.

### Where data lives

`~/Library/Application Support/TalkPeak` (macOS), `%APPDATA%\TalkPeak` (Windows), `~/.config/TalkPeak` (Linux):

| File | Contents |
|---|---|
| `apikey.json` | API key, encrypted with the OS keychain (Electron `safeStorage`) |
| `settings.json` | name, provider, models, shortcuts, appearance, options |
| `library.json` | dictionary and snippets |
| `history.json` | dictations (up to 500) |
| `stats.json` | word counts |

### Security

- Windows use `contextIsolation` and `sandbox`, with no Node in pages. A preload whitelists the IPC channels, and the main process re-validates every setting.
- A strict CSP is set on every page. Navigation is blocked, and the microphone is only granted to the app's own pages.
- The Flow Bar window can't take focus, so typing never goes to the wrong app.

## Mobile (Expo)

`mobile/src/engine/dictate.js` runs the same two steps with React Native's `fetch` and `FormData`, streaming the recorded `.m4a` file from disk. The key is stored with `expo-secure-store` (Keychain/Keystore). Settings, history and the dictionary are stored with AsyncStorage.

## Website

Static files in `website/`, published by GitHub Pages. Download buttons point at `releases/latest/download/<fixed file name>`, so they never need updating. The page asks the GitHub API for the latest version number.
