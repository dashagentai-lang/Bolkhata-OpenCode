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
- **M5** — voice input + BYOK AI providers (Web Speech, OpenAI-compatible, Gemini)
- **M6** — bank/UPI statement report, receipt scan, app lock + auth
- **M7** — Android wrapper / APK packaging

No customer data leaves the device in Milestone 1; no network calls are made.
