/* ==========================================================================
   Lucca Academy — paid access (browser side)
   --------------------------------------------------------------------------
   Free: unit A1 in full, the first lesson of the espresso masterclass
   (M1-0), and the glossary.
   Paid: every other unit and lesson, opened by a code.

   A code is checked by the Cloudflare Worker (worker-access/), never here.
   The Worker answers with a signed token; this file keeps that token in
   localStorage and sends it back to be checked. The device id is made here
   and kept in localStorage plus a cookie, so one code seat = one device.

   Honest limit: the paid lesson text is still inside data/curriculum.js,
   because the site is static on GitHub Pages. This gates the interface and
   counts devices; it does not hide the text from someone who reads the page
   source. See worker-access/src/index.js for the long version.
   ========================================================================== */
window.LucaAccess = (function () {
  'use strict';

  var CFG = window.LUCA_ACCESS_CONFIG || {};
  var TOKEN_KEY = 'luca.access.v1';
  var DEVICE_KEY = 'luca.device.v1';
  var COOKIE = 'luca_device';

  var state = {
    token: null,
    code: null,
    seats: 0,
    used: 0,
    paid: false,
    checked: false,
    problem: null
  };
  var listeners = [];
  var returnTo = null;
  var busy = false;

  /* ---------------- small helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function isPlaceholder(v) { return /^PLACEHOLDER/.test(String(v || '')); }
  function $(sel, root) { return (root || document).querySelector(sel); }

  function randomId() {
    var a = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(a);
    var s = '';
    for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
    return s;
  }
  function cookieGet(name) {
    var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function cookieSet(name, value) {
    try {
      document.cookie = name + '=' + encodeURIComponent(value) +
        '; Max-Age=' + (60 * 60 * 24 * 730) + '; Path=/; SameSite=Lax';
    } catch (e) { /* cookies off: localStorage still carries it */ }
  }

  function deviceId() {
    var id = null;
    try { id = localStorage.getItem(DEVICE_KEY); } catch (e) { /* private mode */ }
    if (!id) id = cookieGet(COOKIE);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) id = randomId();
    try { localStorage.setItem(DEVICE_KEY, id); } catch (e) { /* ignore */ }
    cookieSet(COOKIE, id);
    return id;
  }

  /* ---------------- stored token ---------------- */
  function readStored() {
    try {
      var raw = localStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o && typeof o.token === 'string' ? o : null;
    } catch (e) { return null; }
  }
  function writeStored(o) {
    try {
      if (o) localStorage.setItem(TOKEN_KEY, JSON.stringify(o));
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* ignore */ }
  }
  function apply(o) {
    if (o && o.token) {
      state.token = o.token;
      state.code = o.code || null;
      state.seats = Number(o.seats) || 0;
      state.used = Number(o.used) || 0;
      state.paid = true;
    } else {
      state.token = null; state.code = null; state.seats = 0; state.used = 0; state.paid = false;
    }
  }
  function notify() {
    listeners.forEach(function (fn) { try { fn(); } catch (e) { /* never break the page */ } });
  }

  /* ---------------- worker calls ---------------- */
  function api(path, payload) {
    var url = String(CFG.endpoint || '').replace(/\/$/, '') + path;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data || {} };
      });
    });
  }

  function cleanCode(raw) {
    var s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.length > 12) s = s.slice(0, 12);
    return s;
  }
  function dashed(s) {
    return s.length <= 4 ? s
      : s.length <= 8 ? s.slice(0, 4) + '-' + s.slice(4)
      : s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
  }

  /* ---------------- gating ---------------- */
  function freeLesson(lessonId) {
    return (CFG.freeLessons || []).indexOf(lessonId) !== -1;
  }
  function freeUnit(unitId) {
    return unitId === CFG.freeUnit;
  }
  function hasFreeLesson(unitId) {
    return (CFG.freeLessons || []).some(function (id) { return String(id).indexOf(unitId + '-') === 0; });
  }

  /* canRead(unitId)            -> may the visitor browse this unit at all
     canRead(unitId, lessonId)  -> may the visitor read this lesson           */
  function canRead(unitId, lessonId) {
    if (freeUnit(unitId)) return true;
    if (lessonId && freeLesson(lessonId)) return true;
    if (!lessonId && hasFreeLesson(unitId)) return true;
    return !!state.paid;
  }
  function isPaid() { return !!state.paid; }

  /* How much is behind the lock, counted from the curriculum itself so the
     page never drifts from the content. */
  function lockedCounts() {
    var C = window.CURRICULUM;
    if (!C || !C.units) return { units: 0, lessons: 0 };
    var units = 0, lessons = 0;
    C.units.forEach(function (u) {
      var l = u.lessons.filter(function (x) { return !canRead(u.id, x.id); }).length;
      if (l) units++;
      lessons += l;
    });
    return { units: units, lessons: lessons };
  }

  /* ---------------- verify on boot ---------------- */
  function verifyNow() {
    var stored = readStored();
    apply(stored);
    if (!stored) { state.checked = true; return Promise.resolve(); }
    return api('/verify', { token: stored.token, device: deviceId() }).then(function (r) {
      state.checked = true;
      if (r.status === 200 && r.data && r.data.valid) {
        state.seats = Number(r.data.seats) || state.seats;
        state.used = Number(r.data.used) || state.used;
        state.code = r.data.code || state.code;
        state.paid = true;
        writeStored({ token: stored.token, code: state.code, seats: state.seats, used: state.used });
        notify();
      } else if (r.status === 401 || r.status === 403) {
        // The server said no: revoked, or the seat was reset. Stop trusting it.
        state.problem = r.data && r.data.error || 'invalid';
        writeStored(null);
        apply(null);
        notify();
      }
      // Any other status (5xx, network) leaves the cached state alone: an
      // outage should not lock out someone who paid.
    }).catch(function () { state.checked = true; });
  }

  function redeem(rawCode) {
    var code = cleanCode(rawCode);
    if (code.length !== 12) {
      return Promise.resolve({ ok: false, message: 'الكود ناقص. لازم 12 حرف ورقم.' });
    }
    busy = true;
    return api('/redeem', { code: dashed(code), device: deviceId() }).then(function (r) {
      busy = false;
      var d = r.data || {};
      if (r.status === 200 && d.token) {
        writeStored({ token: d.token, code: d.code, seats: d.seats, used: d.used });
        apply({ token: d.token, code: d.code, seats: d.seats, used: d.used });
        // No notify() here: the caller shows the message on the page that is
        // on screen, then re-renders itself a moment later (see wireSubscribe).
        return { ok: true, message: 'اتفعّل ✓ المنهج اتفتح على الجهاز ده.', seats: d.seats, used: d.used };
      }
      var msg = {
        code_not_found: 'الكود مش موجود. راجع الحروف والشرطات.',
        code_revoked: 'الكود ده متوقف. كلّمنا على واتساب وهنظبطه.',
        seats_full: 'الكود ده مستخدم على كل الأجهزة المسموح بيها. لو ده جهاز جديد ليك، كلّمنا.',
        bad_code_format: 'الكود ناقص أو فيه حرف غلط.',
        bad_device: 'المتصفح مش راضي يبعت رقم الجهاز. جرّب من متصفح تاني.'
      }[d.error] || 'مش عارف أفعّل الكود دلوقتي. جرّب تاني بعد شوية.';
      return { ok: false, message: msg };
    }).catch(function () {
      busy = false;
      return { ok: false, message: 'مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني.' };
    });
  }

  /* ---------------- the subscribe page ---------------- */
  function payRow(label, value, extra) {
    var ph = isPlaceholder(value);
    return '' +
      '<div class="pay-row">' +
        '<span class="pr-l">' + esc(label) + '</span>' +
        '<b class="pr-v' + (ph ? ' ph' : '') + '" dir="ltr">' + esc(value || '—') + '</b>' +
        (ph ? '' : '<button class="btn line sm" type="button" data-copy="' + esc(value) + '">نسخ</button>') +
        (extra || '') +
      '</div>';
  }

  function planCard(key, title, blurb, features, best) {
    var p = (CFG.plans || {})[key] || {};
    var ph = isPlaceholder(p.price);
    return '' +
      '<div class="plan' + (best ? ' best' : '') + '">' +
        (best ? '<span class="plan-flag">الأكتر طلبًا</span>' : '') +
        '<h3>' + esc(title) + '</h3>' +
        '<div class="plan-price"><b class="' + (ph ? 'ph' : '') + '">' + esc(p.price || '—') + '</b> ' +
          (ph ? '' : esc(CFG.currency || '')) + '</div>' +
        '<p class="plan-blurb">' + esc(blurb) + '</p>' +
        '<ul class="plan-list">' + features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
        '<div class="plan-seats">' + (p.seats || 1) + (p.seats > 1 ? ' أجهزة' : ' جهاز') + '</div>' +
      '</div>';
  }

  function statusCard() {
    if (!state.paid) {
      return '' +
        '<div class="card sub-card">' +
          '<h2>حالة اشتراكك</h2>' +
          '<p class="muted">لسه مفيش كود متفعل على الجهاز ده. المنهج المفتوح دلوقتي: أول وحدة كاملة، وأول درس من ماستر كلاس الإسبريسو، والمعجم.</p>' +
        '</div>';
    }
    return '' +
      '<div class="card sub-card ok">' +
        '<h2>اشتراكك شغال ✓</h2>' +
        '<p>الكود <b dir="ltr">' + esc(state.code || '—') + '</b> — مستخدم على ' +
          '<b>' + (state.used || 1) + '</b> من <b>' + (state.seats || 1) + '</b> جهاز.</p>' +
        '<p class="muted">الاشتراك مربوط بالجهاز ده ومش له مدة. لو غيّرت الموبايل، ابعتلنا الكود وننقله.</p>' +
      '</div>';
  }

  function subscribeView(ctx) {
    ctx = ctx || {};
    var u = ctx.unit, l = ctx.lesson;
    var lc = lockedCounts();
    var blocked = '';
    if (u) {
      blocked = '<div class="pay-blocked">اللي انت فتحته (' +
        '<b>' + esc(u.title.ar) + (l ? ' — ' + esc(l.title.ar) : '') + '</b>) جزء من الاشتراك.</div>';
    }

    var wa = String((CFG.pay || {}).whatsapp || '');
    var waLink = /^\d{8,15}$/.test(wa) ? 'https://wa.me/' + wa : '';
    var pay = CFG.pay || {};

    return '' +
      '<section class="pay-hd">' +
        '<span class="tag">🔑 اشتراك</span>' +
        '<h1>افتح المنهج كامل</h1>' +
        '<p>أول وحدة كاملة، وأول درس من ماستر كلاس الإسبريسو، والمعجم — مجانًا للكل. ' +
          'الباقي (' + lc.units + ' وحدة و' + lc.lessons + ' درس واختباراتهم والمعلّم الذكي) بيفتح بكود اشتراك.</p>' +
        blocked +
      '</section>' +

      '<div class="plans">' +
        planCard('individual', 'فردي', 'لشخص واحد على جهازه.', [
          'كل الوحدات والدروس',
          'اختبار كل وحدة والمراجعة',
          'المعلّم الذكي على كل درس'
        ], false) +
        planCard('cafe', 'مقهى', 'لفريق المقهى على أكتر من جهاز.', [
          'كل حاجة في الفردي',
          '5 أجهزة بكود واحد',
          'مناسب للتدريب جوه الشيفت'
        ], true) +
      '</div>' +

      '<div class="card pay-how">' +
        '<h2>إزاي تشترك</h2>' +
        '<ol class="pay-steps">' +
          '<li>حوّل المبلغ على إنستاباي أو فودافون كاش (الأرقام تحت).</li>' +
          '<li>ابعت صورة التحويل على واتساب، وقول لنا فردي ولا مقهى.</li>' +
          '<li>هنبعتلك كود زي <b dir="ltr">K7M2-9QXA-3TRP</b> — تكتبه في الخانة تحت ويفتح على طول.</li>' +
        '</ol>' +
      '</div>' +

      '<div class="card pay-methods">' +
        '<h2>طرق الدفع</h2>' +
        payRow('إنستاباي', pay.instapay) +
        payRow('فودافون كاش', pay.vodafone) +
        payRow('واتساب', pay.whatsapp) +
        (waLink ? '<a class="btn sm wa" href="' + esc(waLink) + '" target="_blank" rel="noopener">ابعت التحويل على واتساب</a>' : '') +
        '<p class="muted small">مفيش دفع بالكارت على الموقع. الكود بيوصلك مننا بعد التحويل.</p>' +
      '</div>' +

      '<div class="card code-card" id="codeCard">' +
        '<h2>عندك كود؟</h2>' +
        '<p class="muted">اكتبه زي ما وصلك: 4 حروف، شرطة، 4، شرطة، 4. الكود بيشتغل على ' +
          'جهاز واحد لو فردي، و5 أجهزة لو مقهى.</p>' +
        '<div class="code-row">' +
          '<input id="codeInput" type="text" inputmode="latin" autocomplete="off" autocapitalize="characters" ' +
            'spellcheck="false" maxlength="14" placeholder="XXXX-XXXX-XXXX" aria-label="كود الاشتراك" dir="ltr">' +
          '<button class="btn" type="button" id="codeBtn">فعّل الكود</button>' +
        '</div>' +
        '<div class="code-msg" id="codeMsg" role="status" aria-live="polite"></div>' +
      '</div>' +

      statusCard() +

      '<div class="card pay-faq">' +
        '<h2>أسئلة سريعة</h2>' +
        '<details><summary>الكود بيتقفل بعد مدة؟</summary><p>لأ. الكود بيفضل شغال على الجهاز اللي اتفعّل عليه.</p></details>' +
        '<details><summary>غيّرت الموبايل، أعمل إيه؟</summary><p>ابعتلنا الكود على واتساب ونفك المقعد القديم ونفعّل الجديد.</p></details>' +
        '<details><summary>الكود مش راضي يشتغل</summary><p>اتأكد إنك كتبت الـ12 حرف كلهم. لو لسه، ابعتلنا صورة الكود.</p></details>' +
        '<details><summary>المقهى عنده أكتر من 5 موبايلات</summary><p>خد كودين مقهى، أو كلّمنا ونظبطلك سعر للفريق كله.</p></details>' +
      '</div>';
  }

  function wireSubscribe() {
    var input = $('#codeInput');
    var btn = $('#codeBtn');
    var msg = $('#codeMsg');
    if (!input || !btn) return;

    input.addEventListener('input', function () {
      var atEnd = input.selectionStart === input.value.length;
      var next = dashed(cleanCode(input.value));
      if (next !== input.value) {
        input.value = next;
        if (atEnd) { try { input.setSelectionRange(next.length, next.length); } catch (e) {} }
      }
    });

    function go() {
      if (busy) return;
      var raw = input.value;
      btn.disabled = true;
      var old = btn.textContent;
      btn.textContent = 'بيتفعّل…';
      msg.className = 'code-msg';
      msg.textContent = '';
      redeem(raw).then(function (r) {
        btn.disabled = false;
        btn.textContent = old;
        msg.className = 'code-msg ' + (r.ok ? 'good' : 'bad');
        msg.textContent = r.message;
        if (r.ok) {
          input.value = '';
          var back = returnTo;
          returnTo = null;
          setTimeout(function () {
            // On a paywall page the hash is already the lesson's, so setting it
            // again would not re-render anything: notify() does the work then.
            if (back && location.hash !== back) location.hash = back;
            else notify();
          }, 700);
        }
      });
    }

    btn.addEventListener('click', go);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); go(); }
    });

    document.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-copy');
        var done = function () {
          var t = b.textContent;
          b.textContent = 'اتنسخ ✓';
          setTimeout(function () { b.textContent = t; }, 1500);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(v).then(done, done);
        } else {
          var ta = document.createElement('textarea');
          ta.value = v; document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); } catch (e) {}
          document.body.removeChild(ta); done();
        }
      });
    });
  }

  /* ---------------- boot ---------------- */
  function boot() {
    return verifyNow();
  }

  return {
    boot: boot,
    verify: verifyNow,
    redeem: redeem,
    canRead: canRead,
    isPaid: isPaid,
    status: function () { return state; },
    subscribeView: subscribeView,
    wireSubscribe: wireSubscribe,
    setReturnTo: function (hash) { returnTo = hash || null; },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };
})();
