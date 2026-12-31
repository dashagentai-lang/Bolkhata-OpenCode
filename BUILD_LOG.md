# Build log — BolKhata OpenCode, built prompt-by-prompt through OpenCode

This project was generated from scratch in a **new empty directory** by driving the **OpenCode CLI** with a sequence of seven milestones. No code was copied from the earlier BolKhata project.

## How it was done

- **Coding agent:** OpenCode CLI `1.19.4` (`~/.opencode/bin/opencode`)
- **Model:** `opencode-go/deepseek-v4.1-flash` through the OpenCode Go plan (new OpenCode API key, stored outside this repo)
- **Isolation:** `XDG_CONFIG_HOME=/tmp/occonfig`, `XDG_DATA_HOME=/tmp/ocdata` (isolated CLI config/DB + auth), global MCP servers disabled by the clean config.
- **Command pattern** (run from this directory):

  ```bash
  XDG_CONFIG_HOME=/tmp/occonfig XDG_DATA_HOME=/tmp/ocdata \
    ~/.opencode/bin/opencode run --auto --title "NN milestone" "$(cat prompts/NN-*.md)"
  ```

  `--auto` approves tool/file permissions automatically. Prompts 5 was resumed with `opencode run -c` after hitting the 600-second command timeout.

- **Every prompt** is saved verbatim in [`prompts/`](prompts/):
  1. `01-scaffold.md`
  2. `02-domain.md`
  3. `03-intent.md`
  4. `04-ui-flows.md`
  5. `05-voice-ai.md`
  6. `06-six-features.md`
  7. `07-android-docs-qa.md`

- **Raw OpenCode transcripts** (tool calls, edits, test output, model replies) are in [`logs/`](logs/):
  - `prompt-01.log` … `prompt-04.log`, `prompt-06.log`, `prompt-07.log`
  - `prompt-05-part1-timeout.log` and `prompt-05-resumed.log` (first attempt timed out at 600 s mid-edit; resumed the same session with `-c`)
  - No API keys or secrets are present in the logs or repo.

## Milestones, commits and results

| Prompt | Goal | What OpenCode produced | Tests at milestone | Commit |
|---|---|---|---|---|
| **1** | Scaffold + design system + static PWA shell | `index.html`, `styles/tokens.css`, `styles/app.css`, `app/{main,icons,appearance}.js`, `manifest.webmanifest`, `sw.js`, `icons/icon.svg`, `scripts/{serve,check}.mjs`, README; polished mobile bilingual shell | 3 / 3 | `da90ce6` |
| **2** | Domain layer, bilingual copy, formatting, reporting | `lib/{i18n,format,phone,report}.js`, `lib/db/repository.js` (IndexedDB + Node memory fallback), `app/state.js`; 39 new tests | 42 / 42 | `573ea8d` |
| **3** | Offline Hinglish intent engine | `lib/intent/{normalize,resolve}.js` — number words/Devanagari/dedh-sawa-paune, udhaar/jama/lookup/report/dues/undo/help, nickname aliases, overlap refusal, note disambiguation, `sanitizeAiCommand`; 31 tests | 73 / 73 | grouped in `b563482`* |
| **4** | Typed entry flows + customers + reports + settings basics | `app/{main,ui-data,decide}.js`, full typed flow, sheets/decisions, manual/semi/auto, customer list/search/sort/detail/edit, reports periods/sorts/dues, settings language/theme/automation/backup; headless smoke incl. persistence; 12 tests | 85 / 85 | grouped in `b563482`* |
| **5** | Voice, speech, BYOK providers incl. OpenCode Go | `lib/settings.js`; `lib/providers/{http,prompts,openai-compatible,gemini,opencode,browser,index}.js`; `lib/speech/{speak,recognize,recorder}.js`; `app/voice.js`; `scripts/opencode-proxy.mjs`; Voice & AI settings (Free/Smart/Custom, provider Save & test, OpenCode proxy URL); AI fallback via `sanitizeAiCommand`; scripted real-mic smoke; 32 tests | 117 / 117 | `b563482` |
| **6** | The six advanced features | `lib/{bankreport,ledgerScan,auth}.js`; bank cashflow panel with CSV + printable HTML; photo ledger scan with image downscale + review/import + Gemini/OpenAI/OpenCode vision; local login PBKDF2 lock overlay; voice-entry password gate; typing fallback preserving interim text and open decisions; 27 tests + 32-check headless smoke | 144 / 144 | `2befc26` |
| **7** | Android APK, OpenCode auto-setup, docs, final QA | `android/` no-Gradle wrapper (`com.bolkhata.oc`, loopback asset server, edge-to-edge, mic permission, file chooser, `AndroidBridge.saveText`); `app/downloads.js`; `lib/autosetup.js`; full README + CHANGELOG; final assertions; APK built & signed | **157 / 157** | `0219a3d` |

\* Prompt 5 hit the 600 s foreground timeout mid-edit; it was resumed with `opencode run -c` to fix a transient duplicate declaration, finish settings/tests and smoke checks. Prompts 3, 4 and 5 therefore landed in one commit; each prompt and its raw transcript remain separately archived in `prompts/` and `logs/`.

## Final verification (after prompt 7)

- `npm test` → **157 pass, 0 fail**
- `npm run check` → all checks pass (required files, JSON, secret scan, **15,863** lines of source)
- Headless Chrome smoke at 390×780 — **32/32 checks**: account create/lock/wrong+right unlock, voice gate wrong/right password, typed flow, bank CSV/print/invalid range, scan upload/review/import, typing fallback, OpenCode settings; zero console errors.
- Independent check via our own headless Chrome run against `scripts/serve.mjs`:
  - fresh profile auto-detected the running OpenCode proxy → settings `{stt:"opencode", intent:"opencode", keys:{opencode:"proxy"}}`
  - status pill showed **Voice: OpenCode Go · AI: OpenCode Go**
  - typed `Ramesh ko 500 udhaar chini` → OpenCode intent parsed it → Create → total **₹500**, no console errors.
- Android APK: `dist/Bolkhata-OpenCode.apk` — **146,526 bytes (~144 KB)**, `com.bolkhata.oc`, label **Bol Khata OC**, minSdk 24 / targetSdk 36, `apksigner` v2/v3 verified, `assets/www/app/main.js` and `lib/providers/opencode.js` present in APK.

## Architecture produced

```
index.html                 app shell + screens + sheet/typing/lock regions
styles/                    tokens.css (light/dark) + app.css design system
app/                       main.js, state.js, decide.js, ui-data.js, voice.js,
                           settings pages in main, icons.js, appearance.js, downloads.js
lib/                       i18n, format, phone, report, bankreport, ledgerScan, auth,
                           settings, autosetup
lib/db/repository.js       IndexedDB (bol-khata-oc) + memory fallback for Node tests
lib/intent/                normalize.js, resolve.js (offline Hinglish parser + AI sanitiser)
lib/providers/             http, prompts, openai-compatible, gemini, opencode, browser, index
lib/speech/                recognize, recorder (+toWav), speak
scripts/                   serve.mjs, check.mjs, opencode-proxy.mjs
android/                   AndroidManifest.xml, MainActivity.java, build.sh, README
tests/unit/                157 node:test unit tests
```

## Known limits (documented in README/CHANGELOG)

- OpenCode Go has **no TTS/audio-output model**: spoken replies stay on browser/WebView `speechSynthesis`; OpenCode Go handles STT (`gemini-4-argon`), understanding (`deepseek-v4.1-flash`) and photo vision (`deepseek-v4.1-flash`).
- Android WebView lacks browser `SpeechRecognition`: typing is always offline; cloud STT needs a key, and OpenCode needs the proxy reachable (e.g. `adb reverse tcp:8787 tcp:8787` for the emulator, or a proxy URL the phone can reach).
- Local login is PBKDF2-SHA-256 device lock, not storage encryption; paper scan accuracy varies with handwriting/provider; APK is debug-signed.
