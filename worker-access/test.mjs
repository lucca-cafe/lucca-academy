/* Local test for the access Worker. No network, no Cloudflare: the same module
   the Worker runs, with an in-memory KV. Run: node worker-access/test.mjs */
import worker from './src/index.js';

const store = new Map();
const KV = {
  async get(k, type) {
    const v = store.get(k);
    if (v == null) return null;
    return type === 'json' ? JSON.parse(v) : v;
  },
  async put(k, v) {
    store.set(k, String(v));
  },
  async list({ prefix = '', limit = 1000 } = {}) {
    const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name }));
    return { keys: keys.slice(0, limit), list_complete: keys.length <= limit };
  },
};

const env = {
  ACCESS_KV: KV,
  ADMIN_SECRET: 'test-admin-secret-0123456789',
  TOKEN_SECRET: 'test-token-secret-9876543210',
  ALLOWED_ORIGINS: 'https://lucca-cafe.github.io',
};

const ADMIN = { 'X-Admin-Key': env.ADMIN_SECRET };

function call(path, body, headers = {}, method) {
  const m = method || (body === undefined ? 'GET' : 'POST');
  const req = new Request('https://lucca-access.example.workers.dev' + path, {
    method: m,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return worker.fetch(req, env);
}

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) {
    pass++;
    console.log('PASS  ' + name);
  } else {
    fail++;
    console.log('FAIL  ' + name + (detail ? '  -> ' + JSON.stringify(detail) : ''));
  }
}
const body = async (res) => ({ status: res.status, data: await res.json().catch(() => null) });

// --- health
check('health ok', (await call('/health')).status === 200);

// --- CORS
{
  const ok = await call('/health', undefined, { Origin: 'https://lucca-cafe.github.io' });
  check('CORS allows the site origin', ok.headers.get('Access-Control-Allow-Origin') === 'https://lucca-cafe.github.io');
  const bad = await call('/health', undefined, { Origin: 'https://evil.example' });
  check('CORS refuses another origin', bad.headers.get('Access-Control-Allow-Origin') === null);
  const pre = await worker.fetch(new Request('https://x/redeem', { method: 'OPTIONS', headers: { Origin: 'https://lucca-cafe.github.io' } }), env);
  check('preflight is 204 with methods', pre.status === 204 && /POST/.test(pre.headers.get('Access-Control-Allow-Methods') || ''));
}

// --- admin auth
check('admin needs the key', (await call('/admin/codes', { seats: 1 })).status === 401);
check('admin rejects a wrong key', (await call('/admin/codes', { seats: 1 }, { 'X-Admin-Key': 'nope' })).status === 401);

// --- create codes
const one = await body(await call('/admin/codes', { seats: 1, note: 'test single' }, ADMIN));
check('create 1-seat code', one.status === 200 && one.data.created.length === 1 && one.data.created[0].seats === 1, one);
const single = one.data.created[0].code;
check('code shape LUCCA style', /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(single), single);

const five = await body(await call('/admin/codes', { seats: 5, note: 'cafe', count: 1 }, ADMIN));
const cafe = five.data.created[0].code;
check('create 5-seat code', five.status === 200 && five.data.created[0].seats === 5);

check('seats above 50 refused', (await call('/admin/codes', { seats: 51 }, ADMIN)).status === 400);
check('seats 0 refused', (await call('/admin/codes', { seats: 0 }, ADMIN)).status === 400);

// --- redeem
const r1 = await body(await call('/redeem', { code: single, device: 'device-aaaaaaaa' }));
check('redeem works', r1.status === 200 && r1.data.ok && typeof r1.data.token === 'string', r1);
check('redeem reports 1/1 used', r1.data.used === 1 && r1.data.remaining === 0);
const token1 = r1.data.token;

const again = await body(await call('/redeem', { code: single.toLowerCase().replace(/-/g, ' '), device: 'device-aaaaaaaa' }));
check('same device does not take a second seat', again.status === 200 && again.data.used === 1, again);

const second = await body(await call('/redeem', { code: single, device: 'device-bbbbbbbb' }));
check('second device on a 1-seat code is refused', second.status === 409 && second.data.error === 'seats_full', second);

// --- verify
const v1 = await body(await call('/verify', { token: token1, device: 'device-aaaaaaaa' }));
check('verify accepts a real token', v1.status === 200 && v1.data.valid === true, v1);
const v2 = await body(await call('/verify', { token: token1, device: 'device-bbbbbbbb' }));
check('verify refuses the token on another device', v2.status === 401 && v2.data.error === 'wrong_device', v2);
const forged = token1.slice(0, -4) + 'AAAA';
check('verify refuses a tampered token', (await call('/verify', { token: forged, device: 'device-aaaaaaaa' })).status === 401);
check('verify refuses junk', (await call('/verify', { token: 'hello.world', device: 'device-aaaaaaaa' })).status === 401);
check('verify refuses a missing token', (await call('/verify', { device: 'device-aaaaaaaa' })).status === 401);

// --- 5 seats then exhaustion
const devices = ['dev-11111111', 'dev-22222222', 'dev-33333333', 'dev-44444444', 'dev-55555555'];
const results = [];
const tokens = [];
for (const d of devices) {
  const r = await body(await call('/redeem', { code: cafe, device: d }));
  results.push(r.status);
  tokens.push(r.data.token);
}
check('5 devices all fit a 5-seat code', results.every((s) => s === 200), results);
const sixth = await body(await call('/redeem', { code: cafe, device: 'dev-66666666' }));
check('the 6th device is refused', sixth.status === 409 && sixth.data.used === 5, sixth);

// --- revoke and reset
check('revoke needs the key', (await call('/admin/codes/revoke', { code: cafe })).status === 401);
const rev = await body(await call('/admin/codes/revoke', { code: cafe }, ADMIN));
check('revoke works', rev.status === 200 && rev.data.active === false, rev);
const afterRevoke = await body(await call('/verify', { token: tokens[0], device: 'dev-11111111' }));
check('a revoked code stops working (verify)', afterRevoke.status === 401 && afterRevoke.data.error === 'code_revoked', afterRevoke);
const redeemRevoked = await body(await call('/redeem', { code: cafe, device: 'dev-77777777' }));
check('a revoked code stops working (redeem)', redeemRevoked.status === 403 && redeemRevoked.data.error === 'code_revoked', redeemRevoked);
const reset = await body(await call('/admin/codes/reset', { code: cafe }, ADMIN));
check('reset frees the seats', reset.status === 200 && reset.data.used === 0, reset);

// --- input hygiene
check('unknown code is 404', (await call('/redeem', { code: 'ZZZZ-ZZZZ-ZZZZ', device: 'dev-11111111' })).status === 404);
check('short code is 400', (await call('/redeem', { code: 'ABC', device: 'dev-11111111' })).status === 400);
check('missing device is 400', (await call('/redeem', { code: single })).status === 400);
check('bad json is 400', (await worker.fetch(new Request('https://x/redeem', { method: 'POST', body: '{oops' }), env)).status === 400);

// --- admin list
const list = await body(await call('/admin/codes', undefined, ADMIN));
check('admin list returns the codes with counts', list.status === 200 && list.data.codes.length >= 2 && list.data.codes.every((c) => typeof c.used === 'number'), list.data && list.data.codes);

// --- no secret in the token
check('token carries no secret material', !token1.includes(env.TOKEN_SECRET) && token1.split('.').length === 2);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
