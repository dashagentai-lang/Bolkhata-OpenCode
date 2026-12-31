Continue **BolKhata OpenCode** from this directory. Inspect all existing modules first; do not read or copy other projects on this machine. Vanilla ES modules only, no dependencies/build step.

## Milestone 5 — Voice input, speech output, BYOK AI providers (incl. OpenCode Go) and Voice & AI settings

Implement real voice entries + optional cloud speech/AI with the user's own keys, keeping the offline browser engine free and default. Work cleanly with the existing `app/main.js`, `app/state.js`, `lib/intent/*`, `lib/i18n.js`, settings UI and design system.

### Settings module — `lib/settings.js`
- localStorage key `bol-khata-oc:settings`. Shape:
  ```
  { version:1, stt:"browser", intent:"off", automation:"manual", reportPhone:"", opencodeBase:"", keys:{providerId:string}, models:{providerId:{stt?,intent?}} }
  ```
- Load defaults, tolerate missing/corrupt data. Migrate existing `bol-khata-oc:automation` if present (keep backwards compatibility; remove legacy key only if safe or ignore).
- Exports: `defaultSettings()`, `loadSettings()`, `saveSettings(settings)`, `getKey(settings, providerId)`, `getModel(settings, provider, capability)`, `maskKey(key)` e.g. `gsk_…3456`.
- Refactor `app/main.js` automation/language/theme handling to use this settings object where appropriate; keep language (`bol-khata-oc:lang`), sort, theme (`bol-khata:theme`) working; ensure all existing tests pass.

### Providers — `lib/providers/`
- **http.js**: `ProviderError(code, detail)` (code: no_key, bad_key, quota, timeout, network, bad_response, model_missing, server), `requestJson(url, {method,headers,body,signal,timeoutMs})` mapping HTTP 401/403→bad_key, 429→quota, 404→model_missing (or bad_response for non-model endpoints; acceptable), 5xx→server, Abort/Timeout→timeout, fetch failure→network; `parseJsonText(text)` tolerant of fenced ```json blocks; `blobToBase64(blob)` (FileReader browser + arrayBuffer fallback for Node tests).
- **prompts.js**: `TRANSCRIBE_INSTRUCTION` (Hindi/Hinglish/English shop speech; return only words; never translate; numbers digits; keep names), `transcriptionPrompt(names)` (include known customer nicknames/names), `intentInstruction(names)` (return strict JSON for intents add_credit/add_payment/lookup/report/dues/undo/help/unknown with customer_name/amount/items/period; examples; no extra text).
- **openai-compatible.js**: factory for Groq (`id:"groq"`, label "Groq", keyPrefix `gsk_`, keyUrl `https://console.groq.com/keys`, base `https://api.groq.com/openai/v1`, models stt `whisper-large-v3`, intent `openai/gpt-oss-120b`, audioFormat "webm") and OpenAI (`id:"openai"`, label "OpenAI", keyPrefix `sk-`, keyUrl `https://platform.openai.com/api-keys`, base `https://api.openai.com/v1`, models stt `gpt-4o-mini-transcribe`, intent `gpt-4o-mini`, audioFormat "webm"`). Implement:
  - `test(key)` → GET /models; returns `{ok:true, models:[ids]}`.
  - `transcribe(audioBlob, {key, model, prompt, language, signal})` → POST /audio/transcriptions multipart form (file "audio" filename from blob type, model, prompt, language, response_format json); parse `text`; throw ProviderError.
  - `parseIntent(transcript, {key, model, names, signal, timeoutMs})` → POST /chat/completions JSON with system+user, `response_format:{type:"json_object"}`, temperature 0; parseJsonText.
  - capabilities ["stt","intent"], sttLabel / intentLabel, needsKey true, note.
- **gemini.js**: provider `id:"gemini"`, label "Google Gemini", keyPrefix `AIza`, keyUrl `https://aistudio.google.com/apikey`, base `https://generativelanguage.googleapis.com/v1beta`, models stt `gemini-3.5-flash-lite`, intent `gemini-3.5-flash-lite`, audioFormat "wav", capabilities ["stt","intent"], needsKey true. `test` models list; `transcribe` generateContent with inline_data base64 WAV + text prompt; `parseIntent` generateContent with responseMimeType application/json and responseSchema for the strict intent fields; parseJsonText content.
- **opencode.js**: provider `id:"opencode"`, label "OpenCode Go", sttLabel "OpenCode (Gemini 4 Argon audio)", intentLabel "OpenCode (DeepSeek V4.1 Flash)", keyPrefix none (proxy accepts any non-empty value; real key optional), keyUrl `https://opencode.ai/console`, capabilities ["stt","intent"], needsKey true, models `{stt:"gemini-4-argon", intent:"deepseek-v4.1-flash"}`, audioFormat "wav". Local proxy base default `http://127.0.0.1:8787/v1`; `opencodeBase(settings/override)` resolves explicit setting → default; stable `x-opencode-session: ses_…` header; headers include Authorization Bearer key if present.
  - `test` GET `${base}/models`;
  - `transcribe` POST `${base}/chat/completions` with messages user content `[{type:"text",text:...Transcribe...},{type:"input_audio",input_audio:{data:base64,format:"wav"}}]`, model gemini-4-argon, temperature 0, max_tokens 400; take choices[0].message.content, strip quotes; throw bad_response if missing.
  - `parseIntent` POST `${base}/chat/completions` model deepseek-v4.1-flash, `reasoning_effort:"low"`, max_tokens 1200, `response_format:{type:"json_object"}`, system intentInstruction(names), user transcript; parseJsonText.
  - **OpenCode has no TTS/audio-output model**: spoken replies stay browser speechSynthesis.
- **browser.js**: keyless browser recognizer descriptor (`id:"browser"`, label "Browser voice", capabilities ["stt"], needsKey false, free).
- **index.js**: `PROVIDERS = [browser, groq, gemini, openai, opencode]`; `getProvider(id)`, `providersWith(cap)`, `cloudProviders()`; `resolveSttProvider(settings)` → chosen or fallback to browser with `{provider, fallbackFrom}` when key missing; `resolveIntentProvider(settings)` → provider or null when off/keyless; `intentProviderChain(settings)` → chosen + other intent-capable keyed providers as fallback.

### Local OpenCode proxy — `scripts/opencode-proxy.mjs` + package script
- Zero-dependency Node proxy for browser CORS (OpenCode API sends no CORS headers) and `x-opencode-session`, listening `127.0.0.1:${OPENCODE_PROXY_PORT||8787}`.
- Key loaded from `OPENCODE_API_KEY` env or `~/.config/bolkhata-og/keys.env` (`OPENCODE_API_KEY=...`), never committed/printed. Upstream `https://opencode.ai/inference/go/openai/v1`.
- Routes: `GET /health` → `{ok:true, upstream, hasKey, session}`; `GET /v1/models`; `POST /v1/chat/completions` (read JSON, force non-stream, inject Authorization + x-opencode-session + browser-ish User-Agent, forward to upstream, copy status/content-type, all responses CORS `Access-Control-Allow-Origin:*` + allow headers Authorization, Content-Type, x-opencode-session, handle OPTIONS 204). Limits body 30MB; timeouts; helpful JSON errors.
- Add `"opencode-proxy": "node scripts/opencode-proxy.mjs"` to package.json; document in README.

### Speech — `lib/speech/`
- `speak.js`: `initVoices()`, `speak(text, {lang})`, `cancelSpeech()`; uses `window.speechSynthesis`; selects hi-IN voice for hi, en-IN/en for en, fallback default; cancels previous; resolves promise on end/error; no-op safely when unsupported; keep short.
- `recognize.js`: wrapper around browser SpeechRecognition/webkitSpeechRecognition: `browserSttSupport()` → `{available, reason?}`, `startBrowserRecognition({lang,onInterim,onFinal,onError,onEnd})` returning `{stop, abort}`; continuous=false, interimResults=true, maxAlternatives=1; map errors not-allowed/audio-capture/no-speech/network/aborted; ensure onFinal with final transcript; clean up; do not leak.
- `recorder.js`: cloud recording with MediaRecorder/getUserMedia: `recorderSupport()`, `startRecording({onLevel,onSilence,silenceMs})` returns `{stop()->Promise<Blob>, cancel(), durationMs}`; pick mime; level meter via AudioContext analyser; stop cleans tracks; `toWav(blob, sampleRate=16000)` converts decoded audio to 16kHz mono 16-bit PCM WAV Blob (resample linear); handle errors safely.
- `app/voice.js`: voice controller:
  - `createVoiceController({getSettings, getLang, getNames, onTranscript, onError, onState, onLevel, onInterim, onReady})` with `begin(mode)` / `end()` / `cancel()` / `engineInfo()` / `isRecording()` / `isAvailable()`; hold-to-talk and tap modes; prevent re-entry; max hold/tap durations (15s/12s); on release finalize; for browser provider use recognize.js; for cloud provider record with recorder.js (audioFormat wav providers convert with toWav), call provider.transcribe with prompt/names/language, map errors; call `onTranscript(text,{engine})`; if no key → fallback browser and report `fallbackFrom`.
  - Handle permission denial, no speech, tiny recording, provider timeout; cancellation on Escape/backdrop/tab blur; clean state.

### AI fallback understanding in `app/main.js`
- After rule engine `resolveTurn`: consult AI only when useful — do NOT override clear rejections `two_customers`, `invalid_amount`, `empty`; consult on `unknown` / hints like missing_amount/no_customer when intent provider available with key. Use `intentProviderChain(settings)`, `provider.parseIntent(transcript,{key,model,names,timeoutMs:6000,base:settings.opencodeBase})`, then `sanitizeAiCommand(raw, roster())`; if valid `ok`, process the resulting command through the same decision/confirmation flow (mark source); if AI fails, quietly fall back to rules answer/notice. Limit timeout; show maybe status hint “AI” in sourced? no need; ensure no AI call in free/off mode.
- `app/main.js` exports/uses voice controller: Mic FAB pointerdown/up (mouse + touch + keyboard Space/Enter hold using keydown/keyup or click to toggle in tap mode); listening overlay with interim transcript and cancel; FAB states (.is-listening/.is-processing), disabled during busy; status pill shows actual resolved engine (browser/openai/groq/gemini/opencode label) + AI provider label or off + mode; if selected cloud STT lacks key → browser fallback notice once; if browser STT unsupported → clear notice with Settings hint.
- Success sheet **Listen** speaks bilingual confirmation via `speak.js`; Reports Listen speaks report summary; cancel speech when closing.

### Settings UI — Voice & AI (full page inside `#screen-settings` subpage `voice`)
- Mode tabs/cards: **Free** (browser STT + AI off), **Smart** (one cloud provider for both STT + AI), **Custom** (separate speech engine + AI understanding; models optional).
- Cloud provider cards (Groq, Gemini, OpenAI, OpenCode Go): label, key input (password with show/hide), Save & test button (calls `provider.test(key)`; on success save key and pick preferred model(s), show `✓ Key works · N models` and selected model names; on failure show error), Clear button, key hint link; OpenCode Go also shows **Proxy URL** input default `http://127.0.0.1:8787/v1` with help to run `npm run opencode-proxy`.
- Selecting Free/Smart/Custom persists settings (`stt`/`intent`), updates status pill; Smart pick chooses provider with key; Custom selects show all capable providers (and `off` for AI, `browser`/cloud for speech). Show current mode & models; keep bilingual strings added to `lib/i18n.js` (hi/en parity test must pass).
- Keep Automation/Appearance/Language/Backup working; update Settings root rows to include Voice & AI subpage and keep placeholders for Login & security / Reports settings.

### Tests & verification
- Add unit tests: settings defaults/migration/key masking/model resolution; provider chains & fallbacks; `opencode` test/transcribe/parseIntent via mocked fetch (headers, base URL, session, audio body, model, JSON mode, base override); openai/gemini parsing mocked; `parseJsonText`; `recorder.toWav`? (skip audio ctx in Node; test header helper if factored); voice/browser helpers pure if any.
- `npm test` all pass (existing 85 + new). `npm run check` pass.
- Headless smoke via `scripts/serve.mjs`: (1) plain typed flow still works; (2) inject a scripted `SpeechRecognition` mock before load to simulate hold-to-talk `"Sita ko 75 udhaar"` with browser engine → confirm sheet → save → total/₹75/customer; (3) mock provider network for OpenCode? at least verify Settings → Voice & AI renders OpenCode card + proxy URL and saving mode updates status pill; no console errors. Stop server.
- Final message: summarize voice/AI architecture, provider list, OpenCode proxy usage, tests + smoke results, and what’s left (bank PDF/CSV, paper scan, voice guard, typing fallback, login/lock, Android APK).
