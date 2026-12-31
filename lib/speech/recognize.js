function recognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function browserSttSupport() {
  const Ctor = recognitionCtor();
  if (Ctor) return { available: true };
  return { available: false, reason: 'unsupported' };
}

function mapErrorCode(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'not-allowed';
    case 'audio-capture':
      return 'audio-capture';
    case 'no-speech':
      return 'no-speech';
    case 'network':
      return 'network';
    case 'aborted':
      return 'aborted';
    default:
      return code || 'unknown';
  }
}

export function startBrowserRecognition({
  lang = 'hi',
  onInterim,
  onFinal,
  onError,
  onEnd
} = {}) {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    try {
      if (typeof onError === 'function') onError({ code: 'unsupported', detail: 'SpeechRecognition unavailable' });
      if (typeof onEnd === 'function') onEnd();
    } catch {
      /* ignore */
    }
    return { stop() {}, abort() {} };
  }

  let rec = null;
  try {
    rec = new Ctor();
  } catch {
    try {
      if (typeof onError === 'function') onError({ code: 'unsupported', detail: 'SpeechRecognition failed' });
      if (typeof onEnd === 'function') onEnd();
    } catch {
      /* ignore */
    }
    return { stop() {}, abort() {} };
  }

  let finalized = false;
  let finalText = '';
  let interimText = '';
  let fallbackTimer = null;

  try {
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
  } catch {
    /* ignore unsupported property assignment */
  }

  const clearFallback = () => {
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const cleanup = () => {
    clearFallback();
    if (!rec) return;
    try {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.onstart = null;
      rec.onaudiostart = null;
      rec.onspeechend = null;
      rec.onnomatch = null;
    } catch {
      /* ignore */
    }
  };

  const finalize = (errorCode = '') => {
    if (finalized) return;
    finalized = true;
    const text = finalText.trim() || interimText.trim();
    cleanup();
    try {
      if (errorCode && typeof onError === 'function') {
        onError({ code: mapErrorCode(errorCode), detail: errorCode });
      } else if (text && typeof onFinal === 'function') {
        onFinal(text);
      }
      if (typeof onEnd === 'function') onEnd();
    } catch {
      /* callback failures must not leak */
    }
  };

  rec.onresult = (event) => {
    if (finalized) return;
    const results = event?.results;
    if (!results) return;
    const start = Number.isFinite(event.resultIndex) ? event.resultIndex : 0;
    let finalChunk = '';
    let interimChunk = '';
    for (let i = start; i < results.length; i += 1) {
      const result = results[i];
      const alt = result?.[0] || result;
      const transcript = String(alt?.transcript ?? '');
      if (result?.isFinal) finalChunk += transcript;
      else interimChunk += transcript;
    }
    if (finalChunk.trim()) {
      finalText = `${finalText} ${finalChunk}`.trim();
    }
    if (interimChunk.trim()) {
      interimText = interimChunk.trim();
    }
    try {
      if ((interimChunk.trim() || finalChunk.trim()) && typeof onInterim === 'function') {
        onInterim(interimChunk.trim() || finalChunk.trim());
      }
    } catch {
      /* ignore */
    }
  };

  rec.onerror = (event) => {
    if (finalized) return;
    const code = event?.error || 'unknown';
    if (code === 'aborted') {
      finalize('aborted');
      return;
    }
    finalize(code);
  };

  rec.onend = () => {
    if (finalized) return;
    finalize('');
  };

  try {
    rec.start();
  } catch {
    finalize('unknown');
  }

  return {
    stop() {
      if (finalized || !rec) return;
      try {
        rec.stop();
      } catch {
        finalize('');
        return;
      }
      if (!fallbackTimer) {
        fallbackTimer = setTimeout(() => finalize(''), 1600);
      }
    },
    abort() {
      if (finalized || !rec) return;
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
      finalize('aborted');
    }
  };
}
