# Building the TalkPeak phone app (iOS and Android)

The app in `mobile/` is built with Expo (React Native), so one codebase covers both platforms.

## How it works on a phone

Phones don't let an app type into other apps the way a desktop does. iOS also blocks the microphone inside keyboard extensions. So on mobile, TalkPeak is its own app:

1. Tap the mic, talk, tap ✓.
2. The cleaned text appears in a card and is copied automatically.
3. Paste it anywhere, or tap **Share**. **Change it** lets you speak an edit ("make it more polite").

## Run it on your phone (development)

You need Node.js 22+.

```bash
cd mobile
npm install
npx expo install --fix
```

- **Android:** install Android Studio, plug in a phone with USB debugging on (or start an emulator), then run `npx expo run:android`.
- **iPhone:** needs a Mac with Xcode. Run `npx expo run:ios --device`.

Expo Go (the store app) won't work here, because the app uses native modules (secure storage and audio). Use `expo run`, or build with EAS as described below.

## Android APK

The release workflow builds `TalkPeak-android.apk` automatically on every version tag. To build one yourself:

```bash
cd mobile
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

That APK is signed with a debug key, which is fine for side-loading. For the Play Store, build with EAS (`npm run build:android` creates an APK, and `eas build -p android --profile production` creates an app bundle) or add your own keystore.

## iPhone

Apple only lets you install apps through the App Store, TestFlight, or Xcode. You need an Apple Developer account ($99/year).

```bash
npm install -g eas-cli
cd mobile
eas login
eas build -p ios --profile production
eas submit -p ios          # uploads to App Store Connect → TestFlight
```

Invite testers in App Store Connect, then put the TestFlight link in your GitHub release notes. The website's iPhone button opens the latest release page.

## Shared engine

`mobile/src/engine/presets.js`, `prompts.js` and `text.js` are copies of the desktop files. After changing the desktop versions, run:

```bash
node scripts/sync-engine.mjs
```

`desktop/test/engine-sync.test.js` fails if you forget.
