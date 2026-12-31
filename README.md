# Bol Khata — बोल खाता

**Bol Khata OC** is a voice-first Hinglish **udhaar khata** (credit ledger) for Indian kirana shopkeepers. Speak or type naturally — “रामेश को 500 उधार चीनी” or “Ramesh se 200 jama” — and get a clean customer ledger, daily/monthly reports, bank-ready statements, receipt scanning, app lock and optional BYOK cloud voice. Built with vanilla ES modules, HTML, CSS and a tiny Node dev/proxy script: no frameworks, no build step for the web app, no runtime dependencies. An optional plain-Android WebView wrapper packages the same web app as an offline APK without Gradle or Android Studio.

## Features

- **Voice-first core:** raise/tap the mic or type; bilingual Hindi-first / English-second UI; rule-based Hinglish intent engine for udhaar/jamaa/customer/report/dues/undo/help; spoken replies via browser `speechSynthesis`; typed fallback whenever the mic fails.
- **Smart entry flows:** customer lookup/create, aliases, phone/WhatsApp reminder, edit customer, running balance history, undo, manual/semi/auto save modes, high-value confirmation, and a voice password gate for voice-originated entries.
- **Reports:** today / 7 days / month / all periods, net credit, credit/payment totals, sortable entries, share/copy report, dues list and speak-report.
- **Bank cashflow report:** opening/closing outstanding, credit given, payments received, net movement, entries and dues; download CSV or open a printable A4 HTML statement (fallback download if popups are blocked).
- **Photo → paper ledger scan:** take/choose a ledger photo, downscale it, send to a configured vision provider (Gemini, OpenAI or OpenCode), review extracted entries, then import selected rows. Images are not stored in the ledger.
- **Local login & app lock:** optional username + password with PBKDF2-SHA-256 stored locally, lock screen on reload, lock-now, change/remove password, and voice-entry password guard.
- **Typing fallback:** if mic permission/network/provider fails, whatever was heard is kept and the typing sheet opens prefilled; open clarify/confirm flows are preserved.
- **Offline PWA:** service worker app shell, web manifest, light/dark themes, responsive 480px mobile layout, RTL support.
- **Android APK wrapper:** same web assets served from a loopback-only local server inside a WebView; offline usage, native Downloads bridge for CSV/HTML/JSON, runtime mic permission, image picker, edge-to-edge insets.
- **OpenCode-first auto setup:** on a fresh profile, the app checks `http://127.0.0.1:8787/health` (about 1.2s timeout). If `{ok:true}`, it saves OpenCode Go for speech + AI with key `proxy` and reloads once; otherwise it stays in free mode.

## Quickstart

Requires Node.js 20+ (for the dev server, proxy and tests).

```bash
npm start            # dev server: http://127.0.0.1:3000
npm test             # unit tests (node:test)
npm run check        # required files, JSON, secret scan, line count
npm run opencode-proxy  # local OpenCode Go proxy on 127.0.0.1:8787
npm run android      # build dist/Bolkhata-OpenCode.apk (needs Android SDK)
```

Change the dev port with `PORT=4173 npm start`.

## OpenCode Go setup (recommended for voice/AI)

OpenCode's inference endpoint does not send CORS headers, so the app talks to a small local proxy that injects your real key server-side. No key is ever hardcoded in the app source.

1. Create an OpenCode key at <https://opencode.ai/console>.
2. Store it locally (never commit it):

   ```bash
   mkdir -p ~/.config/bolkhata-og
   printf 'OPENCODE_API_KEY=%s\n' 'YOUR_REAL_KEY' > ~/.config/bolkhata-og/keys.env
   chmod 600 ~/.config/bolkhata-og/keys.env
   ```

   Or pass it for one run only: `OPENCODE_API_KEY=YOUR_REAL_KEY npm run opencode-proxy`. The proxy reads `OPENCODE_API_KEY` from the environment first, then `~/.config/bolkhata-og/keys.env`.

3. Start the proxy:

   ```bash
   npm run opencode-proxy
   # OpenCode proxy listening on http://127.0.0.1:8787/v1
   ```

4. Open the app → **Settings → Voice & AI → OpenCode Go**:
   - In the **key** field enter `proxy` (the proxy injects the real key from `keys.env`) or your real key if you prefer direct local storage. Save & test (`GET /models`).
   - **Proxy URL** defaults to `http://127.0.0.1:8787/v1` (override with `OPENCODE_PROXY_PORT` and enter the matching URL).
   - Models: speech **`gemini-4-argon`**, intent **`deepseek-v4.1-flash`**, photo vision **`deepseek-v4.1-flash`**.
   - Or choose **Smart** mode to use OpenCode Go for both speech and AI.

**Auto setup:** leave the proxy running and open the app on a fresh profile (no `bol-khata-oc:settings` in localStorage). The app probes `GET http://127.0.0.1:8787/health`; on `{ok:true}` it writes `{...defaults, stt:"opencode", intent:"opencode", keys:{opencode:"proxy"}}` and reloads once. If the proxy is off, free mode stays untouched.

**TTS:** OpenCode has no TTS model; spoken replies always use the browser `speechSynthesis` voice.

Other BYOK providers are supported too: Groq (`whisper-large-v3` / `openai/gpt-oss-120b`), Google Gemini (`gemini-3.5-flash-lite`), and OpenAI (`gpt-4o-mini-transcribe` / `gpt-4o-mini`). Keys are stored only in this browser/WebView profile and sent only to the selected provider (or the local proxy).

## Privacy

- Everything in free mode runs on-device; the ledger lives in IndexedDB/localStorage and no customer data leaves the device.
- API keys are stored only in local browser storage under `bol-khata-oc:settings` (or `~/.config/bolkhata-og/keys.env` for the proxy). The repo contains no real keys; `npm run check` scans for leaked key patterns.
- The dev/proxy servers bind to `127.0.0.1` only. There is no backend account or cloud sync.
- Photo scan sends only the selected/downscaled image to the chosen vision provider; it is not saved in the ledger.

## Architecture & module map

```
index.html                 app shell + screens + sheets + dock
styles/tokens.css          design tokens, light/dark palettes
styles/app.css             components, layouts, motion
app/main.js                boot, rendering, routing, flows, settings, lock, scan, bank UI
app/state.js               ledger state, persistence, commands, import/export
app/decide.js              save/confirm automation decisions
app/voice.js               voice controller (browser speech vs recorder + cloud STT)
app/ui-data.js             view-model helpers (filters, sort, running balances)
app/appearance.js          theme resolution + system watcher
app/icons.js               inline SVG icon map
app/downloads.js           AndroidBridge saveText + browser Blob fallback
lib/i18n.js                Hindi/English strings
lib/settings.js            settings schema, validation, key masking
lib/autosetup.js           fresh-profile OpenCode proxy health probe/auto setup
lib/intent/normalize.js    Hinglish text/number/date normalization
lib/intent/resolve.js      rule-based intent parsing + AI sanitization
lib/report.js              period reports
lib/bankreport.js          bank cashflow statement (data/CSV/HTML)
lib/ledgerScan.js          vision scan prompt, parsing, provider calls
lib/auth.js                PBKDF2 local account, lock + voice gate helpers
lib/db/repository.js       IndexedDB ledger repository + backup export/import
lib/providers/*            browser, Groq/OpenAI-compatible, Gemini, OpenCode adapters
lib/speech/*               recognizer, recorder (WAV), speaker
sw.js                      offline app-shell cache (versioned)
scripts/serve.mjs          zero-dependency dev server (127.0.0.1:3000)
scripts/opencode-proxy.mjs local OpenCode Go proxy + /health
scripts/check.mjs          files/JSON/secret checks + source line count
android/*                  plain-Android WebView wrapper + build script
tests/unit/*               node:test unit suite
```

Data flow: `main.js` renders from `state.js`; typed/voice text goes through `intent/resolve.js` (rule engine) and, if needed and configured, an AI provider; confirmed commands mutate `state.js` → `lib/db/repository.js`; reports/statements derive purely from state.

## Intent examples

- “रामेश को 500 उधार चीनी” / “Ramesh ko 500 udhaar chini” → credit ₹500 to Ramesh (items: chini)
- “रामेश से 200 जमा” / “Ramesh se 200 jama” → payment ₹200 from Ramesh
- “रामेश का बैलेंस” / “Ramesh ka balance” → customer balance
- “आज की रिपोर्ट” / “aaj ki report” → today’s report
- “कितना बकाया है” / “kitna baki hai” → dues
- “आखिरी एंट्री हटाओ” / “undo last” → undo
- “मदद” / “help” → examples

Amounts of ₹1,000+ credit ask for confirmation; the intent engine also handles fuzzy Hinglish spelling and customer matching with disambiguation when names are ambiguous.

## Tests & checks

```bash
npm test                 # node:test unit suite
npm run check            # required files + JSON + secret scan + line counts
```

Unit tests cover formatting, i18n, state/commands, intent parsing, providers, speech helpers, auth, bank statements, scan parsing, downloads bridge, auto-setup and more. Headless smoke tests use Chrome against `scripts/serve.mjs`.

## Android APK

Requirements: JDK 11+ (`javac`, `keytool`), Android SDK with `build-tools;36.0.0` and `platforms;android-36`, plus `zip`/`unzip`. No Gradle, no Android Studio.

```bash
export ANDROID_HOME="$HOME/Android/Sdk"   # if not already set
npm run android
# Output: dist/Bolkhata-OpenCode.apk (debug-signed with ~/.android/debug.keystore)
adb install -r dist/Bolkhata-OpenCode.apk
adb reverse tcp:8787 tcp:8787             # expose laptop OpenCode proxy to device/emulator
```

What the wrapper does: `MainActivity` starts a loopback-only HTTP server on `127.0.0.1` (random port) serving `assets/www/**` copied from the same web app, loads it in a hardened WebView, maps Android 15+ edge-to-edge insets, requests `RECORD_AUDIO` at runtime for cloud STT, opens an image chooser for paper scan, routes external links to the system browser, and exposes `AndroidBridge.saveText` to save CSV/HTML/JSON exports into public Downloads (MediaStore on Android 10+, app Downloads folder on older).

See [`android/README.md`](android/README.md) for WebView voice caveats, permissions and verification commands.

## Known limitations

- Browser `SpeechRecognition` does not work inside Android WebView; offline voice on Android requires typing (typed flows work fully). Cloud STT via OpenCode/Groq/Gemini/OpenAI does work when a key/proxy is configured.
- OpenCode Go requires the local proxy (`npm run opencode-proxy`) or another reachable URL; on device use `adb reverse tcp:8787 tcp:8787`.
- OpenCode has no TTS model; speech output relies on browser/WebView `speechSynthesis` voices.
- Paper scan accuracy depends on the vision provider and handwriting quality; review before import.
- Local account protects casual access on the device only; it is not encryption of local browser storage.
- Service worker/PWA installation is browser-dependent; `127.0.0.1` is treated as a secure context.
- The Android APK is a debug-signed debug build; for Play distribution add your own release keystore and signing config.

## Project note

Bol Khata OC was built prompt-by-prompt via the OpenCode CLI: milestones 1–7 progressed from scaffold/design system, domain + i18n + reporting, Hinglish intent engine, UI flows, voice + BYOK providers, the six advanced features (bank report, photo scan, local login, voice gate, typing fallback, offline PWA polish), and finally Android APK packaging, OpenCode auto-setup, docs and QA.
