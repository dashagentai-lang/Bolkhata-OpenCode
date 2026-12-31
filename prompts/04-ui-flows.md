Continue **BolKhata OpenCode** from this directory. Inspect all existing files first (`index.html`, `styles/`, `app/`, `lib/`, tests) and build on them; do not read/copy other projects. Vanilla ES modules + HTML + CSS only.

## Milestone 4 — real UI flows: typed entries, decisions, customers, reports, settings basics

Replace the placeholder screens with a fully working client-side app using `app/state.js`, `lib/i18n.js`, `lib/format.js`, `lib/phone.js`, `lib/report.js`, `lib/intent/resolve.js`. Keep all copy bilingual Hindi-first + English, via `t/tf` wherever practical. Keep the design system polished (use existing classes, extend CSS as needed).

### Boot (`app/main.js`)
- On boot: `applyAppearance()`, `mountIcons()`, `setLang(state.lang)`, `await initState()` (catch storage errors → notice), render everything, register service worker if secure context.
- State-derived rendering: hero total (`totalPending()`), customer count, how many customers owe, today's credit/payment (`summaryToday()`), status pill (voice/AI/mode — for now voice: browser voice, AI: off; mode from automation setting), customers list/search/sort, reports, customer detail.
- Global state: `route` (`{screen:"home"|"reports"|"customer"|"settings", id?, sub?}`), `view` (bottom sheet/decision data), `notice`, `typingOpen`, `busy`; simple render scheduler.

### Typing + decision flow
- Bottom dock `type` opens a typing sheet with a text input (`#text`), Send button (`#send`), Close; Enter submits. Keep focus/accessibility; bottom dock remains usable.
- `handleTranscript(text, {source:"typed"})`:
  1. `resolveTurn(text, roster())` from `lib/intent/resolve.js`.
  2. `add_credit` / `add_payment`:
     - If `hint` is `missing_amount`, `invalid_amount`, `no_customer`, `empty`/`unknown`: show a clear bilingual sheet/error explaining what was missing; never save.
     - If `command.intent === "clarify"` + `ambiguous_customer`: show a pick-customer sheet listing `candidates` (name, aliases/nicknames if any, balance). Tapping a candidate attaches `customerId` to the command and proceeds to confirmation/auto-save. Cancelling changes nothing.
     - `two_customers`: explain calmly that one entry is for one customer at a time; no save.
     - Valid add intent with `amount > 0`:
       - Determine customer: existing matched (`customerId`/`customer_name`), or new (`customerId` null / hint `new_customer`) — new customer must always be confirmed explicitly with a “New customer — save?” style sheet and Create button.
       - **Automation mode** (localStorage `bol-khata-oc:automation`, default `manual`; settings page to change, status pill shows mode):
         - `manual`: always show a confirmation sheet summarizing direction (उधार/Credit or जमा/Payment), customer, amount, items, Heard text. Confirm button (`create` action) → `applyCommand({...command, source, at: Date.now()})`.
         - `semi`: auto-save without confirmation only when the customer is confirmed/existing (not new), amount < 1000 for credit (and any payment), and there is no ambiguity/low-confidence hint; otherwise show confirmation. High-value credit ≥ 1000 always needs confirmation.
         - `auto`: auto-save matched existing customers for credit/payment; new customers still require confirmation.
       - After saving (auto or confirmed): show the **success sheet** with a success icon, “Credit saved / उधार सेव हुआ” or “Payment saved / जमा सेव हुआ”, big amount, customer name, new balance (“₹X लेना बाकी / still to collect” or advance), items, Heard text, and buttons: **वापस / Undo** (calls `undoLast()`, closes sheet, notice), **सुनिए / Listen** (defer to speech module in next milestone — for now use `window.speechSynthesis` if available to speak a short bilingual confirmation; guard errors), **बंद करें / Close**.
  3. `lookup`: if customer resolved show a balance sheet (name, phone if known, balance/advance, recent 5 entries, Close); if no/ambiguous customer handle like above.
  4. `report`: switch to Reports screen with parsed period.
  5. `dues`: show dues sheet listing customer-wise due/advance using `duesText`/state; Close.
  6. `undo`: call `undoLast()`; show notice/sheet whether undone or nothing to undo.
  7. `help`: show short bilingual help sheet with example commands.
  8. `unknown`: show notice with examples; don't guess.
- All sheets: backdrop click / Close button dismisses; Escape key closes; focus management basic; do not mutate state until Confirm (except auto mode rules).

### Customers & customer detail
- Home `#customers` list from `roster()`: each row avatar initial, name, subtitle (relative last activity + latest item/phone), right-aligned amount styled red for due / green for advance, “बाकी/due” or “एडवांस/advance” label. Click opens `#screen-customer` with id.
- Search input filters by name, aliases, note, phone (live).
- Sort chips or control: newest (`recent`), name, balance; persists via `setSortPersisted`.
- Empty state when no customers; distinct “no match” state when search has no results.
- `#screen-customer`: header/back, avatar + name + phone (if any), call button (`telLink`) if phone, balance card, buttons Edit details + Send reminder (WhatsApp link with `reminderMessage`), plus transaction history list newest first with date/time, items/note, credit/payment sign/color, running balance if easy. If no txns show empty.
- **Edit details** sheet or inline form (`form[data-form="customer-edit"]`): fields Name (required), Nicknames/aliases (comma separated), Note (e.g. mistri), Phone; Save calls `updateCustomer(id, {...})`, validates at least name; Cancel. Toast/notice “Details saved”.

### Reports screen
- Period segmented control: Today / 7 days / This month / All (`today|7d|month|all`) — use `periodTxns`, `totals`; net credit hero, credit & received amounts, entry count.
- Actions: **Send report** (opens `reportText` in WhatsApp via whatsappLink if report phone set? For now use native share/copy fallback: if `navigator.share` use it; else open WhatsApp with text; show notice), **Dues list** (sheet), **Listen** (speech synthesis placeholder).
- Entries list for period with sort chips newest/oldest/largest; each row shows customer, items/note, time/date, amount colored; empty state.
- A placeholder card at bottom clearly labelled **Bank cashflow report** (coming in Milestone 6) and **Scan paper ledger** (coming in Milestone 6) — disabled/coming-soon buttons, so layout is ready.

### Settings basics (`#screen-settings`)
- Real page (may use simple in-page sections or subpages; full settings with providers arrive later): 
  - **Behaviour/automation**: Manual / Semi / Automatic choice, persisted; update status pill & confirm flow.
  - **Appearance**: Auto / Light / Dark (persist `bol-khata:theme`? NOTE existing `appearance.js` reads `bol-khata:theme` — check actual key used in existing code and stay consistent; use whatever appearance.js already expects).
  - **Language**: हिंदी / English — persists via `setLangPersisted`, `setLang`, re-renders all UI.
  - **Backup**: Export backup (download JSON via `exportLedger()` through Blob + temporary `<a download>`), Import backup (file input JSON → `importLedger(data)` → reload state/render or prompt; handle errors safely with notice). Make these actually work.
  - Placeholders rows for Voice & AI, Login & security (coming later) if not implemented now.
- Back button from settings (and from reports/customer) returns home; bottom dock stays functional.

### Header/status
- Show `#back` when not on home; hide on home. Search button focuses customer search or navigates home + focuses search.
- Status pill text e.g. “आवाज़: ब्राउज़र आवाज़ · AI: बंद · मैनुअल / Voice: Browser voice · AI: off · Manual” from current settings; update when automation changes.
- Notice element: show transient messages (auto-hide ~4s, accessible `role=status`).

### Tests & verification
- Add unit tests for any pure UI/helper logic you extract (e.g. decision helper for automation/confirmation if pure module added, formatting of row data); `npm test` must pass.
- `npm run check` must pass.
- Do a real headless-browser smoke test at 390×780 served by `scripts/serve.mjs`: load app with a clean profile (no errors), type `Ramesh ko 500 udhaar chini`, submit, confirm Create/Confirm, verify total shows `₹500`, customer Ramesh appears; reload page and confirm data persisted in IndexedDB; open Reports and verify entry appears; open Settings and toggle language to English verifying UI updates; capture screenshot(s) if possible. Stop server after. Fix anything found.
- Final message: list what works, test counts, smoke-test result, and what remains for voice/BYOK/bank/scan/auth/Android.
