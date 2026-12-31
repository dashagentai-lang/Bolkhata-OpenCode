# Bol Khata OC — Android wrapper

The Android app is a thin, offline-friendly WebView shell around the same web app. It contains **no duplicated web code**: `android/build.sh` copies `index.html`, `manifest.webmanifest`, `sw.js`, `app/`, `lib/`, `styles/` and `icons/` into `assets/www` when building.

## What works offline

- Everything that is local: customers, udhaar/jamaa entries, reports, bank statement CSV/HTML, printable statement fallback, backup export/import, local login + app lock, voice gate, paper-ledger review, and the service worker shell.
- A tiny loopback-only static server (`127.0.0.1`, random port) serves the assets. Because the origin is `http://127.0.0.1:<port>`, ES modules, IndexedDB, service workers and `getUserMedia` work on a secure local origin even in airplane mode.
- **Downloads:** CSV, HTML and JSON exports go through the `AndroidBridge.saveText` JavaScript interface. Files are written to public **Downloads** on Android 10+ (MediaStore) or the app's external Downloads folder on Android 7–9, with a native toast confirmation.

## Voice and WebView caveats

- Browser `SpeechRecognition` (the free on-device voice option) is **not available inside Android WebView**. Use the **Type** button for free, offline entry; typed entries work fully and never need the network.
- Cloud voice works when you configure an OpenCode Go, Groq, Gemini or OpenAI key in **Settings → Voice & AI**. Recording uses `getUserMedia` + `MediaRecorder`, so the app asks for the `RECORD_AUDIO` permission the first time the microphone is used. Denying it simply shows an error and the typing fallback.
- For **OpenCode Go** with the local proxy, reverse the laptop's proxy port to the emulator/device:
  ```bash
  adb reverse tcp:8787 tcp:8787
  ```
  Keep `npm run opencode-proxy` running on the laptop and keep the default proxy URL `http://127.0.0.1:8787/v1` (or enter an https/other reachable URL in the **Proxy URL** field). On a fresh profile with no saved settings, the app probes `http://127.0.0.1:8787/health` and auto-enables OpenCode (`stt` + `intent`, key `proxy`) if the proxy answers `{ok:true}`; otherwise it stays in free mode.
- Spoken replies use browser `speechSynthesis` (OpenCode has no TTS model). WebView's TTS availability depends on the device's Android speech engine.
- Photo/library picking opens Android's `ACTION_GET_CONTENT` image chooser.
- External `http(s)` links open in the system browser; `127.0.0.1`/`localhost` stays in-app. Hardware Back navigates WebView history first, then exits.

## Build (no Gradle / Android Studio)

Requirements: JDK (`javac`, `keytool`), Android SDK with `build-tools;36.0.0` and `platforms;android-36`, `zip`/`unzip`. Set `ANDROID_HOME` if the SDK is not at `~/Android/Sdk`.

```bash
npm run android          # runs bash android/build.sh
```

Output: `dist/Bolkhata-OpenCode.apk` (signed with the standard debug keystore at `~/.android/debug.keystore`, generated automatically if missing). The script prints the APK path and size.

Manual verification commands:

```bash
"$ANDROID_HOME/build-tools/36.0.0/aapt2" dump badging dist/Bolkhata-OpenCode.apk
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify dist/Bolkhata-OpenCode.apk
unzip -l dist/Bolkhata-OpenCode.apk | grep 'assets/www'
```

## Install

```bash
adb install -r dist/Bolkhata-OpenCode.apk
# Emulator/device + laptop proxy:
adb reverse tcp:8787 tcp:8787
```

## Permissions and manifest

- `android.permission.INTERNET` — local loopback server and optional cloud providers.
- `android.permission.RECORD_AUDIO` — microphone for cloud STT (runtime prompt, only on demand).
- Package `com.bolkhata.oc`, label **Bol Khata OC**, minSdk 24, targetSdk 36, cleartext allowed for loopback, single exported `MainActivity`, edge-to-edge handling for Android 15+.

## Layout

```
android/AndroidManifest.xml                 manifest (package com.bolkhata.oc)
android/src/com/bolkhata/oc/MainActivity.java  activity, loopback server, WebViews, bridge
android/res/drawable/ic_launcher.xml        vector launcher icon
android/build.sh                            aapt2/javac/d8/zipalign/apksigner build
android/README.md                           this file
```
