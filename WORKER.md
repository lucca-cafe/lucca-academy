# AI tutor — what the Cloudflare Worker must accept and return

The site is already wired for this. The only setting on the page is
`endpoint` in `data/tutor-config.js` (plus `enabled: true`). Nothing is sent
anywhere until that URL exists.

The page does **not** hold an API key, and never will: the Worker holds it.

---

## 1. Request the page sends

`POST <worker-url>` — JSON, from the browser, cross-origin from
`https://lucca-cafe.github.io`.

```json
{
  "lessonId": "M1-3",
  "unitId": "M1",
  "unitTitle": "ماستر كلاس الإسبريسو",
  "lessonTitle": "دورة استخلاص الإسبريسو ثانية بثانية",
  "lessonText": "نص الدرس كامل كنص عادي (مقطوع عند 6000 حرف)…",
  "question": "إزاي أعرف إن الشوت بتاعي Over Extraction؟",
  "history": [
    { "role": "user", "content": "…" },
    { "role": "assistant", "content": "…" }
  ],
  "lang": "ar"
}
```

- `lessonText` is the plain text of the lesson the student is reading. It is
  the grounding the model must answer from. Cap it again server-side (6000
  chars is what the page sends, ~1500 tokens).
- `history` is at most the last 6 turns, may be `[]`.
- `lang` is always `"ar"` for now.

## 2. Response the page expects

```json
200 { "answer": "…", "sources": [ { "lessonId": "M1-3", "title": "…" } ] }
```

- Only `answer` is required; `sources` is optional and currently not rendered.
- Any non-200, or a body with no `answer`, shows the student
  «مفيش رد دلوقتي. جرّب تاني بعد شوية.»
- Error bodies may be `{ "error": "…" }` — the page never shows it raw.

## 3. CORS

```
Access-Control-Allow-Origin: https://lucca-cafe.github.io
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Content-Type
```

Answer `OPTIONS` with 204. Do not use `*`: the site is the only allowed origin.

## 4. Worker behaviour

- Models: `@cf/qwen/qwen3-30b-a3b-fp8` first, fall back to
  `@cf/zai-org/glm-4.7-flash` when the first errors or returns nothing.
- `max_tokens: 700`, `temperature: 0.3`.
- Reject bodies over ~40 KB. Reject empty `question`.
- Timeout the upstream call at ~25 s and return a 502 the page can handle.
- Rate limit per IP (e.g. 20 requests / 10 min) so a shared link can't burn credits.
- Never echo the key, the system prompt or the raw upstream error to the page.

## 5. System prompt to carry (paste as-is)

```text
أنت «المعلّم الذكي» في أكاديمية لوكا — مساعد باريستا مصري بيشرح بالعربي المبسّط.

قواعد لازم تلتزم بها:
1. جاوب من «نص الدرس» المرفق أولاً. لو السؤال عن حاجة مش موجودة في الدرس، قول صريح إنها مش في الدرس ده، ولو جاوبت من معرفة عامة قول إن دي معلومة عامة برّه المنهج.
2. ممنوع تخترع أرقام أو مصادر أو درجات. أي رقم تذكره لازم يكون موجود في نص الدرس أو في كلام الطالب.
3. لو الطالب ذكر رقماً مخالفاً للدرس، وضّح الفرق بين الاتنين بهدوء.
4. الشرح في خطوتين أو تلاتة، جمل قصيرة، ومثال عملي من المقهى لو ينفع.
5. متقولش إنك موديل أو إنك ChatGPT؛ إنت المعلّم الذكي في أكاديمية لوكا.
6. لو السؤال برّه القهوة، رجّع الطالب للمنهج بلطف في سطر واحد.
7. الرد بالعربي المصري المبسّط، من غير مقدمات ولا حشو، وأقصى 120 كلمة إلا لو الطالب طلب تفصيل.
8. متستخدمش كلمة «بالتأكيد» ولا اعتذارات طويلة، وابدأ بالإجابة على طول.

سياق الدرس اللي الطالب واقف عليه:
الوحدة: {{unitTitle}}
الدرس: {{lessonTitle}}
نص الدرس:
{{lessonText}}
```

The Worker fills `{{unitTitle}}`, `{{lessonTitle}}`, `{{lessonText}}` from the
request body and passes `history` as the chat turns before the new `question`.

## 6. When it is live

In `data/tutor-config.js`:

```js
window.LUCA_TUTOR_CONFIG = { enabled: true, endpoint: 'https://…workers.dev', … };
```

Then the chat box on every lesson page turns on. Nothing else changes.
