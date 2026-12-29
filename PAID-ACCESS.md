# Paid access — parked, not live

Everything in this branch is built and tested but **switched off on `main`**:
the Academy is free and works exactly as before. Nothing here runs until the
site on `main` loads `data/access-config.js` and `assets/access.js`.

## What the branch adds

| Path | What it is |
|---|---|
| `data/access-config.js` | prices, InstaPay / Vodafone Cash / WhatsApp numbers, and which parts are free |
| `assets/access.js` | code entry, the subscribe page, the device token kept in localStorage |
| `admin.html`, `assets/admin.js` | the page Ahmed uses to make codes (needs the admin key) |
| `worker-access/` | the Cloudflare Worker that checks codes, with tests (`node worker-access/test.mjs`) |
| edits to `assets/app.js`, `assets/app.css`, `index.html`, `README.md` | the gate, the subscribe page, the fifth tab |

Free in that build: unit A1 in full, M1-0 (first espresso-masterclass lesson),
and the glossary. Everything else needs a code. One code = 1 seat (فردي) or
5 seats (مقهى); a seat is one device.

## Already deployed (still there, dormant)

- Worker: `https://lucca-access.lucca-academy.workers.dev` on the Cloudflare
  account `a7m3da3wad@gmail.com` (KV namespace `lucca-access-codes`, secrets
  `ADMIN_SECRET` and `TOKEN_SECRET` set, CORS locked to the GitHub Pages
  origin). It does nothing while no page calls it, and it costs nothing.
- Admin key: vault entry «Lucca Academy — أكواد الاشتراك (admin)». If it is
  lost, set a new `ADMIN_SECRET` in the Worker and paste it into `admin.html`.

## Switching it on (one step, then fill the numbers)

1. `git merge paid-access` on `main` (or cherry-pick both commits) and push.
2. In `data/access-config.js` replace the five PLACEHOLDER values: the two
   prices and the InstaPay, Vodafone Cash and WhatsApp numbers. Until they are
   replaced the subscribe page shows them as red chips on purpose, so nobody
   pays a wrong number.
3. Make codes at `https://lucca-cafe.github.io/lucca-academy/admin.html`.

## The honest limit

The paid lesson text still ships inside `data/curriculum.js`, because the site
is static on GitHub Pages. The gate decides what the interface opens, counts
devices per code and lets a code be revoked; it does not hide the text from
someone who reads the page source. Real protection would mean serving the paid
lessons from the Worker instead of bundling them.

## Tests that passed when it was built (15 Dec 2026)

33 Worker unit checks, 19 browser checks against the real page (free unit
opens, M1-0 opens, M1-1 paywalled, locked unit shows the subscribe page, a
redeemed code returns to the blocked lesson and opens it, access survives a
reload, a second device on a 1-seat code is refused, wrong code message), and a
live run on the deployed Worker (5-seat code took exactly 5 devices, the 6th
was refused; revoked code stopped working).
