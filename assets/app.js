/* ==========================================================================
   Lucca Academy — app
   Vanilla JS, hash router, no dependencies. Data comes from window.CURRICULUM,
   window.QUIZZES and window.GLOSSARY (see /data). The AI tutor is NOT part of
   this file: it attaches through window.LucaTutor (see assets/tutor.js).
   ========================================================================== */
(function () {
  'use strict';

  var C = window.CURRICULUM;
  var QZ = window.QUIZZES || {};
  var GL = window.GLOSSARY || { groups: [], terms: [] };
  var AC = window.LucaAccess || null;   // paid access — see assets/access.js
  var UNITS = C.units;
  var UNIT_BY_ID = {};
  UNITS.forEach(function (u, i) { UNIT_BY_ID[u.id] = u; u._i = i; });

  /* ---------------- store ---------------- */
  var KEY = 'luca.v1';
  var S = {
    lessons: {},   // lessonId -> true
    quizzes: {},   // unitId -> {best, total, passed, at}
    xp: 0,
    unlockAll: false,
    theme: null,
  };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        S.lessons = o.lessons || {};
        S.quizzes = o.quizzes || {};
        S.xp = o.xp || 0;
        S.unlockAll = !!o.unlockAll;
        S.theme = o.theme || null;
      }
    } catch (e) { /* ignore corrupt state */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ }
  }

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function lessonDone(id) { return !!S.lessons[id]; }
  function unitDone(u) { return u.lessons.filter(function (l) { return lessonDone(l.id); }).length; }
  function unitPassed(id) { return !!(S.quizzes[id] && S.quizzes[id].passed); }

  function unlocked(u) {
    if (S.unlockAll) return true;
    if (u._i === 0) return true;
    var prev = UNITS[u._i - 1];
    return unitPassed(prev.id);
  }
  function nextUnit(u) {
    var next = UNITS[u._i + 1];
    return next && unlocked(next) ? next : null;
  }

  function readingMinutes(html) {
    var text = String(html || '').replace(/<[^>]+>/g, ' ');
    var words = text.split(/\s+/).filter(Boolean).length;
    return Math.max(2, Math.round(words / 180));
  }

  function toast(msg) {
    var t = $('#toast');
    if (!t) { t = el('<div class="toast" id="toast" role="status" aria-live="polite"></div>'); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ---------------- theme ---------------- */
  function applyTheme(t) {
    var theme = t || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  }
  function initTheme() {
    applyTheme(S.theme);
    $('#themeBtn').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      S.theme = next; save(); applyTheme(next);
    });
  }

  /* ---------------- nav ---------------- */
  var NAV = [
    { href: '#/', label: 'الرئيسية', icon: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' },
    { href: '#/curriculum', label: 'المنهج', icon: '<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v15H6.5A1.5 1.5 0 0 1 5 17.5z" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 8h7M8 12h7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' },
    { href: '#/glossary', label: 'المعجم', icon: '<path d="M4 6h7a3 3 0 0 1 3 3v9a2.5 2.5 0 0 0-2.5-2.5H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M20 6h-4a3 3 0 0 0-3 3v9a2.5 2.5 0 0 1 2.5-2.5H20z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' },
    { href: '#/progress', label: 'تقدمي', icon: '<path d="M4 19V9m5 10V5m5 14v-7m5 7V8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
    { href: '#/subscribe', label: 'الاشتراك', icon: '<path d="M12 3.4a4 4 0 0 1 4 4v2h.7A1.8 1.8 0 0 1 18.5 11v6.2a1.8 1.8 0 0 1-1.8 1.8H7.3a1.8 1.8 0 0 1-1.8-1.8V11a1.8 1.8 0 0 1 1.8-1.8h.7v-2a4 4 0 0 1 4-4zm0 1.8a2.2 2.2 0 0 0-2.2 2.2v2h4.4v-2A2.2 2.2 0 0 0 12 5.2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' },
  ];
  function buildNav() {
    $('#topnav').innerHTML = NAV.map(function (n) {
      return '<a href="' + n.href + '" data-nav="' + n.href + '">' + n.label + '</a>';
    }).join('');
    $('#tabbar').innerHTML = NAV.map(function (n) {
      return '<a href="' + n.href + '" data-nav="' + n.href + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + n.icon + '</svg><span>' + n.label + '</span></a>';
    }).join('');
  }
  function markNav(route) {
    var key = route === '/' ? '#/' : '#/' + route.split('/')[1];
    $$('[data-nav]').forEach(function (a) {
      a.classList.toggle('on', a.getAttribute('data-nav') === key);
    });
  }

  /* ---------------- shared bits ---------------- */
  function ring(pct, label) {
    var p = Math.max(0, Math.min(100, Math.round(pct)));
    return '<div class="ring" style="--p:' + p + '"><span>' + (label || p + '%') + '</span></div>';
  }

  /* ---------------- paid access ---------------- */
  function canRead(unitId, lessonId) {
    return AC ? AC.canRead(unitId, lessonId) : true;
  }
  function paywallPage(ctx) {
    if (!AC) return notFound();
    if (ctx && ctx.lesson) AC.setReturnTo('#/lesson/' + ctx.lesson.id);
    else if (ctx && ctx.unit) AC.setReturnTo('#/unit/' + ctx.unit.id);
    return AC.subscribeView(ctx || {}) + foot();
  }

  function unitCard(u) {
    var done = unitDone(u);
    var total = u.lessons.length;
    var pct = total ? (done / total) * 100 : 0;
    var open = unlocked(u);
    var sub = canRead(u.id);          // paid access (separate from the quiz gate)
    var passed = unitPassed(u.id);
    var href = '#/unit/' + u.id;
    var meta = !sub
      ? 'محتاج اشتراك · ' + total + ' درس'
      : (passed ? '<b>خلصت الوحدة</b> · ' + total + ' درس' : done + ' من ' + total + ' دروس');
    return '' +
      '<a class="unit' + ((open && sub) ? '' : ' locked') + '" href="' + href + '">' +
        '<div class="u-ic">' + (u.img ? '<img src="' + esc(u.img) + '" alt="" loading="lazy">' : esc(u.icon || '☕')) + '</div>' +
        '<div>' +
          '<h3>' + esc(u.title.ar) + '</h3>' +
          '<div class="u-meta">' + meta + '</div>' +
        '</div>' +
        '<div class="u-end">' +
          (!sub ? '<span class="pill-sub">🔑 اشتراك</span>'
                : (passed ? '<div class="ring" style="--p:100"><span>✓</span></div><span class="pill-pass">ناجح</span>'
                          : (open ? ring(pct) : '<span class="pill-lock">🔒</span>'))) +
        '</div>' +
      '</a>';
  }

  function levelBlock(level, units) {
    var totalLessons = 0, doneLessons = 0, passed = 0;
    units.forEach(function (u) {
      totalLessons += u.lessons.length;
      doneLessons += unitDone(u);
      if (unitPassed(u.id)) passed++;
    });
    var pct = totalLessons ? (doneLessons / totalLessons) * 100 : 0;
    return '' +
      '<section class="level">' +
        '<div class="level-hd">' +
          '<span class="lv-ic">' + esc(level.icon) + '</span>' +
          '<h2>' + esc(level.title.ar) + '</h2>' +
          '<span>' + passed + '/' + units.length + ' وحدة · ' + doneLessons + '/' + totalLessons + ' درس</span>' +
        '</div>' +
        '<p class="level-desc">' + esc(level.desc ? level.desc.ar : '') + '</p>' +
        '<div class="unit-list">' + units.map(unitCard).join('') + '</div>' +
      '</section>';
  }

  function foot() {
    return '<footer class="foot"><span>أكاديمية لوكا · Lucca Academy</span><span>تقدّمك محفوظ على جهازك</span></footer>';
  }

  /* ---------------- views ---------------- */
  function viewHome() {
    var totalLessons = UNITS.reduce(function (a, u) { return a + u.lessons.length; }, 0);
    var doneLessons = UNITS.reduce(function (a, u) { return a + unitDone(u); }, 0);
    var passedUnits = UNITS.filter(function (u) { return unitPassed(u.id); }).length;
    var next = nextLesson();
    var feat = UNIT_BY_ID['M1'];

    var html = '' +
      '<section class="hero">' +
        '<h1>' + (doneLessons ? 'كمّل من حيث وقفت' : 'ابدأ رحلة الباريستا') + '</h1>' +
        '<p>' + (doneLessons
          ? 'فاضل ' + (totalLessons - doneLessons) + ' درس في المنهج، و' + (UNITS.length - passedUnits) + ' اختبار وحدة.'
          : 'منهج كامل بالعربي: أصول القهوة، التحضير، الإسبريسو، التحميص، الماء، التذوّق، وإدارة المقهى — واختبار في آخر كل وحدة.') + '</p>' +
        '<div class="hero-actions">' +
          (next ? '<a class="btn" href="#/lesson/' + next.id + '">' + (doneLessons ? 'كمّل: ' + esc(next.title.ar) : 'ابدأ أول درس') + '</a>' : '') +
          '<a class="btn ghost" href="#/curriculum">المنهج كله</a>' +
        '</div>' +
        '<div class="hero-stats">' +
          '<div><b>' + doneLessons + '</b>درس مقروء</div>' +
          '<div><b>' + passedUnits + '</b>وحدة ناجحة</div>' +
          '<div><b>' + S.xp + '</b>نقطة XP</div>' +
        '</div>' +
      '</section>';

    if (AC && !AC.isPaid()) {
      var lockU = UNITS.filter(function (x) { return !canRead(x.id); }).length;
      var lockL = UNITS.reduce(function (a, x) {
        return a + x.lessons.filter(function (l) { return !canRead(x.id, l.id); }).length;
      }, 0);
      html += '<a class="pay-band" href="#/subscribe">' +
        '<span class="pb-ic">🔑</span>' +
        '<span class="pb-t"><b>المنهج كامل بكود اشتراك</b>' +
          '<i>' + lockU + ' وحدة و' + lockL + ' درس واختباراتهم لسه مقفولين — فردي لجهاز، أو مقهى لـ5 أجهزة.</i></span>' +
        '<span class="pb-go">‹</span></a>';
    }

    if (feat) {
      html += '' +
        '<div class="sec-title"><h2>جديد: ' + esc(feat.title.ar) + '</h2><span>' + feat.lessons.length + ' دروس</span></div>' +
        '<div class="feature">' +
          '<div class="feat-media"><img src="' + esc(feat.img) + '" alt=""></div>' +
          '<div class="feat-body">' +
            '<span class="tag">☕ كورس من كتابتك</span>' +
            '<h3>' + esc(feat.title.ar) + '</h3>' +
            '<p>' + esc(feat.desc.ar) + '</p>' +
            '<a class="btn sm" href="#/unit/' + feat.id + '">افتح الماستر كلاس</a>' +
          '</div>' +
        '</div>';
    }

    C.levels.forEach(function (lv) {
      var units = UNITS.filter(function (u) { return u.level === lv.id; });
      if (units.length) html += levelBlock(lv, units);
    });

    return html + foot();
  }

  function nextLesson() {
    for (var i = 0; i < UNITS.length; i++) {
      var u = UNITS[i];
      if (!unlocked(u) || !canRead(u.id)) continue;
      for (var j = 0; j < u.lessons.length; j++) {
        if (!lessonDone(u.lessons[j].id)) return u.lessons[j];
      }
    }
    return null;
  }

  function viewCurriculum() {
    var html = '<div class="sec-title"><h2>المنهج</h2><span>' + UNITS.length + ' وحدة · ' +
      UNITS.reduce(function (a, u) { return a + u.lessons.length; }, 0) + ' درس</span></div>';
    html += '<p class="level-desc">كل وحدة بتفتح بعد ما تنجح في اختبار اللي قبلها. الاختبار 5 أسئلة وبتنجح من 4.</p>';
    C.levels.forEach(function (lv) {
      var units = UNITS.filter(function (u) { return u.level === lv.id; });
      if (units.length) html += levelBlock(lv, units);
    });
    return html + foot();
  }

  function viewUnit(id) {
    var u = UNIT_BY_ID[id];
    if (!u) return notFound();
    if (!canRead(u.id)) return paywallPage({ unit: u });
    var open = unlocked(u);
    var done = unitDone(u);
    var passed = unitPassed(u.id);
    var best = S.quizzes[u.id];

    var lessons = u.lessons.map(function (l, i) {
      var ok = canRead(u.id, l.id);
      return '' +
        '<a class="lesson-row' + (lessonDone(l.id) ? ' done' : '') + (ok ? '' : ' locked') + '" ' +
          'href="' + (ok ? '#/lesson/' + l.id : '#/subscribe') + '">' +
          '<span class="n">' + (ok ? (lessonDone(l.id) ? '✓' : (i + 1)) : '🔒') + '</span>' +
          '<span><h3>' + esc(l.title.ar) + '</h3><span class="t">' +
            (ok ? readingMinutes(l.body.ar) + ' دقيقة قراية' : 'مع الاشتراك') + '</span></span>' +
          '<span class="go">‹</span>' +
        '</a>';
    }).join('');

    var quizState = passed
      ? '<p class="best">نجحت بدرجة ' + best.best + ' من ' + best.total + '</p>'
      : (best ? '<p class="best">أعلى درجة: ' + best.best + ' من ' + best.total + ' — محتاج 4 عشان تنجح</p>' : '<p>5 أسئلة قصيرة، ومراجعة لكل غلطة بعد النتيجة.</p>');

    var html = '' +
      '<div class="crumbs"><a href="#/curriculum">المنهج</a> · <span>' + esc(levelName(u.level)) + '</span></div>' +
      '<div class="unit-hero">' +
        '<div class="uh-media"><img src="' + esc(u.img) + '" alt=""></div>' +
        '<div>' +
          '<span class="tag">' + esc(levelName(u.level)) + '</span>' +
          '<h1>' + esc(u.title.ar) + '</h1>' +
          '<p>' + esc(u.desc.ar || '') + '</p>' +
          '<p class="lesson-meta">' + u.lessons.length + ' دروس · ' + done + ' مقروء · ' +
            (passed ? 'الوحدة ناجحة ✓' : 'الاختبار محتاج 4 من 5') + '</p>' +
        '</div>' +
      '</div>';

    if (u.intro) html += '<div class="unit-intro prose">' + u.intro + '</div>';

    html += '<div class="sec-title"><h2>دروس الوحدة</h2><span>' + done + '/' + u.lessons.length + '</span></div>' +
      '<div class="lesson-list">' + lessons + '</div>';

    html += '' +
      '<div class="quiz-card">' +
        '<h3>اختبار الوحدة</h3>' + quizState +
        '<div class="qc-row">' +
          '<a class="btn' + (passed ? ' line' : '') + '" href="#/quiz/' + u.id + '">' +
            (passed ? 'أعد الاختبار' : (best ? 'حاول تاني' : 'ابدأ الاختبار')) + '</a>' +
          (open ? '' : '<span class="tag plain">مقفولة لحد ما تنجح في الوحدة اللي قبلها</span>') +
        '</div>' +
      '</div>';

    return html + foot();
  }

  function levelName(id) {
    var lv = C.levels.filter(function (x) { return x.id === id; })[0];
    return lv ? lv.title.ar : '';
  }

  function viewLesson(id) {
    var found = findLesson(id);
    if (!found) return notFound();
    var u = found.unit, l = found.lesson, idx = found.index;
    if (!canRead(u.id, l.id)) return paywallPage({ unit: u, lesson: l });
    var prev = u.lessons[idx - 1];
    var nxt = u.lessons[idx + 1];
    var pct = Math.round(((idx + 1) / u.lessons.length) * 100);

    var html = '' +
      '<div class="crumbs"><a href="#/curriculum">المنهج</a> · <a href="#/unit/' + u.id + '">' + esc(u.title.ar) + '</a></div>' +
      '<div class="lesson-hd">' +
        '<span class="tag plain">' + esc(u.title.ar) + '</span>' +
        '<h1>' + esc(l.title.ar) + '</h1>' +
        '<div class="lesson-meta">' +
          '<span>درس ' + (idx + 1) + ' من ' + u.lessons.length + '</span>' +
          '<span>' + readingMinutes(l.body.ar) + ' دقيقة</span>' +
          (lessonDone(l.id) ? '<span style="color:var(--ok)">✓ مقروء</span>' : '') +
        '</div>' +
        '<div class="progress-line"><i id="readBar"></i></div>' +
      '</div>' +
      '<article class="prose" id="lessonBody">' + l.body.ar + '</article>' +
      '<div class="lesson-foot">' +
        (prev ? '<a class="btn line sm" href="#/lesson/' + prev.id + '">الدرس السابق</a>' : '') +
        '<button class="btn sm" id="doneBtn" type="button">' + (lessonDone(l.id) ? 'خلصت ✓' : 'خلصت الدرس') + '</button>' +
        (nxt ? '<a class="btn line sm" href="#/lesson/' + nxt.id + '">الدرس التالي</a>'
             : '<a class="btn line sm" href="#/quiz/' + u.id + '">اختبار الوحدة</a>') +
      '</div>' +
      '<div class="tutor" id="tutorMount"></div>';

    return html + foot();
  }

  function findLesson(id) {
    for (var i = 0; i < UNITS.length; i++) {
      var u = UNITS[i];
      for (var j = 0; j < u.lessons.length; j++) {
        if (u.lessons[j].id === id) return { unit: u, lesson: u.lessons[j], index: j };
      }
    }
    return null;
  }

  /* ---------------- quiz ---------------- */
  var quizRun = null; // {unitId, i, answers[], finished}

  function viewQuiz(unitId) {
    var u = UNIT_BY_ID[unitId];
    var quiz = QZ[unitId];
    if (!u || !quiz) return notFound();
    if (!canRead(u.id)) return paywallPage({ unit: u });

    if (!quizRun || quizRun.unitId !== unitId || quizRun.restart) {
      quizRun = { unitId: unitId, i: 0, answers: [], finished: false, restart: false };
    }
    if (quizRun.finished) return quizResult(u, quiz);

    var q = quiz.questions[quizRun.i];
    var total = quiz.questions.length;
    var answered = quizRun.answers[quizRun.i] != null;

    var opts = q.opts.map(function (o, k) {
      var cls = 'opt';
      if (answered) {
        if (k === q.ans) cls += ' right';
        else if (k === quizRun.answers[quizRun.i]) cls += ' wrong';
      }
      return '<button class="' + cls + '" type="button" data-opt="' + k + '"' + (answered ? ' disabled' : '') + '>' +
        '<span class="k">' + 'أبجد'[k] + '</span><span>' + esc(o) + '</span></button>';
    }).join('');

    var why = '';
    if (answered) {
      var ok = quizRun.answers[quizRun.i] === q.ans;
      why = '<div class="why ' + (ok ? 'good' : 'bad') + '">' +
        '<b>' + (ok ? '✓ صح' : '✗ غلط') + '</b>' + esc(q.why) +
        (q.ref ? '<a class="rev-link" href="#/lesson/' + q.ref + '">← راجع الدرس</a>' : '') +
        '</div>';
    }

    return '' +
      '<div class="quiz-hd"><h1>اختبار: ' + esc(u.title.ar) + '</h1>' +
        '<span class="quiz-step">' + (quizRun.i + 1) + ' / ' + total + '</span></div>' +
      '<div class="quiz-bar"><i style="width:' + ((quizRun.i / total) * 100) + '%"></i></div>' +
      '<p class="q-text">' + esc(q.q) + '</p>' +
      '<div class="opts" id="opts">' + opts + '</div>' +
      why +
      '<div class="quiz-actions">' +
        (answered
          ? '<button class="btn block" type="button" id="nextQ">' +
              (quizRun.i === total - 1 ? 'شوف النتيجة' : 'السؤال التالي') + '</button>'
          : '<a class="btn line block" href="#/unit/' + u.id + '">ارجع للوحدة</a>') +
      '</div>';
  }

  function quizResult(u, quiz) {
    var total = quiz.questions.length;
    var score = quizRun.answers.filter(function (a, i) { return a === quiz.questions[i].ans; }).length;
    var need = quiz.passMark || Math.ceil(total * 0.8);
    var passed = score >= need;
    var pct = Math.round((score / total) * 100);

    // persist
    var prev = S.quizzes[u.id] || { best: 0 };
    S.quizzes[u.id] = {
      best: Math.max(prev.best || 0, score),
      total: total,
      passed: passed || !!prev.passed,
      at: Date.now(),
    };
    if (passed && !prev.passed) S.xp += 40;
    save();

    var wrong = quiz.questions.map(function (q, i) {
      return quizRun.answers[i] === q.ans ? null : { q: q, picked: quizRun.answers[i], i: i };
    }).filter(Boolean);

    var review = '';
    if (wrong.length) {
      review = '<div class="review"><h2>راجع اللي غلطت فيه</h2>' + wrong.map(function (w) {
        return '<div class="rev-item">' +
          '<b>' + esc(w.q.q) + '</b>' +
          '<span class="ans">الإجابة الصح: ' + esc(w.q.opts[w.q.ans]) + '</span>' +
          '<span class="whyline">' + esc(w.q.why) + (w.q.ref ? '<a class="rev-link" href="#/lesson/' + w.q.ref + '">← راجع الدرس</a>' : '') + '</span>' +
        '</div>';
      }).join('') + '</div>';
    }

    var nxt = nextUnit(u);
    var actions = '<div class="actions">' +
      (passed
        ? (nxt ? '<a class="btn" href="#/unit/' + nxt.id + '">الوحدة الجاية: ' + esc(nxt.title.ar) + '</a>' : '<a class="btn" href="#/progress">شوف تقدمك</a>')
        : '<button class="btn" type="button" id="retry">حاول تاني</button>') +
      '<a class="btn line" href="#/unit/' + u.id + '">ارجع للوحدة</a>' +
      '</div>';

    return '' +
      '<div class="result">' +
        '<div class="score-ring" style="--p:' + pct + '"><div><b>' + score + '/' + total + '</b><span>' + pct + '%</span></div></div>' +
        '<h1>' + (passed ? 'نجحت 🎉' : 'لسه محتاج ' + (need - score) + ' إجابة صح') + '</h1>' +
        '<p>' + (passed
          ? (nxt ? 'الوحدة الجاية مفتوحة دلوقتي: ' + esc(nxt.title.ar) : 'دي آخر وحدة في المنهج — شوف تقدمك.')
          : 'النجاح من ' + need + ' من ' + total + '. اقرا الشرح تحت وارجع للدروس اللي محتاجها.') + '</p>' +
        actions +
        review +
      '</div>' + foot();
  }

  /* ---------------- glossary ---------------- */
  function viewGlossary() {
    var groups = GL.groups || [];
    var html = '<div class="sec-title"><h2>المعجم</h2><span>' + (GL.terms || []).length + ' مصطلح</span></div>' +
      '<p class="level-desc">كل مصطلح بتقابله في المنهج، بتعريف واحد ومصدر واحد.</p>' +
      '<div class="g-search"><input id="gq" type="search" placeholder="دوّر على مصطلح…" aria-label="بحث في المعجم"></div>' +
      '<div id="gList">';
    groups.forEach(function (g) {
      var terms = (GL.terms || []).filter(function (t) { return t.g === g.id; });
      if (!terms.length) return;
      html += '<section class="g-group" data-group="' + esc(g.id) + '"><h2>' + esc(g.ar) + '</h2>' +
        terms.map(function (t) {
          var body = '<p>' + esc(t.def.ar) + '</p>' + (t.more && t.more.ar ? '<p>' + esc(t.more.ar) + '</p>' : '');
          return '<details class="g-item" data-t="' + esc((t.ar + ' ' + t.en + ' ' + t.def.ar).toLowerCase()) + '">' +
            '<summary>' + esc(t.ar) + '<i>' + esc(t.en) + '</i></summary>' +
            '<div class="g-body">' + body + '</div></details>';
        }).join('') + '</section>';
    });
    html += '</div><div class="empty" id="gEmpty" hidden>مفيش مصطلح بالاسم ده.</div>';
    return html + foot();
  }

  function wireGlossary() {
    var q = $('#gq');
    if (!q) return;
    q.addEventListener('input', function () {
      var v = q.value.trim().toLowerCase();
      var shown = 0;
      $$('.g-item').forEach(function (item) {
        var hit = !v || item.getAttribute('data-t').indexOf(v) !== -1;
        item.hidden = !hit;
        if (hit) shown++;
      });
      $$('.g-group').forEach(function (grp) {
        var any = $$('.g-item', grp).some(function (i) { return !i.hidden; });
        grp.hidden = !any;
      });
      $('#gEmpty').hidden = shown > 0;
    });
  }

  /* ---------------- progress ---------------- */
  function viewProgress() {
    var totalLessons = UNITS.reduce(function (a, u) { return a + u.lessons.length; }, 0);
    var doneLessons = UNITS.reduce(function (a, u) { return a + unitDone(u); }, 0);
    var passedUnits = UNITS.filter(function (u) { return unitPassed(u.id); }).length;
    var bestAvg = (function () {
      var scores = UNITS.map(function (u) { return S.quizzes[u.id]; }).filter(Boolean);
      if (!scores.length) return 0;
      return Math.round(scores.reduce(function (a, s) { return a + (s.best / s.total) * 100; }, 0) / scores.length);
    })();

    var rows = UNITS.map(function (u) {
      var st = S.quizzes[u.id];
      return '<div class="row-item"><span class="l">' + esc(u.title.ar) +
        '<span>' + unitDone(u) + '/' + u.lessons.length + ' درس</span></span>' +
        '<span>' + (st ? (st.passed ? '<span class="pill-pass">ناجح ' + st.best + '/' + st.total + '</span>'
                                    : st.best + '/' + st.total) : '—') + '</span></div>';
    }).join('');

    return '' +
      '<div class="sec-title"><h2>تقدمي</h2><span>محفوظ على الجهاز</span></div>' +
      '<div class="stat-grid">' +
        '<div class="stat"><b>' + doneLessons + '/' + totalLessons + '</b><span>درس مقروء</span></div>' +
        '<div class="stat"><b>' + passedUnits + '/' + UNITS.length + '</b><span>وحدة ناجحة</span></div>' +
        '<div class="stat"><b>' + bestAvg + '%</b><span>متوسط الاختبارات</span></div>' +
        '<div class="stat"><b>' + S.xp + '</b><span>نقطة XP</span></div>' +
      '</div>' +
      '<div class="sec-title"><h2>الوحدات</h2></div>' + rows +
      '<div class="sec-title"><h2>الاشتراك</h2></div>' +
      '<div class="row-item"><span class="l">' + (AC && AC.isPaid() ? 'اشتراكك شغال ✓' : 'لسه من غير كود') +
        '<span>' + (AC && AC.isPaid()
          ? 'الكود ' + esc(AC.status().code || '') + ' · ' + (AC.status().used || 1) + ' من ' + (AC.status().seats || 1) + ' جهاز'
          : 'المنهج المفتوح: أول وحدة، أول درس ماستر كلاس، والمعجم') + '</span></span>' +
        (AC && AC.isPaid() ? '' : '<a class="btn line sm" href="#/subscribe">اشترك</a>') + '</div>' +
      '<div class="sec-title"><h2>إعدادات</h2></div>' +
      '<div class="row-item"><span class="l">افتح كل الوحدات من غير قفل<span>مفيد لو عايز تشوف حاجة بسرعة</span></span>' +
        '<label class="switch"><input type="checkbox" id="unlockAll"' + (S.unlockAll ? ' checked' : '') + '>مفعّل</label></div>' +
      '<div class="row-item"><span class="l">امسح تقدمي<span>بيرجّع كل حاجة من الأول</span></span>' +
        '<button class="btn line sm" type="button" id="reset">امسح</button></div>' +
      foot();
  }

  function wireProgress() {
    var ua = $('#unlockAll');
    if (ua) ua.addEventListener('change', function () { S.unlockAll = ua.checked; save(); toast(ua.checked ? 'كل الوحدات مفتوحة' : 'القفل رجع شغال'); });
    var rs = $('#reset');
    if (rs) rs.addEventListener('click', function () {
      if (!confirm('متأكد؟ ده هيمسح كل الدروس والاختبارات.')) return;
      S = { lessons: {}, quizzes: {}, xp: 0, unlockAll: false, theme: S.theme };
      save(); route();
    });
  }

  /* ---------------- lesson wiring ---------------- */
  function wireLesson(id) {
    var body = $('#lessonBody');
    var bar = $('#readBar');
    var doneBtn = $('#doneBtn');
    if (!body) return;

    function markDone(silent) {
      if (!lessonDone(id)) {
        S.lessons[id] = true;
        S.xp += 10;
        save();
        if (!silent) toast('+10 XP · الدرس اتسجل كمقروء');
        if (doneBtn) doneBtn.textContent = 'خلصت ✓';
      }
    }

    function onScroll() {
      var rect = body.getBoundingClientRect();
      var seen = Math.min(1, Math.max(0, (window.innerHeight - rect.top) / rect.height));
      if (bar) bar.style.width = (seen * 100).toFixed(0) + '%';
      if (seen > 0.92) markDone(true);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (doneBtn) doneBtn.addEventListener('click', function () {
      markDone(false);
      var f = findLesson(id);
      var u = f.unit, idx = f.index, nxt = u.lessons[idx + 1];
      if (nxt) location.hash = '#/lesson/' + nxt.id;
      else location.hash = '#/quiz/' + u.id;
    });

    // AI tutor seam: the app mounts whatever provider is registered. With no
    // provider (today) this is a no-op and the placeholder note stays.
    var mount = $('#tutorMount');
    if (mount && window.LucaTutor && typeof window.LucaTutor.mount === 'function') {
      try { window.LucaTutor.mount(mount, { lessonId: id }); } catch (e) { /* never break the page */ }
    }
  }

  /* ---------------- quiz wiring ---------------- */
  function wireQuiz(unitId) {
    var quiz = QZ[unitId];
    if (!quiz || !quizRun) return;

    var opts = $('#opts');
    if (opts) {
      opts.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-opt]');
        if (!btn || quizRun.answers[quizRun.i] != null) return;
        quizRun.answers[quizRun.i] = parseInt(btn.getAttribute('data-opt'), 10);
        route();
      });
    }
    var next = $('#nextQ');
    if (next) next.addEventListener('click', function () {
      if (quizRun.i < quiz.questions.length - 1) { quizRun.i++; }
      else { quizRun.finished = true; }
      route();
    });
    var retry = $('#retry');
    if (retry) retry.addEventListener('click', function () {
      quizRun = { unitId: unitId, i: 0, answers: [], finished: false };
      route();
    });
  }

  /* ---------------- router ---------------- */
  function notFound() {
    return '<div class="empty"><h2>الصفحة مش موجودة</h2><p><a href="#/">ارجع للرئيسية</a></p></div>';
  }

  function route() {
    var hash = location.hash.replace(/^#\/?/, '');
    var parts = hash.split('/').filter(Boolean);
    var main = $('#main');
    var html;

    if (!parts.length) html = viewHome();
    else if (parts[0] === 'curriculum') html = viewCurriculum();
    else if (parts[0] === 'unit') html = viewUnit(parts[1]);
    else if (parts[0] === 'lesson') html = viewLesson(parts[1]);
    else if (parts[0] === 'quiz') html = viewQuiz(parts[1]);
    else if (parts[0] === 'glossary') html = viewGlossary();
    else if (parts[0] === 'progress') html = viewProgress();
    else if (parts[0] === 'subscribe') html = AC ? AC.subscribeView({}) + foot() : notFound();
    else html = notFound();

    main.innerHTML = html;
    markNav(parts.length ? parts.join('/') : '/');

    if (parts[0] === 'lesson') wireLesson(parts[1]);
    else if (parts[0] === 'quiz') wireQuiz(parts[1]);
    else if (parts[0] === 'glossary') wireGlossary();
    else if (parts[0] === 'progress') wireProgress();
    // The subscribe page is also what a locked lesson or unit renders, so the
    // code box is wired whenever it is on screen, whatever the route was.
    if (AC && $('#codeInput')) AC.wireSubscribe();

    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  /* ---------------- boot ---------------- */
  load();
  initTheme();
  buildNav();
  if (AC) {
    AC.onChange(function () { route(); });   // unlock/relock re-renders the page
    AC.boot();                               // checks the stored code with the Worker
  }
  window.addEventListener('hashchange', route);
  route();
})();
