/**
 * Lucca Academy — access codes Worker
 * ===================================
 *
 * Three jobs:
 *   POST /redeem   { code, device }   -> { token, seats, used, remaining }
 *   POST /verify   { token, device }  -> { valid, seats, used, remaining }
 *   /admin/*       (X-Admin-Key)      -> create / list / revoke / reset codes
 *
 * The code is checked here, on the server. The page only ever sees a signed
 * token that says "this device redeemed this code".
 *
 * ---------------------------------------------------------------------------
 * THE HONEST LIMITS — read this before trusting the gate with real money
 * ---------------------------------------------------------------------------
 * 1. The paid lessons still ship inside data/curriculum.js, because the site is
 *    static on GitHub Pages. Anyone who opens the page source (or the repo) can
 *    read every paid lesson without a code. This Worker controls what the
 *    *interface* opens, how many devices a code may use, and lets you revoke a
 *    code. It stops casual sharing between friends. It does not stop a
 *    determined person, and it cannot: real protection would mean serving the
 *    paid lesson text from behind this Worker instead of bundling it with the
 *    page.
 * 2. Codes live in Workers KV, which has no atomic compare-and-swap. Two
 *    devices redeeming the last seat in the same second can both get in. For
 *    hand-sold codes at this scale that has never mattered; it is not a bank.
 * 3. The device id is made by the page and kept in localStorage plus a cookie.
 *    A customer who clears both takes a second seat. Seats are a fair-use
 *    limit, not DRM.
 */

const CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const DEVICE_RE = /^[A-Za-z0-9_-]{8,64}$/;
// No I, L, O, 0 or 1 — a code gets read over the phone and typed by hand.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

class HttpError extends Error {
  constructor(status, code, extra) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra || {};
  }
}

function json(data, status = 200, cors = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...cors,
    },
  });
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(str) {
  const pad = str.length % 4 ? '='.repeat(4 - (str.length % 4)) : '';
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signToken(env, payload) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await hmacKey(env.TOKEN_SECRET);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  return body + '.' + b64url(sig);
}

async function verifyToken(env, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  let sig;
  try {
    sig = unb64url(parts[1]);
  } catch (e) {
    return null;
  }
  const key = await hmacKey(env.TOKEN_SECRET);
  const ok = await crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode(parts[0]));
  if (!ok) return null;
  try {
    return JSON.parse(new TextDecoder().decode(unb64url(parts[0])));
  } catch (e) {
    return null;
  }
}

async function readJson(request, limit = 4096) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > limit) throw new HttpError(413, 'body_too_large');
  const text = await request.text();
  if (text.length > limit) throw new HttpError(413, 'body_too_large');
  try {
    return JSON.parse(text || '{}');
  } catch (e) {
    throw new HttpError(400, 'bad_json');
  }
}

function normalizeCode(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== 12) return null;
  const code = cleaned.slice(0, 4) + '-' + cleaned.slice(4, 8) + '-' + cleaned.slice(8, 12);
  return CODE_RE.test(code) ? code : null;
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return [chars.slice(0, 4).join(''), chars.slice(4, 8).join(''), chars.slice(8, 12).join('')].join('-');
}

function keyOf(code) {
  return 'code:' + code;
}

async function getRecord(env, code) {
  if (!env.ACCESS_KV) throw new HttpError(500, 'kv_not_bound');
  return env.ACCESS_KV.get(keyOf(code), 'json');
}

async function putRecord(env, code, rec) {
  await env.ACCESS_KV.put(keyOf(code), JSON.stringify(rec));
}

function publicView(code, rec) {
  const used = Array.isArray(rec.used) ? rec.used : [];
  return {
    code,
    seats: rec.seats,
    used: used.length,
    remaining: Math.max(0, rec.seats - used.length),
    note: rec.note || '',
    active: rec.active !== false,
    createdAt: rec.createdAt || null,
    lastUsedAt: rec.lastUsedAt || null,
  };
}

function adminOk(request, env) {
  const want = String(env.ADMIN_SECRET || '');
  const got = request.headers.get('X-Admin-Key') || '';
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

async function handleRedeem(request, env, cors) {
  const body = await readJson(request);
  const code = normalizeCode(body.code);
  const device = String(body.device || '');
  if (!code) throw new HttpError(400, 'bad_code_format');
  if (!DEVICE_RE.test(device)) throw new HttpError(400, 'bad_device');

  const rec = await getRecord(env, code);
  if (!rec) throw new HttpError(404, 'code_not_found');
  if (rec.active === false) throw new HttpError(403, 'code_revoked');

  let used = Array.isArray(rec.used) ? rec.used.slice() : [];
  if (!used.includes(device)) {
    if (used.length >= rec.seats) {
      throw new HttpError(409, 'seats_full', { seats: rec.seats, used: used.length });
    }
    used = used.concat(device);
    rec.used = used;
    rec.lastUsedAt = new Date().toISOString();
    await putRecord(env, code, rec);
  }

  const token = await signToken(env, { c: code, d: device, s: rec.seats, i: Date.now() });
  return json(
    {
      ok: true,
      token,
      code,
      seats: rec.seats,
      used: used.length,
      remaining: Math.max(0, rec.seats - used.length),
    },
    200,
    cors
  );
}

async function handleVerify(request, env, cors) {
  const body = await readJson(request);
  const device = String(body.device || '');
  if (!DEVICE_RE.test(device)) throw new HttpError(400, 'bad_device');

  const payload = await verifyToken(env, body.token);
  if (!payload) throw new HttpError(401, 'bad_token');
  if (payload.d !== device) throw new HttpError(401, 'wrong_device');

  const rec = await getRecord(env, payload.c);
  if (!rec) throw new HttpError(401, 'code_not_found');
  if (rec.active === false) throw new HttpError(401, 'code_revoked');
  const used = Array.isArray(rec.used) ? rec.used : [];
  if (!used.includes(device)) throw new HttpError(401, 'seat_gone');

  return json(
    {
      valid: true,
      code: payload.c,
      seats: rec.seats,
      used: used.length,
      remaining: Math.max(0, rec.seats - used.length),
    },
    200,
    cors
  );
}

async function handleAdmin(request, url, env, cors) {
  if (!adminOk(request, env)) throw new HttpError(401, 'unauthorized');
  const path = url.pathname;

  if (path === '/admin/codes' && request.method === 'GET') {
    const list = await env.ACCESS_KV.list({ prefix: 'code:', limit: 1000 });
    const rows = [];
    for (const k of list.keys) {
      const rec = await env.ACCESS_KV.get(k.name, 'json');
      if (rec) rows.push(publicView(k.name.slice(5), rec));
    }
    rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return json({ ok: true, codes: rows, truncated: !list.list_complete }, 200, cors);
  }

  if (path === '/admin/codes' && request.method === 'POST') {
    const body = await readJson(request);
    const seats = Math.round(Number(body.seats));
    const count = Math.min(Math.max(Math.round(Number(body.count) || 1), 1), 20);
    if (!Number.isFinite(seats) || seats < 1 || seats > 50) throw new HttpError(400, 'bad_seats');
    const note = String(body.note || '').slice(0, 80);
    const made = [];
    for (let i = 0; i < count; i++) {
      let code = newCode();
      // Practically impossible, but a collision would silently share a code.
      let guard = 0;
      while (await env.ACCESS_KV.get(keyOf(code)) && guard++ < 5) code = newCode();
      const rec = {
        seats,
        note,
        active: true,
        used: [],
        createdAt: new Date().toISOString(),
      };
      await putRecord(env, code, rec);
      made.push({ code, seats, note });
    }
    return json({ ok: true, created: made }, 200, cors);
  }

  if (path === '/admin/codes/revoke' && request.method === 'POST') {
    const body = await readJson(request);
    const code = normalizeCode(body.code);
    if (!code) throw new HttpError(400, 'bad_code_format');
    const rec = await getRecord(env, code);
    if (!rec) throw new HttpError(404, 'code_not_found');
    rec.active = false;
    await putRecord(env, code, rec);
    return json({ ok: true, code, active: false }, 200, cors);
  }

  if (path === '/admin/codes/reset' && request.method === 'POST') {
    const body = await readJson(request);
    const code = normalizeCode(body.code);
    if (!code) throw new HttpError(400, 'bad_code_format');
    const rec = await getRecord(env, code);
    if (!rec) throw new HttpError(404, 'code_not_found');
    rec.used = [];
    await putRecord(env, code, rec);
    return json({ ok: true, code, used: 0 }, 200, cors);
  }

  throw new HttpError(404, 'not_found');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === '/health') return json({ ok: true, service: 'lucca-access' }, 200, cors);
      if (url.pathname === '/redeem' && request.method === 'POST') return await handleRedeem(request, env, cors);
      if (url.pathname === '/verify' && request.method === 'POST') return await handleVerify(request, env, cors);
      if (url.pathname.startsWith('/admin/')) return await handleAdmin(request, url, env, cors);
      return json({ error: 'not_found' }, 404, cors);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: err.code, ...err.extra }, err.status, cors);
      }
      return json({ error: 'server_error' }, 500, cors);
    }
  },
};
