# أكاديمية لوكا — Lucca Academy

منهج باريستا كامل بالعربي، موقع ستاتيك من غير أي مكتبات خارجية.

Live: https://lucca-cafe.github.io/lucca-academy/

## What's inside

| Path | What it is |
|---|---|
| `index.html` | the shell: header, main, bottom tabs |
| `assets/app.css` | the whole design system (light/dark, RTL, mobile-first) |
| `assets/app.js` | hash router, progress store, lesson reader, quiz engine |
| `assets/tutor.js` | AI tutor chat shell (the model runs behind a Worker) |
| `data/curriculum.js` | 11 units / 65 lessons — generated from the old site + the espresso masterclass |
| `data/quizzes.js` | one quiz per unit: 5 questions, pass mark 4, every answer has a reason |
| `data/glossary.js` | 19 terms in 5 groups |
| `data/tutor-config.js` | the one setting that turns the tutor on |
| `data/access-config.js` | prices, payment numbers and what is free — the paid-access settings |
| `assets/access.js` | code entry, the subscribe page, the device token |
| `admin.html` + `assets/admin.js` | the page Ahmed uses to make codes (needs the admin key) |
| `worker-access/` | the Cloudflare Worker that checks codes (see its README) |
| `WORKER.md` | the exact request/response contract + system prompt for the Cloudflare Worker |
| `images/` | the lesson images, carried over from the old site |

## Structure of the curriculum

- **التأسيس (A):** أصول القهوة · أساسيات التحضير · مشروبات الإسبريسو
- **الاحتراف (B):** ماستر كلاس الإسبريسو · التحميص · الماء · متغيرات التحضير · الفلتر والتذوّق
- **الماستر (C):** التقييم الحسي · معالجة البن · إدارة المقهى

A unit unlocks when the previous unit's quiz is passed (4 of 5). «افتح كل
الوحدات» in تقدمي removes the gate.

## Free and paid

Free for everyone: unit A1 in full, the first lesson of the espresso
masterclass (M1-0), and the glossary. Everything else opens with a code.

One code has seats: 1 for an individual, 5 for a café. A code is checked by
the Cloudflare Worker in `worker-access/`, never in the page, and it answers
with a signed token that the browser keeps in localStorage. Each device that
redeems takes one seat. Money is collected outside the site (InstaPay or
Vodafone Cash) and Ahmed sends the buyer a code he makes on `admin.html`.

Honest limit: the paid lesson text still ships inside `data/curriculum.js`, so
someone who reads the page source can read it. This stops casual sharing, not a
determined person. The long version is at the top of `worker-access/src/index.js`.

## Progress

Everything is local: `localStorage['luca.v1']` holds lessons read, quiz best
scores, XP and the theme. No accounts, no backend, no tracking.

## The AI tutor

Not live yet. `data/tutor-config.js` holds `enabled` and `endpoint`. When the
Cloudflare Worker from `WORKER.md` is deployed, set both and the chat on every
lesson page starts working — no other change.

## Editing content

`data/*.js` are plain data files (`window.CURRICULUM`, `window.QUIZZES`,
`window.GLOSSARY`). Add a lesson by pushing an object with `id`, `title.ar`,
`img` and `body.ar` into the unit's `lessons`. Quiz questions are
`{q, opts[4], ans, why, ref}`.
