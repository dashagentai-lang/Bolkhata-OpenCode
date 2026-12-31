export function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let binary = '';
  const step = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += step) {
    const slice = bytes.subarray(offset, offset + step);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  if (typeof btoa === 'function') return btoa(binary);
  if (typeof Buffer !== 'undefined') return Buffer.from(binary, 'binary').toString('base64');
  throw new Error('base64_unavailable');
}

export function bridgeSaveText(name, mime, text, bridge = globalThis.AndroidBridge) {
  if (!bridge || typeof bridge.saveText !== 'function') return false;
  try {
    bridge.saveText(String(name), String(mime), utf8ToBase64(text));
    return true;
  } catch {
    return false;
  }
}

function browserDownload(text, filename, mime) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

export function downloadTextFile(text, filename, mime, {
  bridge = globalThis.AndroidBridge,
  fallback = browserDownload
} = {}) {
  if (bridgeSaveText(filename, mime, text, bridge)) return 'bridge';
  try {
    return fallback(String(text ?? ''), filename, mime) ? 'blob' : 'none';
  } catch {
    return 'none';
  }
}
