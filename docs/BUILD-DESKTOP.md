# Building the TalkPeak desktop app for Mac, Windows and Linux

The app is built with Electron and packaged with electron-builder. You build the Mac version on a Mac, the Windows version on Windows and the Linux version on Linux.

## 1. Requirements

| | Mac | Windows |
|---|---|---|
| OS | macOS 12 or newer | Windows 10 or 11 |
| Node.js | 22 LTS or newer (<https://nodejs.org>) | 22 LTS or newer |
| Linux | Ubuntu 20.04+ or similar, X11 session | `libxtst6`; optional `xdotool` for app detection |
| Other | Xcode Command Line Tools: `xcode-select --install` | Nothing extra. `uiohook-napi` ships prebuilt binaries. |

## 2. Run it in development

```bash
cd desktop
npm install
npm start
```

### First run on Mac

1. macOS asks for **Microphone** access. Click Allow.
2. Click **Open settings** for **Accessibility**, then turn on TalkPeak. In development the entry is called "Electron", or your terminal app.
3. Return to TalkPeak. The hotkey starts working within 2 seconds.

### First run on Linux

Log in with an X11 session ("Ubuntu on Xorg" on the login screen). Wayland blocks global shortcuts and simulated typing. On GNOME, the tray icon needs the AppIndicator extension. Install `xdotool` so TalkPeak can see which app you're typing in.

### First run on Windows

Windows may ask for microphone access the first time you dictate. If it doesn't work, open **Settings → Privacy & security → Microphone** and turn on "Let desktop apps access your microphone".

## 3. Build installers

```bash
cd desktop
npm install

# On a Mac: creates dist/TalkPeak-mac-arm64.dmg and TalkPeak-mac-x64.dmg (Apple Silicon and Intel)
npm run dist:mac

# On Windows: creates dist/TalkPeak-Setup-x64.exe and -arm64.exe
npm run dist:win

# On Linux: creates dist/TalkPeak-linux-x64.AppImage and .deb
sudo apt-get install -y libxtst-dev libx11-dev libxkbfile-dev libxt-dev
npm run dist:linux
```

Unsigned builds work for testing. Users will see warnings:

- **Mac:** "TalkPeak can't be opened because Apple cannot check it". They can right-click the app, choose Open, then click Open again.
- **Windows:** SmartScreen says "Windows protected your PC". They can click More info, then Run anyway.

To ship to real customers, sign the app (step 4).

## 4. Code signing (needed for a real launch)

### Mac: Developer ID and notarization

1. Join the Apple Developer Program ($99 per year): <https://developer.apple.com/programs/>
2. In Xcode → Settings → Accounts → Manage Certificates, create a **Developer ID Application** certificate.
3. Create an app-specific password at <https://appleid.apple.com> → Sign-In and Security.
4. Build with these environment variables set:

```bash
export APPLE_ID="you@example.com"
export APPLE_APP_SPECIFIC_PASSWORD="abcd-efgh-ijkl-mnop"
export APPLE_TEAM_ID="ABCDE12345"
npm run dist:mac
```

electron-builder finds the certificate in your Keychain, signs the app with the hardened runtime and the entitlements in `build/entitlements.mac.plist` (JIT, microphone, native module loading), and sends it to Apple for notarization. Notarization usually takes 2 to 10 minutes.

### Windows: signing and SmartScreen

An unsigned installer shows "Windows protected your PC" with "Unknown publisher", and Windows 11's Smart App Control can block it completely. The publisher name in that dialog comes only from a code-signing certificate, so setting `author` in `package.json` doesn't change it.

| Option | Cost | What users see |
|---|---|---|
| Microsoft Store (MSIX package) | Free developer account | No SmartScreen warning. Microsoft signs the package. |
| OV code-signing certificate | About $150–300 a year | Your verified name as the publisher. New downloads still warn until they build reputation, which can take weeks. |
| Azure Artifact Signing | About $9.99 a month | Same as OV. Individual developers must be in the USA or Canada. |

EV certificates no longer skip the SmartScreen warning (this changed in 2024), so they aren't worth the extra cost for that. Since June 2023 a certificate's private key must stay on a hardware token or a cloud HSM, so certificate authorities no longer hand out `.pfx` files. See Microsoft's [code signing options](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options).

## 5. Publish a release

1. Bump `"version"` in `desktop/package.json` and build the installer (step 3).
2. On GitHub, open **Releases → Draft a new release** and create a tag with the same version, for example `v1.0.1`.
3. Upload from `desktop/dist`: the installers, their `.blockmap` files and `latest.yml` (`latest-mac.yml` and `latest-linux.yml` on those platforms). Don't upload the `*-unpacked` folders or `builder-debug.yml`.
4. Publish it as a full release, not a pre-release, so installed apps can update to it.

The website's download buttons link to fixed file names such as `TalkPeak-Setup-x64.exe`, so keep those names.

## 6. Icons

The icons are generated from code so they match the logo:

```bash
node scripts/make-icons.mjs
```

This writes `desktop/build/icon.png` (1024 px, which electron-builder converts to `.icns` and `.ico`) and the tray icons in `desktop/assets/`. To use a designer's icon instead, replace `desktop/build/icon.png` with a 1024×1024 PNG.

## Troubleshooting

| Problem | Fix |
|---|---|
| Hotkey does nothing on Mac | System Settings → Privacy & Security → Accessibility: turn TalkPeak off and on again. After every unsigned rebuild macOS treats the app as new, so remove the old entry and add it again. |
| "No speech detected" | Check the microphone in TalkPeak Settings and in the OS sound settings. |
| Text is copied but not typed | Accessibility permission is missing (Mac), or the target app runs as Administrator (Windows). |
| `npm install` fails on `uiohook-napi` | Use Node 22 or newer. On Mac, run `xcode-select --install`. |
| Right Alt types odd characters on Windows | On some keyboard layouts Right Alt is AltGr. Choose Right Ctrl in Settings. |
| `npm run dist:win` fails with "Cannot create symbolic link" | Turn on Developer Mode (Settings → System → For developers) or run the build once from an Administrator terminal. |
