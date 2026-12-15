# أكواد الاشتراك — access Worker

The Cloudflare Worker behind the paid units of أكاديمية لوكا. The page never
holds a secret; this Worker checks the code and answers with a signed token.

Live: `https://lucca-access.lucca-academy.workers.dev`
Cloudflare account: `a7m3da3wad@gmail.com` (account id `2e537e147aedd350be7f98344c3ef240`)

## Endpoints

| Method | Path | What it does |
|---|---|---|
| POST | `/redeem` | `{ code, device }` → `{ token, seats, used, remaining }`. Takes one seat for a new device. |
| POST | `/verify` | `{ token, device }` → `{ valid, seats, used, remaining }`. Checks a stored token. |
| GET | `/admin/codes` | lists every code with seats and how many devices used it (needs `X-Admin-Key`) |
| POST | `/admin/codes` | `{ seats, count, note }` → creates codes (needs `X-Admin-Key`) |
| POST | `/admin/codes/revoke` | `{ code }` → the code stops working everywhere |
| POST | `/admin/codes/reset` | `{ code }` → frees every seat (for a customer who changed phone) |
| GET | `/health` | `{ ok: true }` |

## Secrets

- `ADMIN_SECRET` — the key the admin page asks for. Without it nobody can make codes.
- `TOKEN_SECRET` — signs the tokens. Rotating it logs everyone out (they redeem again).
- `ALLOWED_ORIGINS` — a plain var, `https://lucca-cafe.github.io`.

## Making a code

**The way Ahmed does it:** open
`https://lucca-cafe.github.io/lucca-academy/admin.html`, paste the admin key
once (it stays in that browser), pick 1 seat (فردي) or 5 (مقهى), press «اعمل
كود», copy the code and send it to the buyer. The same page lists every code,
how many devices used it, and can stop a code or free its seats.

**The way a terminal does it:**

```bash
curl -s https://lucca-access.lucca-academy.workers.dev/admin/codes \
  -H "X-Admin-Key: $ADMIN_KEY" -H 'Content-Type: application/json' \
  -d '{"seats":1,"note":"Ahmed"}'
```

The key is not in this repo and never will be: it lives in the Worker as a
secret. If it is lost, Cloudflare → Workers & Pages → lucca-access → Settings →
Variables → `ADMIN_SECRET` shows where to set a new one.

## Deploying

```bash
cd worker-access
npx wrangler deploy          # CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID in the env
npx wrangler secret put ADMIN_SECRET
npx wrangler secret put TOKEN_SECRET
```

## What this does and does not protect

It decides which units the site opens, how many devices one code may use, and
lets a code be revoked. It does **not** hide the lesson text: the paid lessons
still ship inside `data/curriculum.js` on GitHub Pages, so someone who reads the
page source can read them. Stopping that would mean serving the paid lessons
from this Worker instead of bundling them. The comments at the top of
`src/index.js` say the same thing, and so does `test.mjs`.

## Tests

```bash
node worker-access/test.mjs
```

Runs the real Worker module against an in-memory KV: redemption, seat
exhaustion on the sixth device, tampered tokens, wrong device, revoke, reset,
admin auth, CORS and input hygiene.
