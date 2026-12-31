<p align="center">
  <img src="website/assets/icon-512.png" alt="TalkPeak logo" width="96" height="96">
</p>

<h1 align="center">TalkPeak</h1>

<p align="center">
  <b>Say it the way you think. TalkPeak writes it down.</b><br>
  Hold a key, talk, let go. Clean, punctuated text is typed into any app, in the right tone.
</p>

<p align="center">
  <a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/Pappu100code/talkpeak?style=flat-square&color=c96442&label=release" alt="Latest release"></a>
  <a href="../../releases"><img src="https://img.shields.io/github/downloads/Pappu100code/talkpeak/total?style=flat-square&color=2f7d4f&label=downloads" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platforms-Windows%20·%20macOS%20·%20Linux%20·%20Android%20·%20iOS-3d3d3a?style=flat-square" alt="Platforms">
  <img src="https://img.shields.io/badge/account-not%20needed-73726c?style=flat-square" alt="No account needed">
</p>

<p align="center">
  <a href="../../releases/latest/download/TalkPeak-Setup-x64.exe"><img src="https://img.shields.io/badge/Download%20for%20Windows-c96442?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows"></a>
  &nbsp;
  <a href="../../releases/latest"><img src="https://img.shields.io/badge/All%20downloads-1f1e1d?style=for-the-badge&logo=github&logoColor=white" alt="All downloads"></a>
</p>

<br>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="website/assets/screens/home-dark.jpg">
    <img src="website/assets/screens/home-light.jpg" alt="The TalkPeak home screen with shortcuts, word counts and dictation history" width="880">
  </picture>
</p>

<br>

No account and no TalkPeak server. You paste your own API key ([Groq's is free](https://console.groq.com/keys)), and your voice goes straight from your device to the provider you picked.

## How it works

| 1. Hold your key | 2. Talk normally | 3. Let go |
|---|---|---|
| Any key or combination (<kbd>Right Ctrl</kbd>, <kbd>F13</kbd>, <kbd>Ctrl</kbd>+<kbd>Space</kbd>) or a mouse side button. | Pause, ramble, change your mind. "Um", "uh" and false starts disappear, and your corrections are applied. | Polished text lands at your cursor in about a second: formal in email, relaxed in chat. |

## Features

| | |
|---|---|
| **Cleans up as you go** | Removes filler words and stutters, applies self-corrections, adds punctuation and paragraphs. |
| **The right tone per app** | Formal in email, casual in Slack, very casual in texts. Set it once for each kind of app. |
| **Speak one, type another** | Talk in Hindi and get English, or any of 26 languages. Mixed-language speech works too. |
| **Any key, any mouse button** | Push to talk, hands-free (or double tap), Press Enter, paste last and copy last. Record any key, combination or mouse button. |
| **Flow Bar** | A small bar with a live waveform that never steals focus. Pick from 12 styles (bars, orb, wave, dots, spectrum, ripple, meter, pulse, bloom, mic, blocks, orbit), 8 positions and 3 sizes. On the left or right edge it stands upright. |
| **Text card** | If there's no text box to type into, your words go to the clipboard and show up with a Copy button. |
| **Insights** | Words per day, speaking speed, streak, time saved and the apps you dictate into most. |
| **Your dictionary and snippets** | Names and jargon spelled your way. Say "my calendar link" and the full URL is typed. |
| **Fix and rewrite** | Select a misheard word in History to fix it for good. Rewrite any dictation shorter, more formal, friendlier, with fixed grammar, or in another language. |
| **Rules for each app** | "No full stop at the end" in WhatsApp, "Start with Hi" in Gmail. In code editors, "camel case user name" becomes `userName` and "app dot js" becomes `app.js`. |
| **Transcribe** | Drop in an audio or video file, or record from your microphone, and get the text, a summary and action items. |
| **Sounds and quiet voice** | Pick Soft, Chime, Pop or Click for start and stop, and boost the mic when you have to speak softly. |
| **Back up and restore** | Move your settings, shortcuts, Dictionary and Snippets to another computer with one file. |
| **Updates itself** | New versions download in the background. One click installs them. |
| **Private by design** | Your key is encrypted by the OS. History, dictionary and settings never leave your device. |

## A look inside

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="website/assets/screens/setup-dark.jpg">
        <img src="website/assets/screens/setup-light.jpg" alt="Setup screen">
      </picture>
      <p><b>Set up in a minute.</b> Your name, where the AI runs, and a key. The key is checked before it's saved.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="website/assets/screens/shortcuts-dark.jpg">
        <img src="website/assets/screens/shortcuts-light.jpg" alt="Shortcut settings">
      </picture>
      <p><b>Press it to set it.</b> Click Change and press what you want: one key, a combination or a mouse button.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="website/assets/screens/appearance-dark.jpg">
        <img src="website/assets/screens/appearance-light.jpg" alt="Appearance settings">
      </picture>
      <p><b>Make it yours.</b> Light, dark or system theme, 11 accent colours or one of your own, 12 Flow Bar styles, and the bar wherever you want it.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="website/assets/screens/style-dark.jpg">
        <img src="website/assets/screens/style-light.jpg" alt="Style settings">
      </picture>
      <p><b>Tone that fits the app.</b> TalkPeak knows when you're in email, chat, docs, code or an AI assistant.</p>
    </td>
  </tr>
</table>

<sub>Screenshots follow your GitHub theme: switch GitHub to dark mode to see the dark versions.</sub>

## TalkPeak models

Pick by speed, not by vendor. Each TalkPeak model maps to a speech model and a writing model on the provider you connected. Most people leave it on **Use default models**.

| Model | Best for | Groq (free key) | OpenAI |
|---|---|---|---|
| **Fast** | Quick replies and chat | whisper-large-v3-turbo + gpt-oss-20b | gpt-4o-mini-transcribe + gpt-4o-mini |
| **v1** (default) | Everyday writing | whisper-large-v3-turbo + gpt-oss-120b | gpt-4o-mini-transcribe + gpt-4.1-mini |
| **v2** | Names, accents, noisy rooms | whisper-large-v3 + gpt-oss-120b | gpt-4o-transcribe + gpt-4.1-mini |
| **Slow** | Long, careful writing | whisper-large-v3 + gpt-oss-120b, more reasoning | gpt-4o-transcribe + gpt-4.1 |

**Custom models…** takes any two model names your key can use, and **Your own server** works with any OpenAI-compatible endpoint. The mapping lives in [`desktop/src/main/engine/presets.js`](desktop/src/main/engine/presets.js).

## Download

| Platform | Get it |
|---|---|
| **Windows 10 and 11** | [`TalkPeak-Setup-x64.exe`](../../releases/latest/download/TalkPeak-Setup-x64.exe) |
| **macOS** (Apple Silicon and Intel) | [`TalkPeak-mac-arm64.dmg`](../../releases/latest/download/TalkPeak-mac-arm64.dmg) (Apple Silicon) or [`TalkPeak-mac-x64.dmg`](../../releases/latest/download/TalkPeak-mac-x64.dmg) (Intel). The first time, right-click TalkPeak in Applications and choose **Open**. |
| **Linux** (X11) | [`TalkPeak-linux-x86_64.AppImage`](../../releases/latest/download/TalkPeak-linux-x86_64.AppImage) or [`TalkPeak-linux-amd64.deb`](../../releases/latest/download/TalkPeak-linux-amd64.deb) |
| **Android 8+** | [`TalkPeak-android.apk`](../../releases/latest/download/TalkPeak-android.apk) |
| **iPhone** (iOS 15+) | TestFlight, see [docs/MOBILE.md](docs/MOBILE.md) |

Windows shows "Windows protected your PC" because the installer isn't code-signed yet. Click **More info → Run anyway**.

### First run

1. Type your name. It's filled in from your computer's user name.
2. Pick where the AI runs: **Groq** (free key), **OpenAI** (paid) or **your own server**.
3. Pick a model, or leave it on **Use default models**.
4. Paste your API key. TalkPeak checks it, then asks for the microphone (and Accessibility on Mac).

## On your phone

The iPhone and Android app uses the same engine, models and settings. Tap to talk, tap to finish, and your text is already on the clipboard, ready to paste into WhatsApp, Mail or anything else. The API key is kept in the iOS Keychain or Android Keystore.

## Build from source

Desktop (Node.js 22 or newer):

```bash
cd desktop
npm install
npm start        # run it
npm test         # run the tests
npm run dist:win # build the Windows installer (dist:mac, dist:linux on those systems)
```

Mobile (Node.js 22 or newer, plus Android Studio or Xcode):

```bash
cd mobile
npm install
npx expo install --fix
npx expo run:android   # or: npx expo run:ios
```

| Folder | What's inside |
|---|---|
| [`desktop/`](desktop) | Electron app for Windows, macOS and Linux |
| [`mobile/`](mobile) | Expo / React Native app for iOS and Android |
| [`website/`](website) | The product site, with light and dark themes |
| [`scripts/`](scripts) | Icon generator and the engine sync script |
| [`docs/`](docs) | [Architecture](docs/ARCHITECTURE.md), [desktop build](docs/BUILD-DESKTOP.md), [mobile build](docs/MOBILE.md) |

The dictation engine (`presets.js`, `prompts.js`, `text.js`) lives in `desktop/src/main/engine/` and is copied into `mobile/src/engine/` by `node scripts/sync-engine.mjs`. A test fails if the copies drift apart.

### Releasing

1. Bump `version` in `desktop/package.json`, `mobile/package.json` and `mobile/app.json`, and write what's new in `desktop/build/release-notes.md`.
2. Commit, then push a tag with the same version, for example `git tag v1.1.2` and `git push origin v1.1.2`.
3. GitHub Actions builds every installer, puts them in a new release and adds the notes as its description. The Microsoft Store packages are saved on the run's page as **store-packages**. Upload them in Partner Center, or set up the `store` job in [`.github/workflows/release.yml`](.github/workflows/release.yml) to submit them for you.

Installed copies find the new release, download it in the background and offer to install it. `npm run dist:store` builds the Store packages on your own PC, and `npm start -- --fake-update` plays the update screens without a real release.

## Good to know

- **iPhone:** iOS doesn't let keyboards use the microphone, so you dictate in TalkPeak and paste.
- **Linux:** global shortcuts and typing into other apps need an X11 session. On Wayland, use the Flow Bar button.
- **macOS:** auto-update needs a signed build (an Apple rule).
- **Windows:** TalkPeak can't type into apps running as Administrator unless it runs as Administrator too.
- **Offline:** not yet. Speech goes to the provider you picked.

<br>

<p align="center">
  <img src="website/assets/logo.svg" alt="" width="28" height="28"><br>
  <sub>TalkPeak · Write at the speed you think.</sub>
</p>
