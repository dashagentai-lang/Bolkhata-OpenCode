let cachedVoices = [];
let listeningVoices = false;

function synth() {
  try {
    return typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
  } catch {
    return null;
  }
}

export function initVoices() {
  const engine = synth();
  if (!engine || typeof engine.getVoices !== 'function') return [];
  try {
    const voices = engine.getVoices() || [];
    if (voices.length) {
      cachedVoices = voices;
      return cachedVoices;
    }
    if (!listeningVoices && typeof engine.addEventListener === 'function') {
      listeningVoices = true;
      engine.addEventListener('voiceschanged', () => {
        try {
          cachedVoices = engine.getVoices() || [];
        } catch {
          cachedVoices = [];
        }
      }, { once: true });
    }
  } catch {
    /* voices unavailable */
  }
  return cachedVoices;
}

function normalizeLang(value) {
  return String(value || '').trim().toLowerCase().replace(/_/g, '-');
}

function pickVoice(lang) {
  const voices = cachedVoices.length ? cachedVoices : initVoices();
  if (!voices.length) return null;
  const wanted = normalizeLang(lang);
  const isEnglish = wanted.startsWith('en');
  const preferred = isEnglish
    ? ['en-in', 'en-gb', 'en-us', 'en']
    : ['hi-in', 'hi'];
  for (const tag of preferred) {
    const exact = voices.find((voice) => normalizeLang(voice.lang) === tag);
    if (exact) return exact;
  }
  for (const tag of preferred) {
    const prefix = voices.find((voice) => normalizeLang(voice.lang).startsWith(tag));
    if (prefix) return prefix;
  }
  if (isEnglish) {
    const generic = voices.find((voice) => normalizeLang(voice.lang).startsWith('en'));
    if (generic) return generic;
  }
  return voices.find((voice) => normalizeLang(voice.lang).startsWith('hi')) || voices[0] || null;
}

export function cancelSpeech() {
  const engine = synth();
  if (!engine || typeof engine.cancel !== 'function') return;
  try {
    engine.cancel();
  } catch {
    /* ignore */
  }
}

export function speak(text, { lang = 'hi' } = {}) {
  const value = String(text ?? '').trim();
  const engine = synth();
  const Utterance = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : undefined;
  if (!value || !engine || typeof engine.speak !== 'function' || typeof Utterance !== 'function') {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    try {
      cancelSpeech();
      const utterance = new Utterance(value);
      const targetLang = lang === 'en' ? 'en-IN' : 'hi-IN';
      utterance.lang = targetLang;
      utterance.rate = 1;
      utterance.pitch = 1;
      const voice = pickVoice(targetLang);
      if (voice) utterance.voice = voice;
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      engine.speak(utterance);
    } catch {
      finish(false);
    }
  });
}
