import { getKey } from '../settings.js';
import browser from './browser.js';
import { groq, openai } from './openai-compatible.js';
import gemini from './gemini.js';
import opencode from './opencode.js';

export const PROVIDERS = [browser, groq, gemini, openai, opencode];

export function getProvider(id) {
  const key = String(id ?? '').trim();
  if (!key) return null;
  return PROVIDERS.find((provider) => provider.id === key) || null;
}

export function providersWith(capability) {
  if (!capability) return [];
  return PROVIDERS.filter((provider) => Array.isArray(provider.capabilities) && provider.capabilities.includes(capability));
}

export function cloudProviders() {
  return PROVIDERS.filter((provider) => provider.id !== 'browser' && provider.needsKey !== false);
}

function keyFor(settings, provider) {
  if (!provider || provider.needsKey === false) return '';
  return getKey(settings, provider.id);
}

export function resolveSttProvider(settings = {}) {
  const wanted = getProvider(settings?.stt) || browser;
  const provider = wanted && wanted.capabilities.includes('stt') ? wanted : browser;
  if (provider.id === 'browser') {
    return { provider: browser, key: '', fallbackFrom: null };
  }
  const key = keyFor(settings, provider);
  if (provider.needsKey && !key) {
    return { provider: browser, key: '', fallbackFrom: provider };
  }
  return { provider, key, fallbackFrom: null };
}

export function resolveIntentProvider(settings = {}) {
  const wantedId = String(settings?.intent ?? '').trim();
  if (!wantedId || wantedId === 'off') return null;
  const provider = getProvider(wantedId);
  if (!provider || !provider.capabilities.includes('intent')) return null;
  if (provider.needsKey && !getKey(settings, provider.id)) return null;
  return provider;
}

export function intentProviderChain(settings = {}) {
  const wantedId = String(settings?.intent ?? '').trim();
  if (!wantedId || wantedId === 'off') return [];
  const out = [];
  const chosen = resolveIntentProvider(settings);
  if (chosen) out.push(chosen);
  for (const provider of providersWith('intent')) {
    if (provider === chosen) continue;
    if (provider.needsKey && !getKey(settings, provider.id)) continue;
    out.push(provider);
  }
  return out;
}

export { browser, groq, gemini, openai, opencode };
