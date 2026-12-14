/* Lucca Academy — AI tutor (front-end).
   --------------------------------------------------------------------------
   The model runs behind a Cloudflare Worker that holds the API key. This file
   only knows one setting: LUCA_TUTOR_CONFIG.endpoint (data/tutor-config.js).
   Put the Worker URL there and the chat goes live — no other change.

   Request the page sends (POST, JSON, CORS from the Pages origin):
     {
       lessonId, unitId, unitTitle, lessonTitle,
       lessonText,            // plain text of the lesson being read
       question,              // the student's message
       history,               // [{role:'user'|'assistant', content}] last few turns
       lang                   // 'ar'
     }

   Response the page expects:
     200 -> { answer: "…", sources?: [{ lessonId, title }] }
     any other status / body.error -> shown to the student as a plain failure.
   -------------------------------------------------------------------------- */
(function () {
  'use strict';

  var config = window.LUCA_TUTOR_CONFIG || { enabled: false, endpoint: '', provider: 'worker' };

  function findLesson(lessonId) {
    var C = window.CURRICULUM;
    if (!C) return null;
    for (var i = 0; i < C.units.length; i++) {
      var u = C.units[i];
      for (var j = 0; j < u.lessons.length; j++) {
        if (u.lessons[j].id === lessonId) return { unit: u, lesson: u.lessons[j], index: j };
      }
    }
    return null;
  }

  function plain(html) {
    return String(html || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** Everything the Worker needs to answer inside the curriculum. */
  function contextFor(lessonId) {
    var f = findLesson(lessonId);
    if (!f) return null;
    var text = plain(f.lesson.body.ar);
    return {
      lessonId: f.lesson.id,
      unitId: f.unit.id,
      unitTitle: f.unit.title.ar,
      lessonTitle: f.lesson.title.ar,
      lessonText: text.length > 6000 ? text.slice(0, 6000) + '…' : text,
      lang: config.language || 'ar',
    };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------------- chat UI ---------------- */
  function mount(el, opts) {
    var lessonId = opts && opts.lessonId;
    var ctx = contextFor(lessonId);
    if (!ctx) return false;

    var live = !!(config.enabled && config.endpoint);
    var history = [];
    var busy = false;

    el.classList.add('tutor');
    el.innerHTML = '' +
      '<div class="tutor-hd">' +
        '<span class="tutor-ic" aria-hidden="true">🤖</span>' +
        '<div><b>المعلّم الذكي</b><span>' + (live ? 'اسأل عن الدرس' : 'هيتوصّل قريب — لسه مش مفعّل') + '</span></div>' +
      '</div>' +
      '<div class="tutor-log" id="tutorLog" aria-live="polite"></div>' +
      '<form class="tutor-form" id="tutorForm">' +
        '<input id="tutorInput" type="text" autocomplete="off" placeholder="' +
          (live ? 'اسأل أي حاجة في الدرس…' : 'المعلّم لسه مش متوصّل') + '"' + (live ? '' : ' disabled') + '>' +
        '<button type="submit"' + (live ? '' : ' disabled') + ' aria-label="إرسال">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '</button>' +
      '</form>';

    var log = el.querySelector('#tutorLog');
    var form = el.querySelector('#tutorForm');
    var input = el.querySelector('#tutorInput');

    function bubble(role, text) {
      var d = document.createElement('div');
      d.className = 'bubble ' + role;
      d.textContent = text;
      log.appendChild(d);
      log.scrollTop = log.scrollHeight;
      return d;
    }

    if (!live) {
      bubble('note', 'لما يتوصّل، هيتفتح هنا شات تقدر تسأله عن أي جزء في الدرس.');
      return true;
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var q = input.value.trim();
      if (!q || busy) return;
      input.value = '';
      busy = true;
      bubble('user', q);
      var thinking = bubble('bot pending', '…');

      var body = {
        lessonId: ctx.lessonId,
        unitId: ctx.unitId,
        unitTitle: ctx.unitTitle,
        lessonTitle: ctx.lessonTitle,
        lessonText: ctx.lessonText,
        question: q,
        history: history.slice(-6),
        lang: ctx.lang,
      };

      fetch(config.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then(function (r) {
        return r.json().then(function (j) { return { ok: r.ok, j: j }; });
      }).then(function (res) {
        var answer = res.ok && res.j && res.j.answer ? String(res.j.answer) : '';
        if (!answer) throw new Error((res.j && res.j.error) || 'empty');
        thinking.className = 'bubble bot';
        thinking.textContent = answer;
        history.push({ role: 'user', content: q });
        history.push({ role: 'assistant', content: answer });
      }).catch(function () {
        thinking.className = 'bubble bot error';
        thinking.textContent = 'مفيش رد دلوقتي. جرّب تاني بعد شوية.';
      }).then(function () {
        busy = false;
        log.scrollTop = log.scrollHeight;
        input.focus();
      });
    });

    return true;
  }

  window.LucaTutor = {
    config: config,
    contextFor: contextFor,
    available: function () { return !!(config.enabled && config.endpoint); },
    mount: mount,
  };
})();
