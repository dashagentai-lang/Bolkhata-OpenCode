# Changelog

All notable changes to **Bol Khata OC**. Format follows a simple milestone history.

## [1.0.0] — Milestone 7: Android APK, OpenCode auto-setup, docs & QA

- Plain-Android WebView wrapper (`android/`) reusing the exact web assets with zero duplicated web code
- Loopback-only `127.0.0.1` static asset server inside `MainActivity` (MIME map, path traversal/NUL rejection, no-cache/nosniff/close headers, stop on destroy)
- Hardened WebView settings, Android 15+ edge-to-edge with system bar/cutout/IME insets, legacy inset handling for API <30
- Runtime `RECORD_AUDIO` permission flow for `getUserMedia`, image chooser via `ACTION_GET_CONTENT`, external link routing, back navigation
- `AndroidBridge.saveText` native downloads to public Downloads (MediaStore API 29+, app Downloads folder on older) with toast; web app CSV/HTML/JSON exports use the bridge before Blob fallback
- Vector launcher icon; `android/build.sh` (aapt2 → javac → d8 → zip → zipalign → apksigner) producing `dist/Bolkhata-OpenCode.apk`; `.gitignore`; `npm run android`
- Fresh-profile OpenCode auto-setup: `GET http://127.0.0.1:8787/health` (~1.2s timeout) → save OpenCode speech + intent with key `proxy` and reload once, else keep free defaults
- Proxy docs verified: `OPENCODE_API_KEY` from env or `~/.config/bolkhata-og/keys.env`
- Full README rewrite (features, OpenCode Go setup, privacy, architecture, intent examples, Android build, limits), CHANGELOG, check-script expansion with `.apk`/binary skip and Android source checks, service worker cache `v5` with new modules
- Unit tests for auto-setup and download bridge; final headless smoke at 390×780

## [0.6.0] — Milestone 6: Advanced features

- Bank cashflow report (`lib/bankreport.js` + Reports panel): opening/closing outstanding, credit/payment/net summary, entries, dues, CSV export, printable A4 HTML statement with popup-blocked fallback
- Photo → paper ledger scan: image validation/downscale, Gemini/OpenAI/OpenCode vision provider selection, tolerant JSON parsing, review sheet with selectable rows and import
- Local login / password (`lib/auth.js`): PBKDF2-SHA-256 account, lock screen on reload, lock-now, change/remove password, login security settings
- Voice-entry password gate for voice-originated credit/payment commands (typed entries unaffected)
- Typing fallback: preserve last-heard text on mic errors, auto-open prefilled typing sheet, keep clarify/confirm flows
- Service worker cache bump, docs/tests

## [0.5.0] — Milestone 5: Voice, speech output & BYOK AI

- Browser voice input (Web Speech) and recorder-based cloud STT (WAV)
- Speech output via browser `speechSynthesis` (success sheet Listen, report Listen)
- BYOK providers: Groq, Google Gemini, OpenAI, and OpenCode Go (`gemini-4-argon`, `deepseek-v4.1-flash`)
- Voice & AI settings: Free / Smart / Custom modes, per-provider key cards, Save & test, model overrides, masked keys, fallback notice
- Local OpenCode Go proxy (`scripts/opencode-proxy.mjs`) with CORS, `/health`, `/v1/models`, `/v1/chat/completions`, session header and key-from-env/keys.env loading

## [0.4.0] — Milestone 4: UI flows

- Customer detail, edit customer, ledger history with running balances, call/WhatsApp reminder
- Typing sheet and intent-driven add-credit/add-payment/confirm/clarify/success flows
- Automation modes (manual/semi/auto), undo, search/sort, bilingual copy
- Reports screen with periods and entries

## [0.3.0] — Milestone 3: Hinglish intent engine

- Text normalization for Hindi/Hinglish, numbers and dates
- Rule-based resolver for credit, payment, balance, report, dues, undo, help, customer lookup and clarification candidates
- AI command sanitization and safe fallback rules

## [0.2.0] — Milestone 2: Domain, data layer & reporting

- Customer/transaction state and commands, IndexedDB repository, backup export/import
- Bilingual i18n, INR/date/phone formatting, period reports, Hinglish intent scaffolding
- Unit test suite introduced (domain, i18n, formatting, reporting)

## [0.1.0] — Milestone 1: Scaffold & design system

- Mobile-first PWA shell (480px column, safe-area aware, light/dark themes)
- Hindi-first / English-second copy, animated hero card, summary cards, status pill, empty states
- Floating dock with ledger/reports/mic/type/settings, typing sheet shell
- Web manifest, SVG icon, initial service worker, zero-dependency dev server and sanity checker
