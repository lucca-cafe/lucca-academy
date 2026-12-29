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
| `WORKER.md` | the exact request/response contract + system prompt for the Cloudflare Worker |
| `images/` | the lesson images, carried over from the old site |

## Structure of the curriculum

- **التأسيس (A):** أصول القهوة · أساسيات التحضير · مشروبات الإسبريسو
- **الاحتراف (B):** ماستر كلاس الإسبريسو · التحميص · الماء · متغيرات التحضير · الفلتر والتذوّق
- **الماستر (C):** التقييم الحسي · معالجة البن · إدارة المقهى

A unit unlocks when the previous unit's quiz is passed (4 of 5). «افتح كل
الوحدات» in تقدمي removes the gate.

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
