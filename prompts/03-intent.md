Continue **BolKhata OpenCode**. Inspect the existing modules first (`app/state.js`, `lib/i18n.js`, `lib/format.js`) and build on them. Do not read or copy any other folder on the machine. Vanilla ES modules, no dependencies.

## Milestone 3 — Hinglish intent engine (offline, rule-based) + tests

Build a robust rule-based parser for shopkeeper speech/typing in Hindi, Hinglish and English. It must work completely offline and be deterministic. AI fallback comes in a later milestone — keep this engine primary.

### `lib/intent/normalize.js`
- Export `normalizeText(text)` (lowercase, normalize punctuation/extra spaces, keep Devanagari), `tokenize(text)` (returns tokens), `parseNumberWords(text)` / `parseAmount(text)`:
  - Parse digits (`500`, `1,200`, `2.5k`), Devanagari digits `०-९`, and Hindi/Hinglish/English number words:
    - units: ek/one=1, do/two=2, teen/three=3, char/four=4, paanch/panch/five=5, chhe/che/cheh/six=6, saat/seven=7, aath/eight=8, nau/nine=9, das/ten=10
    - teens: gyarah=11 ... unnis=19, bees=20, pachees=25, tees=30, paintis=35, chaalis/chalis=40, pachas/pachaas/pachash=50, saath/saath=60, sattar=70, assi=80, nabbe=90
    - bade: sau/sau=100, hazaar/hajar/hazaar=1000, lakh/lakh=100000, crore=10000000; handle multiplier forms (`paanch sau`=500, `do hazaar paanch sau`=2500, `dedh sau`=150, `dhai sau`=250, `sawa sau`=125, `paune do sau`=175, `teen sau pachas`=350); `rupaye/rupee/rs/₹/paisa` are noise, not amounts; paisa/paise after number ignored or converted? keep simple—ignore paise.
  - Export direction/verb vocab sets if useful: `CREDIT_WORDS` (udhaar, udhar, udhaari, credit, kharid, liya, liye, liyaa, lena hai? careful: “usne udhaar liya” = credit; “Ramesh ko 500 udhaar” = credit), `PAYMENT_WORDS` (jama, jamaa, payment, paid, diya, diye, de diya, wapas kiya, cash diya, bhugtan, clearing, “jama hue”), `STOP_WORDS` (ko, se, ne, ka, ki, ke, hai, hain, tha, thi, aur, and, to, ji, bhai, bhaiya, bhaiyya, sir, bhai sahab, rupees/rupaye etc. — but keep tokens useful for matching names; export lists so resolver can skip them for items).
  - Export helper `contentTokens(text)` / `amountInfo`? Keep API simple: `parseAmount(text)` returns `{ amount: number|null, matchedText?: string }` or a number? Prefer `parseAmount(text) -> number|null` (first/strongest amount) and `findAmount(text) -> { amount, start, end, raw }|null` if needed for stripping. Document exports.

### `lib/intent/resolve.js`
- Export `matchCustomers(tokens, roster)` and `pickCustomer(matches)` / `resolveTurn(transcript, roster = [])`.
- Roster items: `{ id, name, aliases: string[], note, balance, lastActivityAt }` (from `state.roster()`).
- Matching rules:
  - Match customer `name`, each `alias`, and `note` tokens against spoken tokens using simple phonetic normalization (case, common spelling variations like aa/a, ee/i, u/oo, v/w, z/j? keep sensible), contiguous token sequences score higher; a name like "Ramesh Kumar" matches "ramesh kumar" and "ramesh".
  - Multi-word aliases like "Raju bhaiya" must beat single "Raju" when the longer alias is spoken.
  - A note (e.g. "mistri") disambiguates shared nicknames.
  - If multiple customers tie at top score with no disambiguator → ambiguity: return candidates in `candidates`, `hint: "ambiguous_customer"`, `command.intent: "clarify"`.
  - If sentence mentions two different customers (e.g. "Ramesh aur Sunil ko 100 udhaar") → do not guess: `command.intent: "clarify"`, `hint: "two_customers"`, candidates for both.
- `resolveTurn(transcript, roster, options?)` returns:
  ```
  {
    transcript,
    command: {
      intent: "add_credit" | "add_payment" | "clarify" | "lookup" | "report" | "dues" | "undo" | "help" | "unknown",
      customerId?: string|null,
      customer_name?: string,     // when adding/asking; matched name or new spoken name
      amount?: number,
      items?: string[],
      period?: "today"|"7d"|"month"|"all",
      note?: string
    },
    customerId?: string|null,
    candidates?: Array<{id,name,aliases,balance,note}>,
    hint?: string,               // ambiguous_customer, two_customers, invalid_amount, missing_amount, no_customer, no_such_customer, empty, unknown
    matchedBy?: "name"|"alias"|"note"|null
  }
  ```
- Intents & rules:
  - **add_credit** (udhaar/credit customer owes): credit words or default when a customer + amount + no payment word; items = leftover content words after removing customer matched tokens, alias/name tokens, direction verbs, amount words, stopwords, quantity/filler words; strip English/Hindi item noise; support examples: “Ramesh ko 500 udhaar chini”, “Ramesh ko do kilo chini udhaar 350 rupaye”, “Sita ko ek tel aur chini udhaar dedh sau”, “रमेश को 500 उधार चीनी”.
  - **add_payment** (jama/payment): payment words (`jama`, `paid`, `diya`, `diye`, `de diya`, `bhugtan`, `wapas kiya`, `jama kiya`, `रुपये दिए`, `जमा`, etc.) or “X se 200 mila/aya”; amount & items optional; examples: “Ramesh se 200 jama”, “Ramesh ne 200 diya”, “Ramesh ko 200 jama kiya”, “रमेश से 200 जमा”.
  - **lookup**: “Ramesh kitna baaki hai”, “Ramesh ka balance”, “kitna udhaar hai Ramesh par”, “रमेश का हिसाब” → customer resolved; if no/nonexistent customer hint `no_such_customer` or `no_customer`; if ambiguous clarify.
  - **report**: “aaj ka hisaab/report”, “report dikhao”, “is hafte/mahine ka report”, “7 din ka report”, “all time report” → period today/7d/month/all. Default period today.
  - **dues**: “kis kis se lena hai”, “kaun kaun baaki hai”, “dues list”, “बाकी की लिस्ट” → dues.
  - **undo**: “undo”, “pichhli entry hatao”, “galti ho gayi, wapas karo”, “last entry delete” → undo.
  - **help**: “help”, “kya bol sakta hoon”, “madad”.
  - **unknown/empty**: blank or unrelated greeting → hint empty/unknown.
  - If add credit/payment has no amount → command intent remains add_credit/payment with `hint: "missing_amount"` and `amount` undefined? Or intent clarify with hint missing_amount; choose a consistent rule and document. Ensure no mutation happens without valid positive amount.
  - New customer (no roster match): command with `customerId: null`, `customer_name` extracted from spoken name tokens (title-cased, Hindi kept as-is), hint `new_customer` maybe; do not invent a customer when text has no plausible name → hint `no_customer`.
  - Optional AI safety helper: export `AI_ALLOWED_INTENTS` and `sanitizeAiCommand(raw, roster)` that validates an object from an LLM (`intent`, `customer_name`, `amount`, `items`, `period`) — allow only add_credit/add_payment/lookup/report/dues/undo/help/unknown; positive finite amount ≤ 10,00,000; items array of short strings; period valid; resolves customer name against roster if unique; returns `{ ok, command?, hint? }`. This will be used by the AI fallback provider later.
- Export `HINTS` descriptive map if useful.

### Tests — `tests/unit/intent.test.js`
Cover at least:
- number words (paanch sau, dedh sau, dhai sau, do hazaar paanch sau, 1,200, ₹350, Devanagari digits, word+digit combos)
- credit examples (Latin + Devanagari) with amount/items/customer matched/new/hints
- payment examples
- lookup/balance, report periods, dues, undo, help, empty/gibberish
- two customers refusal, missing amount/no customer
- nickname overlap ambiguity + note disambiguation + longer alias preference
- `sanitizeAiCommand` acceptance/rejection cases.

Run `npm test` + `npm run check`, fix failures. Final message: summarize exported APIs, notable normalization/matching decisions, test count/pass, and what the UI should call next.
