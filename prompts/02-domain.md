Continue building **BolKhata OpenCode** in this directory. Inspect the Milestone 1 files first so you integrate with them. Do not read or copy any other folder on this machine. No frameworks/build step/dependencies.

## Milestone 2 — domain data layer, bilingual copy, formatting, reporting and unit tests

Implement the local ledger foundation with clean ES modules and tests.

### `lib/i18n.js`
- Hindi (`hi`) + English (`en`) dictionaries, Hindi-first copy with concise English second. Export `LANGS`, `DEFAULT_LANG = "hi"`, `setLang(lang)`, `getLang()`, `t(key, lang)`, `tf(key, vars, lang)`, `has(key)`.
- `t`/`tf` return plain strings (HTML escaping done by callers where needed); `tf` replaces `{name}` tokens.
- Cover UI vocabulary for the whole app: app title/tagline, nav (ledger/reports/type/settings), empty states/examples, customer section/search, credit/payment labels, totals/due/advance, buttons (save/create/close/undo/listen/edit/share/call/delete/cancel/confirm/retry/settings), sheets, reports (period labels today/7 days/this month/all, send report, dues list, entries, sort newest/oldest/largest), settings pages/rows (voice & AI, behavior/automation, reports/bank, appearance, language, login & security, backup, privacy), provider names/help, errors (mic not allowed/no speech/failed, storage, provider, no key, quota, timeout), bank report labels, photo scan labels, auth/password gate strings. Keep keys stable and reusable; future milestones will add features using these keys.

### `lib/format.js`
- `escapeHtml(value)`, `formatRupees(amount)` using Indian digit grouping (`₹1,20,000`, `₹0`, negative support), `moneyParts` if useful, `formatDate(ts, lang)` (e.g. `31 Dec 2026`), `formatDayMonth(ts, lang)`, `formatRelativeDay(ts, lang)` (आज/Today, कल/Yesterday, else date), `formatTime(ts)` (10:12 am), `formatToday(now, lang)` (e.g. गुरुवार, 31 दिसंबर).

### `lib/phone.js`
- `normalizePhone(raw, defaultCountry="91")` (strip non-digits, handle +91/0 prefixes, return digits or ""), `isValidIndianMobile`, `formatPhone`, `telLink(phone)`, `waLink(phone, text)`.

### `lib/db/repository.js`
- IndexedDB persistence, DB name `bol-khata-oc`, version 1, stores: `customers` (keyPath id), `txns` (keyPath id, index by customerId), `meta` (keyPath key).
- Prompt-friendly promise API: `getDb()`, `loadLedger()` → `{customers, txns}`, `putCustomer(customer)`, `putTxn(txn)`, `deleteTxn(id)`, `clearAll()`, `exportLedger()` → JSON object `{app:"bol-khata-oc", version:1, exportedAt, customers, txns}`, `importLedger(data)` (validate basic shape, replace all stores atomically-ish, returns counts).
- Graceful in-memory fallback when `globalThis.indexedDB` is undefined (so unit tests run in Node); make it deterministic and easy to reset for tests (export `__resetMemory` or `resetForTests`).

### `app/state.js`
- In-memory reactive state object: `state = { customers: [], txns: [], lang: "hi", sort: "recent", ready: false }`.
- Customer shape `{ id, name, aliases: string[], note, phone, createdAt, updatedAt }`.
- Txn shape `{ id, customerId, kind: "credit" | "payment", amount, items: string[], note, at, source: "typed" | "voice" | "paper" | "import", createdAt }`.
- Export:
  - `uuid()`
  - `initState()` — load from repository into state, set lang from localStorage `bol-khata-oc:lang` fallback hi, sort from `bol-khata-oc:sort`, set ready.
  - `roster()` — customer summaries with `balance` and `lastActivityAt` for matching/UI.
  - `findCustomer(nameOrAlias)` (case/phonetic-normalized simple lowercase) and `findCustomerById(id)`.
  - `customerBalance(id)`, `customerTxns(id)` newest first, `totalPending()`, `summaryToday(now = Date.now())` → `{credit, payment}` for local calendar day.
  - `createCustomer({name, aliases, note, phone})` — validate non-empty, dedupe aliases, persist, push state, return customer.
  - `updateCustomer(id, patch)` — update name/aliases/note/phone, persist, return updated.
  - `applyCommand(command)` — command shape `{ intent: "add_credit" | "add_payment", customerId?, customer_name, amount, items?, note?, at?, source?, turnId? }`. Resolve customer by id, then alias/name; if none create a new customer from `customer_name`; validate positive amount; create/persist txn; return `{ customer, txn, newCustomer }`. Maintain chronological/persisted consistency.
  - `undoLast()` — delete newest txn from db/state, return removed txn or null.
  - `importEntries(entries)` — bulk import from paper scan: each `{name, kind: "credit"|"payment", amount, at?, items?}`; match existing customers by name/alias or create new; persist; return `{ added, newCustomers }`.
  - `setLangPersisted(lang)`, `setSortPersisted(sort)`.
  - `reminderMessage(customer, lang)` — polite Hinglish/Hindi WhatsApp reminder with due amount (use formatRupees).

### `lib/report.js`
- `periodTxns(txns, period, now = Date.now())` — period `"today" | "7d" | "month" | "all"`, local dates, returns filtered sorted copy.
- `totals(txns)` → `{credit, payment, net, count}`.
- `reportText({ customers, txns, period, lang, now })` — readable bilingual summary suitable for WhatsApp (totals, entries list grouped/brief, top dues).
- `duesText({ customers, txns, lang })` — customer-wise outstanding list (skip zero/advance or show advance clearly).
- `statementText(customer, txns, lang)` — customer ledger statement text with entries and closing balance.
- `whatsappLink(phone, text)`, `telegramLink(text)` using phone helpers.

### Tests (`tests/unit/`)
- `format.test.js` — Indian rupees grouping, dates/relative days, escaping.
- `phone.test.js` — normalization/validation/links.
- `state.test.js` — use in-memory fallback: init, create/apply credit & payment, balances/totals/summaryToday, undo, importEntries (existing + new customers), updateCustomer, reminderMessage.
- `report.test.js` — period filtering, totals, report/dues/statement text, links.
- `i18n.test.js` — key parity hi/en (both languages have same keys), interpolation, key lookups.

Run `npm test` and `npm run check`; fix all failures. Also keep `index.html` status strip working (it may still display static shell for now). Final message: list modules and exported APIs briefly, tests count/pass, any notes for the next milestone.
