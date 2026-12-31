export class ProviderError extends Error {
  constructor(code, detail = '') {
    const message = detail ? `${code}: ${detail}` : String(code);
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.detail = detail;
  }
}

function timeoutError(detail = 'request timed out') {
  return new ProviderError('timeout', detail);
}

function mapStatus(status, text) {
  const detail = String(text ?? '').slice(0, 300);
  if (status === 401 || status === 403) return new ProviderError('bad_key', detail || `HTTP ${status}`);
  if (status === 429) return new ProviderError('quota', detail || 'rate limited');
  if (status === 404) return new ProviderError('model_missing', detail || 'not found');
  if (status >= 500) return new ProviderError('server', detail || `HTTP ${status}`);
  return new ProviderError('bad_response', detail || `HTTP ${status}`);
}

export async function requestJson(url, {
  method = 'GET',
  headers = {},
  body,
  signal,
  timeoutMs = 30000
} = {}) {
  const controller = new AbortController();
  let timedOut = false;
  let timer = null;

  const onAbort = () => {
    try {
      controller.abort();
    } catch {
      /* ignore */
    }
  };

  if (signal) {
    if (signal.aborted) onAbort();
    else if (typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      onAbort();
    }, timeoutMs);
  }

  try {
    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body,
        signal: controller.signal
      });
    } catch (error) {
      if (timedOut || controller.signal.aborted || error?.name === 'AbortError') {
        throw timeoutError(error?.message || 'request timed out');
      }
      throw new ProviderError('network', error?.message || 'network request failed');
    }

    let text = '';
    try {
      text = await response.text();
    } catch (error) {
      if (timedOut || controller.signal.aborted || error?.name === 'AbortError') {
        throw timeoutError(error?.message || 'request timed out');
      }
      throw new ProviderError('network', error?.message || 'could not read response');
    }

    if (!response.ok) {
      throw mapStatus(response.status, text);
    }

    if (!String(text).trim()) {
      throw new ProviderError('bad_response', 'empty response');
    }

    try {
      return JSON.parse(text);
    } catch {
      throw new ProviderError('bad_response', 'response was not valid JSON');
    }
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && typeof signal.removeEventListener === 'function') {
      signal.removeEventListener('abort', onAbort);
    }
  }
}

export function parseJsonText(text) {
  if (text && typeof text === 'object') return text;
  const raw = String(text ?? '').trim();
  if (!raw) throw new ProviderError('bad_response', 'empty JSON text');

  let candidate = raw;
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidate = fence[1].trim();

  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object') return parsed;
    throw new ProviderError('bad_response', 'JSON value was not an object');
  } catch (error) {
    if (error instanceof ProviderError) throw error;
  }

  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try {
      const parsed = JSON.parse(candidate.slice(first, last + 1));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      /* fall through to the error below */
    }
  }

  throw new ProviderError('bad_response', 'could not parse JSON');
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function blobToBase64(blob) {
  if (!blob) throw new ProviderError('bad_response', 'missing audio blob');

  if (typeof FileReader !== 'undefined' && typeof Blob !== 'undefined' && blob instanceof Blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new ProviderError('bad_response', 'could not read audio blob'));
      try {
        reader.readAsDataURL(blob);
      } catch (error) {
        reject(new ProviderError('bad_response', error?.message || 'could not read audio blob'));
      }
    });
  }

  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    return bytesToBase64(new Uint8Array(buffer));
  }

  throw new ProviderError('bad_response', 'blob cannot be read');
}
