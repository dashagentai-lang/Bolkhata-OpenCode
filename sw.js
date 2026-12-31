const CACHE_NAME = 'bol-khata-oc-v5';

const APP_SHELL = [
  './',
  './index.html',
  './styles/tokens.css',
  './styles/app.css',
  './app/main.js',
  './app/icons.js',
  './app/appearance.js',
  './app/state.js',
  './app/decide.js',
  './app/ui-data.js',
  './app/voice.js',
  './app/downloads.js',
  './lib/i18n.js',
  './lib/settings.js',
  './lib/autosetup.js',
  './lib/format.js',
  './lib/phone.js',
  './lib/report.js',
  './lib/bankreport.js',
  './lib/ledgerScan.js',
  './lib/auth.js',
  './lib/intent/normalize.js',
  './lib/intent/resolve.js',
  './lib/db/repository.js',
  './lib/providers/http.js',
  './lib/providers/prompts.js',
  './lib/providers/browser.js',
  './lib/providers/openai-compatible.js',
  './lib/providers/gemini.js',
  './lib/providers/opencode.js',
  './lib/providers/index.js',
  './lib/speech/speak.js',
  './lib/speech/recognize.js',
  './lib/speech/recorder.js',
  './manifest.webmanifest',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('bol-khata-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match(request, { ignoreSearch: true })
        .then((cached) => cached
          || fetch(request)
            .then((response) => {
              if (response && response.ok) {
                const copy = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
              }
              return response;
            })
            .catch(() => caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: false })
      .then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => caches.match('./index.html'));
      })
  );
});
