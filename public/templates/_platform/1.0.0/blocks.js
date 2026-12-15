/* PaintersMax platform blocks: quote frame, Color Studio, before/after, lead forms. No libraries. */
(function () {
  var D = document;
  // Instant quote: the frame loads only when opened (keeps the page fast).
  D.querySelectorAll('.pm-iq-box').forEach(function (d) {
    d.addEventListener('toggle', function () { var f = d.querySelector('iframe[data-src]'); if (d.open && f && !f.src) f.src = f.dataset.src; });
  });
  // Color Studio (Rogelio 2026-12-14): HD picture on the visitor's photo first, quick sketch last.
  D.querySelectorAll('.pm-cs2').forEach(function (s) {
    var $ = function (q) { return s.querySelector(q); }, $$ = function (q) { return [].slice.call(s.querySelectorAll(q)); };
    var room = $('.pm-room'), nm = $('[data-cs-name]'), chip = $('[data-cs-chip]'), setNote = $('[data-cs-set]');
    var exHex = $('[data-exact-hex]'), exName = $('[data-exact-name]');
    var cur = { hex: '', name: '' }, surface = 'walls', extra = [], favs = [];
    var lang = s.dataset.lang === 'es' ? 'es' : 'en';
    // An owner's test pass (?pass=...) is kept for this browser tab so it survives moving between pages.
    function passCode() { try { var q = new URLSearchParams(location.search).get('pass'); if (q) sessionStorage.setItem('pmpass', q); return sessionStorage.getItem('pmpass') || ''; } catch (e) { return ''; } }
    function vidKey() { try { var v = localStorage.getItem('pmv'); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('pmv', v); } return v; } catch (e) { return ''; } }
    function radios(list, on) { list.forEach(function (x) { x.setAttribute('aria-checked', x === on); }); }
    function setColor(hex, name, keepSet) {
      cur = { hex: hex.toUpperCase(), name: name };
      radios($$('.pm-sw2'), null);
      $$('.pm-sw2[data-hex="' + cur.hex + '"]').forEach(function (b) { b.setAttribute('aria-checked', 'true'); });
      if (nm) nm.textContent = name; if (chip) chip.style.setProperty('--sw', cur.hex);
      if (room) room.style.setProperty('--wall', cur.hex);
      if (!keepSet) { extra = []; if (setNote) setNote.textContent = ''; $$('.pm-set').forEach(function (b) { b.classList.remove('on'); }); }
    }
    // Roving focus: one swatch in the tab order, arrow keys move inside the grid.
    var sws = $$('.pm-sw2');
    sws.forEach(function (b, i) {
      if (b.getAttribute('aria-checked') === 'true' && !cur.hex) { cur = { hex: b.dataset.hex.toUpperCase(), name: b.dataset.name }; b.tabIndex = 0; }
      b.addEventListener('click', function () { setColor(b.dataset.hex, b.dataset.name); sws.forEach(function (x) { x.tabIndex = -1; }); b.tabIndex = 0; });
      b.addEventListener('keydown', function (e) {
        var n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : null;
        if (n === null) return; e.preventDefault(); var t = sws[(n + sws.length) % sws.length]; t.click(); t.focus();
      });
    });
    if (exHex) exHex.addEventListener('input', function () { setColor(exHex.value, (exName && exName.value.trim()) || exHex.value.toUpperCase()); });
    if (exName) exName.addEventListener('input', function () { if (cur.hex === exHex.value.toUpperCase()) { cur.name = exName.value.trim() || cur.hex; if (nm) nm.textContent = cur.name; } });
    // What to paint: the popular row follows the choice, and inside or outside color sets show.
    var pop = $('[data-popular] .pm-sw-grid');
    $$('.pm-chip[data-surface]').forEach(function (c) {
      c.addEventListener('click', function () {
        surface = c.dataset.surface; radios($$('.pm-chip[data-surface]'), c); extra = []; if (setNote) setNote.textContent = '';
        var out = c.dataset.outside === '1';
        $$('.pm-set').forEach(function (b) { b.hidden = (b.dataset.outside === '1') !== out; b.classList.remove('on'); });
        if (pop) {
          pop.innerHTML = '';
          c.dataset.popular.split('|').forEach(function (p) {
            var q = p.split(':'), src = s.querySelector('.pm-fam .pm-sw2[data-id="' + q[0] + '"]');
            if (!src) return; var b = src.cloneNode(true); b.setAttribute('aria-checked', b.dataset.hex.toUpperCase() === cur.hex);
            b.addEventListener('click', function () { setColor(b.dataset.hex, b.dataset.name); }); pop.appendChild(b);
          });
        }
      });
    });
    // A ready-made set: the first part is what we paint, the other two ride along in the same HD picture.
    $$('.pm-set').forEach(function (b) {
      b.addEventListener('click', function () {
        var parts = b.dataset.parts.split('|').map(function (p) { var q = p.split(':'); return { surface: q[0], hex: q[1], name: q[2] }; });
        var first = parts[0], c = s.querySelector('.pm-chip[data-surface="' + first.surface + '"]');
        if (c && surface !== first.surface) c.click();
        setColor(first.hex, first.name, true);
        extra = parts.slice(1).map(function (p) { return { surface: p.surface, hex: p.hex }; });
        $$('.pm-set').forEach(function (x) { x.classList.toggle('on', x === b); });
        if (setNote) setNote.textContent = ' + ' + parts.slice(1).map(function (p) { var ch = s.querySelector('.pm-chip[data-surface="' + p.surface + '"]'); return (ch ? ch.textContent : p.surface) + ': ' + p.name; }).join(', ');
      });
    });
    // Send favorites (or the chosen color) to the painter's estimate form.
    function sendHref() {
      var base = s.dataset.quote || '/q', list = favs.length ? favs.map(function (f) { return f.label; }) : (cur.name ? [cur.name + ' (' + cur.hex + ')'] : []);
      return list.length ? base + (base.indexOf('?') < 0 ? '?' : '&') + 'colors=' + encodeURIComponent(list.join('; ').slice(0, 500)) : base;
    }
    $$('[data-cs-send]').forEach(function (a) { a.addEventListener('click', function () { a.href = sendHref(); }); });
    // Color mentor: quick questions, 3 picks from our library, a chat box, and the device's best voice to read aloud.
    var mt = $('[data-mentor]');
    if (mt) {
      var log = mt.querySelector('[data-mentor-log]'), ask = mt.querySelector('[data-mentor-ask]'), read = mt.querySelector('[data-mentor-read]');
      var answers = {}, history = [], lastReply = '';
      [].slice.call(mt.querySelectorAll('.pm-mq')).forEach(function (g) {
        var bs = [].slice.call(g.querySelectorAll('.pm-chip'));
        bs.forEach(function (b) {
          b.addEventListener('click', function () {
            answers[g.dataset.q] = b.dataset.v; radios(bs, b);
            // "Outside of the house" moves the painting choice outside too.
            if (g.dataset.q === 'room') {
              var out = b.dataset.v === 'outside', cur = s.querySelector('.pm-chip[data-surface="' + surface + '"]');
              if (cur && (cur.dataset.outside === '1') !== out) { var t = s.querySelector('.pm-chip[data-surface="' + (out ? 'siding' : 'walls') + '"]'); if (t) t.click(); }
            }
          });
        });
      });
      function bubble(who, text) { var p = D.createElement('p'); p.className = 'pm-bub ' + who; p.textContent = text; log.appendChild(p); return p; }
      function picks(list) {
        if (!list || !list.length) return;
        var box = D.createElement('div'); box.className = 'pm-picks';
        list.forEach(function (pk) {
          var c = D.createElement('div'), sw = D.createElement('i'), b = D.createElement('b'), w = D.createElement('span'), tr = D.createElement('button');
          c.className = 'pm-pick'; sw.style.setProperty('--sw', pk.hex); b.textContent = pk.name; w.textContent = pk.why || '';
          tr.type = 'button'; tr.className = 'btn'; tr.textContent = mt.dataset.try;
          tr.addEventListener('click', function () {
            var src = s.querySelector('.pm-fam .pm-sw2[data-id="' + pk.id + '"]');
            if (src) src.click(); else setColor(pk.hex, pk.name);
            var target = s.querySelector('[data-cs-go]') || room; if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
          c.appendChild(sw); c.appendChild(b); c.appendChild(w); c.appendChild(tr); box.appendChild(c);
        });
        log.appendChild(box);
      }
      function send(text) {
        if (text) { history.push({ role: 'user', text: text }); bubble('you', text); }
        var wait = bubble('mentor wait', mt.dataset.thinking);
        var go = mt.querySelector('[data-mentor-go]'); go.disabled = true;
        fetch('/api/studio/mentor', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ companySlug: s.dataset.slug, lang: lang, surface: surface, answers: answers, messages: text ? history : [], visitor: vidKey() }) })
          .then(function (r) { return r.json().catch(function () { return {}; }); })
          .then(function (j) {
            wait.remove();
            if (!j.reply) { bubble('mentor', j.error || (lang === 'es' ? 'Algo salió mal. Intente de nuevo.' : 'Something went wrong. Please try again.')); if (text) history.pop(); return; }
            history.push({ role: 'assistant', text: j.reply }); history = history.slice(-8);
            bubble('mentor', j.reply); picks(j.picks); lastReply = j.reply + (j.picks && j.picks.length ? ' ' + j.picks.map(function (p) { return p.name + '. ' + (p.why || ''); }).join(' ') : '');
            read.hidden = !('speechSynthesis' in window);
          })
          .catch(function () { wait.remove(); bubble('mentor', lang === 'es' ? 'Problema de conexión. Intente de nuevo.' : 'Connection problem. Please try again.'); })
          .then(function () { go.disabled = false; });
      }
      mt.querySelector('[data-mentor-go]').addEventListener('click', function () { var q = mt.querySelector('.pm-mentor-qs'); send(''); if (q) q.open = false; });
      ask.addEventListener('submit', function (e) { e.preventDefault(); var i = ask.querySelector('input'), v = i.value.trim(); if (!v) return; i.value = ''; send(v); });
      read.addEventListener('click', function () {
        function go() { if (window.pmSpeak) window.pmSpeak.say(lastReply, { lang: lang }); }
        if (window.pmSpeak) return go();
        var sc = D.createElement('script'); sc.src = '/speak.js'; sc.onload = go; D.head.appendChild(sc);
      });
    }
    if (!s.dataset.hd) return;
    // HD picture on the visitor's own photo.
    var file = $('[data-cs-file]'), stage = $('[data-cs-stage]'), ph = $('[data-cs-photo]'), res = $('[data-cs-result]'), tag = $('[data-cs-tag]');
    var hold = $('[data-cs-hold]'), go = $('[data-cs-go]'), msg = $('[data-cs-msg]'), after = $('[data-cs-after]');
    var favBox = $('[data-cs-favs]'), favList = $('[data-cs-favlist]'), photo = '';
    function say(t) { msg.textContent = t; }
    file.addEventListener('change', function () {
      var f = file.files && file.files[0]; if (!f) return;
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = D.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        photo = cv.toDataURL('image/jpeg', 0.85); ph.src = photo; res.hidden = true; tag.hidden = true; hold.hidden = true; stage.hidden = false;
        $('[data-cs-upload]').hidden = true; $('[data-cs-change]').hidden = false; say('');
      };
      img.src = url;
    });
    function showOrig(on) { if (!res.src) return; res.hidden = on; tag.hidden = on; }
    ['pointerdown', 'keydown'].forEach(function (ev) { hold.addEventListener(ev, function (e) { if (ev === 'keydown' && e.key !== ' ' && e.key !== 'Enter') return; showOrig(true); }); });
    ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach(function (ev) { hold.addEventListener(ev, function () { showOrig(false); }); });
    function drawFavs() {
      favBox.hidden = !favs.length; favList.innerHTML = '';
      favs.forEach(function (f, i) {
        var fig = D.createElement('figure'), im = D.createElement('img'), cap = D.createElement('figcaption'), x = D.createElement('button');
        im.src = f.img; im.alt = f.label; cap.textContent = f.label; x.type = 'button'; x.textContent = favList.dataset.remove;
        im.addEventListener('click', function () { res.src = f.img; res.hidden = false; tag.hidden = false; stage.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
        x.addEventListener('click', function () { favs.splice(i, 1); drawFavs(); });
        fig.appendChild(im); fig.appendChild(cap); fig.appendChild(x); favList.appendChild(fig);
      });
    }
    go.addEventListener('click', function () {
      if (!photo) { say(msg.dataset.need); file.focus(); return; }
      if (!cur.hex) return;
      go.disabled = true; say(msg.dataset.working);
      var ch = s.querySelector('.pm-chip[data-surface="' + surface + '"]');
      var label = cur.name + ' (' + cur.hex + ') ' + (ch ? ch.textContent.toLowerCase() : surface) + (setNote && setNote.textContent ? setNote.textContent : '');
      fetch('/api/studio/hd', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ companySlug: s.dataset.slug, image: photo, hex: cur.hex, surface: surface, extra: extra, visitor: vidKey(), lang: lang, pass: passCode() }) })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (j) {
          if (!j.image) { say(j.error || (lang === 'es' ? 'Algo salió mal. Intente de nuevo.' : 'Something went wrong. Please try again.')); return; }
          res.src = j.image; res.hidden = false; tag.hidden = false; hold.hidden = false; after.hidden = false; say('');
          favs.unshift({ img: j.image, label: label }); if (favs.length > 3) favs.pop(); drawFavs();
        })
        .catch(function () { say(lang === 'es' ? 'Problema de conexión. Intente de nuevo.' : 'Connection problem. Please try again.'); })
        .then(function () { go.disabled = false; });
    });
  });
  // Before and after slider (the range input keeps it usable by keyboard and screen readers).
  D.querySelectorAll('.pm-ba').forEach(function (f) {
    var r = f.querySelector('input[type=range]');
    if (r) r.addEventListener('input', function () { f.style.setProperty('--pos', r.value + '%'); });
  });
  // Lead forms: sent to the painter's leads. Previews never send.
  D.querySelectorAll('form[data-lead]').forEach(function (f) {
    var msg = f.querySelector('.pm-form-msg');
    function say(t, ok) { if (!msg) return; msg.textContent = t; msg.className = 'pm-form-msg ' + (ok ? 'ok' : 'bad'); msg.focus(); }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = function (n) { var el = f.elements[n]; return el ? String(el.value || '').trim() : ''; };
      var name = (v('first') + ' ' + v('last')).trim(), email = v('email');
      var consent = f.elements.consent; var agreed = !consent || consent.type === 'hidden' || consent.checked;
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !agreed) { say(msg ? msg.dataset.err : 'Please check the form.', false); return; }
      if (v('website')) { f.reset(); say(msg.dataset.ok, true); return; }
      if (f.hasAttribute('data-preview')) { say((document.documentElement.lang === 'es' ? 'Vista previa: no se envió. ' : 'Preview: nothing was sent. ') + msg.dataset.ok, true); return; }
      var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      fetch(f.dataset.endpoint || '/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ companySlug: f.dataset.company, name: name, email: email, phone: v('phone'), zip: v('zip'), details: v('details'), preferredDate: v('preferredDate'), preferredTime: v('preferredTime'), source: f.dataset.source || 'website' }) })
        .then(function (r) { if (!r.ok) throw 0; f.reset(); say(msg.dataset.ok, true); })
        .catch(function () { say(msg.dataset.err, false); })
        .then(function () { if (btn) btn.disabled = false; });
    });
  });
})();
/* Videos (tap to play, loads YouTube only on tap) and painting weather (loads when seen). */
(function () {
  var D = document;
  D.querySelectorAll('.pm-video[data-yt]').forEach(function (v) {
    var b = v.querySelector('.pm-video-play');
    if (!b) return;
    b.addEventListener('click', function () {
      var f = D.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + v.dataset.yt + '?rel=0&modestbranding=1&playsinline=1&autoplay=1';
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.title = b.getAttribute('aria-label') || 'Video';
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      v.innerHTML = ''; v.appendChild(f);
    });
  });
  function dayName(iso, lang) { var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString(lang === 'es' ? 'es-US' : 'en-US', { weekday: 'short' }); }
  function draw(box, f) {
    var lang = box.dataset.lang || 'en', out = box.querySelector('.pm-wx-days');
    out.innerHTML = '';
    f.days.forEach(function (d) {
      var li = D.createElement('div'); li.className = 'pm-wx-day ' + (d.good ? 'good' : 'poor');
      var why = d.good ? box.dataset.good : (lang === 'es' ? d.whyEs : d.why) || box.dataset.poor;
      li.innerHTML = '<b></b><span class="t"></span><span class="s"></span><em></em>';
      li.children[0].textContent = dayName(d.date, lang);
      li.children[1].textContent = d.hiF + '° / ' + d.loF + '°';
      li.children[2].textContent = d.rain + '% ' + box.dataset.rain + ' · ' + d.windMph + ' mph ' + box.dataset.wind;
      li.children[3].textContent = why;
      out.appendChild(li);
    });
  }
  function load(box) {
    fetch('/api/weather?place=' + encodeURIComponent(box.dataset.weather)).then(function (r) { return r.ok ? r.json() : Promise.reject(); })
      .then(function (f) { draw(box, f); }).catch(function () { box.hidden = true; });
  }
  var boxes = [].slice.call(D.querySelectorAll('.pm-wx[data-weather]'));
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); load(e.target); } }); }, { rootMargin: '200px' });
    boxes.forEach(function (b) { io.observe(b); });
  } else boxes.forEach(load);
})();
