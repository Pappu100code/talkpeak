# TalkPeak

Voice dictation for Mac, Windows, Linux, iPhone and Android. Hold a key, talk, let go, and clean, punctuated text appears wherever your cursor is.

There are no accounts and no servers. Each person pastes their own API key (Groq's is free), and recordings go straight from their device to that provider.

## Download

Get the latest build from the [Releases](../../releases/latest) page, or from the website once it's live.

| Platform | File |
|---|---|
| macOS (Apple Silicon / Intel) | `TalkPeak-mac-arm64.dmg` / `TalkPeak-mac-x64.dmg` |
| Windows 10 and 11 | `TalkPeak-Setup-x64.exe` |
| Linux (X11) | `TalkPeak-linux-x64.AppImage` or `.deb` |
| Android 8+ | `TalkPeak-android.apk` |
| iPhone (iOS 15+) | TestFlight, see [docs/MOBILE.md](docs/MOBILE.md) |

## First run

1. Type your name (it's prefilled from your computer's user name).
2. Pick where the AI runs: **Groq** (free key), **OpenAI** (paid), or **your own server**.
3. Pick a model, or leave it on **Use default models**:

   | TalkPeak model | Groq | OpenAI |
   |---|---|---|
   | Fast | whisper-large-v3-turbo + gpt-oss-20b | gpt-4o-mini-transcribe + gpt-4o-mini |
   | v1 (default) | whisper-large-v3-turbo + gpt-oss-120b | gpt-4o-mini-transcribe + gpt-4.1-mini |
   | v2 | whisper-large-v3 + gpt-oss-120b | gpt-4o-transcribe + gpt-4.1-mini |
   | Slow | whisper-large-v3 + gpt-oss-120b, more reasoning | gpt-4o-transcribe + gpt-4.1 |

   **Custom models…** lets you type any two model names. The mapping lives in one file, `desktop/src/main/engine/presets.js`, so you can point a TalkPeak model at different provider models later without touching the app.
4. Paste the API key. TalkPeak checks it, then asks for the microphone (and Accessibility on Mac).

A free Groq key: <https://console.groq.com/keys>.

## What's in this repo

| Folder | What it is |
|---|---|
| `desktop/` | Electron app for macOS, Windows and Linux |
| `mobile/` | Expo / React Native app for iOS and Android |
| `website/` | Product site (light/dark theme, app tour, features, models, mobile, downloads), published to GitHub Pages |
| `scripts/` | Icon generator and the engine sync script |
| `docs/` | Architecture, desktop build guide, mobile build guide |

The dictation engine (`presets.js`, `prompts.js`, `text.js`) is shared. It lives in `desktop/src/main/engine/` and is copied into `mobile/src/engine/` by `node scripts/sync-engine.mjs`. A test fails if the copies drift apart.

## Run from source

Desktop (Node.js 22+):

```bash
cd desktop
npm install
npm start
```

Mobile (Node.js 22+, plus Android Studio or Xcode for a device build):

```bash
cd mobile
npm install
npx expo install --fix   # aligns package versions with your Expo SDK
npx expo run:android     # or: npx expo run:ios
```

Tests:

```bash
cd desktop && npm test
```

## Releasing

Bump `version` in `desktop/package.json` and `mobile/app.json`, then:

```bash
git tag v1.0.0
git push origin v1.0.0
```

`.github/workflows/release.yml` builds the Mac, Windows, Linux and Android installers and attaches them to the release. Installed desktop apps update themselves from new releases.

The screenshots in `website/assets/screens/` are real captures of the desktop app in light and dark mode. Re-take them after UI changes so the site stays accurate.

Before the first release, set `REPO` in `website/assets/site.js` and `repository` in `desktop/package.json` to your GitHub repo.

The website publishes from `website/` through `.github/workflows/pages.yml`. Turn it on once under **Settings → Pages → Source: GitHub Actions**.

## Desktop features

- Shortcuts recorded from real input: one key, a combination, or a mouse button, for hold-to-talk, hands-free and command mode. `Esc` cancels.
- Flow Bar: a floating pill with a live waveform, in any of 8 screen positions and 3 sizes, on the screen of your choice.
- Text card: after a hands-free dictation, the Flow Bar shows the full text with Copy and Close buttons. Hold-to-talk and command mode only show a small confirmation. You can change this in Settings → Appearance.
- Usage in the sidebar: dictations and words today, plus the API requests left on your key (from the provider's rate-limit headers) and when they refill.
- Title bar status light: green "Ready" (breathing) and red "Listening" (pulsing).
- Writing style per app type, translation while you speak (26 languages), custom instructions.
- Dictionary, snippets, searchable history. Everything is stored on the computer, and the API key is encrypted by the OS keychain.
- Light, dark and system themes, five accent colours, themed dropdowns and scrollbars.

## Mobile features

- Tap to talk, tap to finish. A live waveform and an animated status light show what's happening.
- The text card has Copy and Share, plus **Change it**: speak an instruction like "make it shorter".
- Auto-copy, so you can paste straight into WhatsApp, Mail or anything else.
- The same setup flow, models, styles, languages, dictionary and snippets as desktop. The API key is kept in the iOS Keychain or Android Keystore.

## Limits

- **iPhone:** iOS doesn't allow keyboard extensions to use the microphone, so TalkPeak can't type directly into other apps. You dictate in TalkPeak, then paste.
- **Android:** the same flow for now. A TalkPeak keyboard (IME) is possible later.
- **Linux:** global shortcuts and typing into other apps need an X11 session. Wayland blocks both, so use the Flow Bar button there. App detection uses `xdotool` if it's installed.
- **macOS:** auto-update only works for signed builds (an Apple rule).
- **Windows:** TalkPeak can't type into apps running as Administrator unless it also runs as Administrator.
- No offline mode yet. Speech goes to the provider you picked.
