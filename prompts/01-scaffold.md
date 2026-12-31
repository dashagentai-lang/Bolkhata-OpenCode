You are building **BolKhata OpenCode** from scratch — a voice-first Hinglish udhaar khata (credit ledger) PWA for Indian kirana shopkeepers. Work ONLY inside the current directory. Do NOT read, copy, or inspect any other folder/project on this machine. Use no frameworks, no build step and no runtime dependencies: vanilla ES modules + HTML + CSS.

## Milestone 1 — scaffold, design system and static shell

Create these files:

1. **package.json** — `"type": "module"`, private, version `1.0.0`, scripts:
   - `"start": "node scripts/serve.mjs"`
   - `"check": "node scripts/check.mjs"`
   - `"test": "node --test tests/unit/"`

2. **index.html** — mobile-first, `lang="hi"`, meta viewport, theme-color, manifest link, title `Bol Khata — बोल खाता`; loads `styles/tokens.css`, `styles/app.css`, module `app/main.js`.
   Structure:
   - `<section id="lock" class="lock" hidden></section>`
   - `<header id="bar" class="topbar">` — purple gradient logo mark (inline SVG book), h1 `बोल खाता`, subtitle `Bol Khata · Your voice ledger`, right icon button `#searchBtn`.
   - `<main id="screens">` containing screens: `#screen-home` (visible), `#screen-reports`, `#screen-customer`, `#screen-settings` (hidden). Home: hero gradient card with label कुल बाकी उधार / Total to collect, big `#total` showing `₹0`, two pills (0 ग्राहक / 0 customers, 0 से लेना है / 0 owe you). Row of two white summary cards: आज उधार / Credit today and आज जमा / Received today, each showing `₹0`. A status pill `#statusLine` showing voice/AI/mode info. Customers section heading ग्राहक / Customers, search input, and `#customers` holding a nice dashed empty state with the example prompt.
   - status sheet area `<section id="status" class="sheet-veil" hidden></section>`.
   - notice area `<div id="notice" class="notice" hidden></div>`.
   - bottom floating navigation dock (fixed, safe-area aware) with 5 controls using `data-nav`: `home` (खाता / Ledger), `reports` (रिपोर्ट / Reports), center raised circular mic FAB `#mic` (aria-label बोलिए / Speak), `type` (लिखें / Type), `settings` (सेटिंग्स / Settings). Use inline SVG icons via `data-icon`.
   - Accessible buttons/labels; no external fonts, images, CDNs or frameworks. Inline SVG icons only.

3. **styles/tokens.css** and **styles/app.css** — a polished, premium design system: CSS custom properties for light & dark themes (dark via `@media (prefers-color-scheme: dark)` and `html[data-theme="dark"]`), lavender-white background, purple/indigo gradients, 20–28px rounded cards, soft shadows, modern bilingual typography, 480px max-width mobile column centered, subtle motion, safe-area insets. Include component styles for topbar, icon buttons, hero card with decorative concentric rings, summary cards, status pill, customer rows/avatars, empty state, bottom dock/nav/mic FAB, buttons (`.btn`, `.btn--main`), fields, cards, sheets/modals/dimmed veil, lock overlay, settings pages/rows/segmented controls, badges, forms, toggles, scan review rows, report panel. Dark mode must look good too.

4. **app/icons.js** — an inline SVG icon map and exports `icon(name)` and `mountIcons(root = document)`. Icons needed: ledger, chart, mic, type, sliders, search, back, plus, chevron, wallet, arrowUp, arrowDown, send, phone, edit, trash, share, printer, camera, download, lock, key, eye, check, close, settings, user, sun, moon, shield, copy, file. Icons inherit `currentColor`.

5. **app/appearance.js** — export `applyAppearance()` that reads localStorage key `bol-khata:theme` (`auto` | `light` | `dark`) and sets `data-theme` on `<html>`; listens for system theme changes when auto; also export `watchSystemMode()` if useful.

6. **app/main.js** — minimal ES module boot for this milestone: call `applyAppearance()`, `mountIcons()`, render the static shell numbers, wire the bottom dock `data-nav` and `#searchBtn` so screens switch (home/reports/settings; reports & settings are simple placeholder panels for now), keep an in-memory current screen; no network calls. Keep code modular and ready for future modules.

7. **icons/icon.svg** — a simple purple gradient rounded-square ledger/book app icon SVG.
8. **manifest.webmanifest** — name Bol Khata, short_name Bol Khata, start_url `./`, display standalone, background_color, theme_color, lang `hi`, icon entry for `icons/icon.svg` (type image/svg+xml, sizes any, purpose any maskable).
9. **sw.js** — app-shell cache, version `bol-khata-oc-v1`, precaches the static files; install/activate/fetch (same-origin GET, navigation cache-first fallback); no external requests.
10. **scripts/serve.mjs** — zero-dependency static dev server, host 127.0.0.1, port `process.env.PORT || 3000`, correct MIME types, `/` → index.html, blocks path traversal, no-store for HTML, streams files; prints URL.
11. **scripts/check.mjs** — sanity check: verifies required delivery files exist, rejects obvious secret patterns (e.g. `gsk_`, `sk-`, `AIza`, `-----BEGIN PRIVATE KEY-----`) in tracked source, counts lines of app code, exits 1 on problems.
12. **README.md** — short overview, how to run (`npm start` → http://127.0.0.1:3000), project structure, and roadmap line for upcoming milestones (domain + i18n, Hinglish intent engine, UI flows, voice + BYOK providers, bank report + scan + auth, Android/APK).

Constraints: vanilla ESM, clean modular code, accessible, responsive at 390×780; all UI copy bilingual Hindi first + English second. No frameworks, no `npm install`.

After writing everything: run `npm run check`. Start the server briefly in background on a test port, `curl` the index and one asset, confirm 200, then stop it. In your final message list files created, check output, and anything deferred to later milestones.
