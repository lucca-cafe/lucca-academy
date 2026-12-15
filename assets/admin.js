/* Lucca Academy — admin page for subscription codes.
   Talks to the access Worker with the X-Admin-Key header. The key lives in
   this browser's localStorage only; the Worker holds the real copy as a secret.
   The page is public but useless without the key. */
(function () {
  'use strict';
  var CFG = window.LUCA_ACCESS_CONFIG || {};
  var KEY_STORE = 'luca.admin.key';
  var $ = function (s) { return document.querySelector(s); };

  function endpoint() { return String(CFG.endpoint || '').replace(/\/$/, ''); }
  function key() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } }
  function setKey(v) { try { localStorage.setItem(KEY_STORE, v); } catch (e) {} }

  function api(path, body) {
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Admin-Key': key() } };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(endpoint() + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
    });
  }

  function say(sel, text, ok) {
    var el = $(sel);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'msg' + (text ? (ok ? ' good' : ' bad') : '');
  }

  function copy(text, btn) {
    var done = function () {
      if (!btn) return;
      var t = btn.textContent;
      btn.textContent = 'اتنسخ ✓';
      setTimeout(function () { btn.textContent = t; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
    else {
      var ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta); done();
    }
  }

  function loadList() {
    if (!key()) { $('#list').innerHTML = '<p class="hint">اكتب المفتاح فوق الأول.</p>'; return; }
    api('/admin/codes').then(function (r) {
      if (r.status === 401) { $('#list').innerHTML = '<p class="hint">المفتاح غلط.</p>'; say('#keyMsg', 'المفتاح مش مقبول. راجعه من Cloudflare.', false); return; }
      if (r.status !== 200) { $('#list').innerHTML = '<p class="hint">السيرفر مش راضي يرد دلوقتي.</p>'; return; }
      var codes = r.data.codes || [];
      if (!codes.length) { $('#list').innerHTML = '<p class="hint">مفيش أكواد لسه.</p>'; return; }
      var rows = codes.map(function (c) {
        var full = c.used >= c.seats;
        var state = !c.active ? '<span class="badge">موقوف</span>'
          : full ? '<span class="badge full">كامل</span>'
          : '<span class="badge on">شغال</span>';
        return '<tr>' +
          '<td><code>' + c.code + '</code><br><span class="hint">' + (c.note || '') + '</span></td>' +
          '<td>' + c.used + ' / ' + c.seats + '</td>' +
          '<td>' + state + '</td>' +
          '<td>' + String(c.createdAt || '').slice(0, 10) + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="btn line mini" type="button" data-copy="' + c.code + '">نسخ</button> ' +
            '<button class="btn line mini" type="button" data-reset="' + c.code + '">صفّر المقاعد</button> ' +
            (c.active ? '<button class="btn line mini" type="button" data-revoke="' + c.code + '">وقّف</button>' : '') +
          '</td></tr>';
      }).join('');
      $('#list').innerHTML = '<table class="codes"><thead><tr><th>الكود</th><th>مستخدم</th><th>الحالة</th><th>التاريخ</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
        (r.data.truncated ? '<p class="hint">فيه أكواد أكتر من كده مش ظاهرة.</p>' : '');

      $('#list').querySelectorAll('[data-copy]').forEach(function (b) {
        b.addEventListener('click', function () { copy(b.getAttribute('data-copy'), b); });
      });
      $('#list').querySelectorAll('[data-reset]').forEach(function (b) {
        b.addEventListener('click', function () {
          var code = b.getAttribute('data-reset');
          if (!confirm('تصفير مقاعد ' + code + '؟ ده هيفصل كل الأجهزة اللي اتفعلت عليه.')) return;
          api('/admin/codes/reset', { code: code }).then(function (r2) {
            say('#createMsg', r2.status === 200 ? 'المقاعد اتصفرت لـ ' + code : 'مش عارف أصفّر الكود.', r2.status === 200);
            loadList();
          });
        });
      });
      $('#list').querySelectorAll('[data-revoke]').forEach(function (b) {
        b.addEventListener('click', function () {
          var code = b.getAttribute('data-revoke');
          if (!confirm('توقيف ' + code + '؟ مش هيشتغل تاني.')) return;
          api('/admin/codes/revoke', { code: code }).then(function (r2) {
            say('#createMsg', r2.status === 200 ? 'الكود ' + code + ' اتوقف.' : 'مش عارف أوقف الكود.', r2.status === 200);
            loadList();
          });
        });
      });
    }).catch(function () { $('#list').innerHTML = '<p class="hint">مفيش اتصال بالسيرفر.</p>'; });
  }

  function boot() {
    $('#key').value = key();
    if (key()) loadList();

    $('#saveKey').addEventListener('click', function () {
      var v = $('#key').value.trim();
      if (!v) { say('#keyMsg', 'اكتب المفتاح الأول.', false); return; }
      setKey(v);
      say('#keyMsg', 'اتحفظ في المتصفح ده.', true);
      loadList();
    });
    $('#forgetKey').addEventListener('click', function () {
      setKey('');
      $('#key').value = '';
      $('#list').innerHTML = '<p class="hint">اكتب المفتاح فوق الأول.</p>';
      say('#keyMsg', 'اتمسح من المتصفح.', true);
    });

    $('#create').addEventListener('click', function () {
      if (!key()) { say('#createMsg', 'اكتب المفتاح فوق الأول.', false); return; }
      var seats = Number($('#seats').value);
      var count = Number($('#count').value) || 1;
      var note = $('#note').value.trim();
      $('#create').disabled = true;
      api('/admin/codes', { seats: seats, count: count, note: note }).then(function (r) {
        $('#create').disabled = false;
        if (r.status !== 200) { say('#createMsg', r.status === 401 ? 'المفتاح غلط.' : 'مش عارف أعمل كود دلوقتي.', false); return; }
        var made = r.data.created || [];
        $('#out').innerHTML = made.map(function (m) {
          return '<div class="outcode"><b>' + m.code + '</b><span class="hint">' + m.seats + ' مقاعد</span>' +
            '<button class="btn line mini" type="button" data-copy="' + m.code + '">نسخ</button></div>';
        }).join('');
        $('#out').querySelectorAll('[data-copy]').forEach(function (b) {
          b.addEventListener('click', function () { copy(b.getAttribute('data-copy'), b); });
        });
        say('#createMsg', 'اتعمل ' + made.length + ' كود.', true);
        loadList();
      }).catch(function () {
        $('#create').disabled = false;
        say('#createMsg', 'مفيش اتصال بالسيرفر.', false);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
