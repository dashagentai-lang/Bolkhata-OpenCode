import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const HOST = '127.0.0.1';
const PORT = Number(process.env.OPENCODE_PROXY_PORT) || 8787;
const UPSTREAM = 'https://opencode.ai/inference/go/openai/v1';
const MAX_BODY_BYTES = 30 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = Number(process.env.OPENCODE_PROXY_TIMEOUT_MS) || 120000;
const SESSION = `ses_${randomBytes(12).toString('hex')}`;
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-opencode-session',
  'Access-Control-Max-Age': '600'
};

function loadKey() {
  const envKey = String(process.env.OPENCODE_API_KEY || '').trim();
  if (envKey) return { key: envKey, source: 'env' };
  try {
    const file = path.join(homedir(), '.config', 'bolkhata-og', 'keys.env');
    const text = readFileSync(file, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const withoutExport = line.startsWith('export ') ? line.slice(7).trim() : line;
      const eq = withoutExport.indexOf('=');
      if (eq < 0) continue;
      const name = withoutExport.slice(0, eq).trim();
      if (name !== 'OPENCODE_API_KEY') continue;
      let value = withoutExport.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (value) return { key: value, source: 'file' };
    }
  } catch {
    /* file optional */
  }
  return { key: '', source: 'none' };
}

const { key: API_KEY, source: KEY_SOURCE } = loadKey();

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function errorPayload(message, type = 'proxy_error') {
  return { error: { message, type } };
}

function upstreamHeaders(extra = {}) {
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'application/json',
    'x-opencode-session': SESSION,
    ...extra
  };
  if (API_KEY) headers.Authorization = `Bearer ${API_KEY}`;
  return headers;
}

async function forward(req, res, targetUrl, { method, body, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const requestHeaders = upstreamHeaders(headers);
    const upstreamReq = {
      method,
      headers: requestHeaders,
      signal: controller.signal
    };
    if (body !== undefined) {
      upstreamReq.body = body;
      requestHeaders['Content-Type'] = requestHeaders['Content-Type'] || 'application/json';
      requestHeaders['Content-Length'] = Buffer.byteLength(body);
    }
    const upstream = await fetch(targetUrl, upstreamReq);
    const text = await upstream.text();
    const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    res.writeHead(upstream.status, {
      ...CORS_HEADERS,
      'Content-Type': contentType,
      'Content-Length': Buffer.byteLength(text),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : text);
  } catch (error) {
    if (error?.name === 'AbortError') {
      sendJson(res, 504, errorPayload('Upstream OpenCode request timed out', 'timeout'));
      return;
    }
    const hint = KEY_SOURCE === 'none'
      ? ' Set OPENCODE_API_KEY in the environment or ~/.config/bolkhata-og/keys.env.'
      : '';
    sendJson(res, 502, errorPayload(`Could not reach OpenCode upstream.${hint}`, 'upstream_error'));
  } finally {
    clearTimeout(timer);
  }
}

function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      total += chunk.length;
      if (total > limit) {
        tooLarge = true;
        reject(Object.assign(new Error('Request body too large'), { code: 'too_large' }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (error) => reject(error));
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    let url;
    try {
      url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    } catch {
      sendJson(res, 400, errorPayload('Bad request URL'));
      return;
    }
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        upstream: UPSTREAM,
        hasKey: Boolean(API_KEY),
        session: SESSION
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/v1/models') {
      await forward(req, res, `${UPSTREAM}/models`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/v1/chat/completions') {
      let raw;
      try {
        raw = await readBody(req, MAX_BODY_BYTES);
      } catch (error) {
        if (error?.code === 'too_large') {
          sendJson(res, 413, errorPayload('Request body exceeds the 30 MB limit'));
        } else {
          sendJson(res, 400, errorPayload('Could not read request body'));
        }
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(raw || '{}');
      } catch {
        sendJson(res, 400, errorPayload('Request body must be valid JSON'));
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        sendJson(res, 400, errorPayload('Request body must be a JSON object'));
        return;
      }
      parsed.stream = false;
      const body = JSON.stringify(parsed);
      await forward(req, res, `${UPSTREAM}/chat/completions`, {
        method: 'POST',
        body,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        }
      });
      return;
    }

    if (pathname === '/health' || pathname === '/v1/models' || pathname === '/v1/chat/completions') {
      sendJson(res, 405, errorPayload('Method not allowed'));
      return;
    }

    sendJson(res, 404, errorPayload('Route not found. Try /health, /v1/models or /v1/chat/completions.'));
  } catch (error) {
    if (!res.headersSent) {
      sendJson(res, 500, errorPayload(error?.message || 'Proxy error'));
    } else {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`OpenCode proxy listening on http://${HOST}:${PORT}/v1`);
  console.log(`Upstream: ${UPSTREAM}`);
  console.log(`Session: ${SESSION}`);
  console.log(`API key: ${API_KEY ? `loaded from ${KEY_SOURCE}` : 'not found (proxy will still try upstream without it)'}`);
});
