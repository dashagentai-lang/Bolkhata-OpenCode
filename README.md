# Bol Khata — बोल खाता

A voice-first Hinglish **udhaar khata** (credit ledger) PWA for Indian kirana shopkeepers. Built with vanilla ES modules, HTML and CSS — no frameworks, no build step and no runtime dependencies.

## Run

```bash
npm start        # serves http://127.0.0.1:3000
npm run check    # sanity checks + app code line count
npm test         # unit tests (node:test)
```

Change the port with `PORT=4173 npm start`.

## Milestone 1 — what is in the box

- A premium mobile-first shell (480px column, safe-area aware, light + dark themes)
- Bilingual Hindi-first / English-second copy throughout
- Animated hero balance card, summary cards, status pill, empty customers state
- Bottom floating dock with ledger, reports, raised mic FAB, type and settings
- Offline app-shell service worker + web app manifest + inline SVG icon system
- Theme preference (`auto` / `light` / `dark`) persisted under `bol-khata:theme`
- Zero-dependency dev server and sanity checker

## Project structure

```
index.html              app shell + screens
styles/tokens.css       design tokens, light + dark themes
styles/app.css          components, layouts, motion
app/main.js             boot, screen switching, status sheet, notices
app/appearance.js       theme resolution, system-theme watcher
app/icons.js            inline SVG icon map + mountIcons()
icons/icon.svg          app icon
manifest.webmanifest    PWA manifest
sw.js                   app-shell cache (bol-khata-oc-v1)
scripts/serve.mjs       static dev server (127.0.0.1:3000)
scripts/check.mjs       delivery + secret sanity check
tests/unit/             unit tests
```

## Roadmap

- **M2** — domain model + i18n foundation
- **M3** — Hinglish intent engine (udhaar / jamaa / customer parsing)
- **M4** — UI flows: customer detail, add/edit entry, reports
- **M5** — voice input + BYOK AI providers (Web Speech, Groq, OpenAI, Gemini, OpenCode Go)
- **M6** — bank/UPI statement report, receipt scan, app lock + auth
- **M7** — Android wrapper / APK packaging

No customer data leaves the device in the default Free (browser voice + AI off) mode.

## Milestone 5 — voice, speech output & BYOK AI

The default **Free** mode stays on-device: browser `SpeechRecognition` for input and rule-based Hinglish intent. Optional cloud engines use the shopkeeper's own key and are stored only in this browser under `bol-khata-oc:settings` (never committed or sent anywhere except the chosen provider).

### Providers

| Provider | Speech | Intent / AI | Audio |
| --- | --- | --- | --- |
| Browser voice | Web Speech API (free, no key) | — | — |
| Groq | `whisper-large-v3` | `openai/gpt-oss-120b` | webm |
| Google Gemini | `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` | wav |
| OpenAI | `gpt-4o-mini-transcribe` | `gpt-4o-mini` | webm |
| OpenCode Go | `gemini-4-argon` | `deepseek-v4.1-flash` | wav |

Spoken replies (success sheet **Listen**, reports **Listen**) always use browser `speechSynthesis`; OpenCode Go has no TTS model.

### Settings

Open **Settings → Voice & AI** to pick:

- **Free** — browser voice, AI off (default).
- **Smart** — one cloud provider for both speech and AI.
- **Custom** — separate speech engine and AI understanding, with optional model overrides.

Each cloud card stores its key locally after **Save & test** (`GET /models`). Keys are masked in the UI (`gsk_…3456`). AI intent fallback only runs when a provider is enabled with a key and the rule engine cannot resolve the sentence; clear rejections (multiple customers, invalid amount, empty) are never overridden.

### Local OpenCode Go proxy

OpenCode's inference endpoint does not send CORS headers, so the app talks to a tiny local proxy:

```bash
# Either set the key for this command...
OPENCODE_API_KEY=your_key_here npm run opencode-proxy

# ...or store it once in ~/.config/bolkhata-og/keys.env:
# OPENCODE_API_KEY=your_key_here
npm run opencode-proxy
```

The proxy listens on `http://127.0.0.1:8787/v1` (override with `OPENCODE_PROXY_PORT`), forwards `/v1/models` and `/v1/chat/completions` to `https://opencode.ai/inference/go/openai/v1`, adds CORS + stable `x-opencode-session`, and never prints the key. In the app's Voice & AI settings, the OpenCode Go card has a **Proxy URL** field (default `http://127.0.0.1:8787/v1`). `GET /health` reports `{ok, upstream, hasKey, session}`.
