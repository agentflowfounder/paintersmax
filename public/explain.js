/* "What is this?" mode. Every app screen gets a small "?" button (bottom left). Tap it, then tap anything on the
 * screen (a button, link, box, choice list, picture, column or section) to see what it is, with a link to the full
 * explainer page for that screen: https://paintersmax.app/explain/<screen>#<item>.
 * Rogelio 2026-12-14: every clickable thing gets a clear page with more details; placeholder text for now.
 * Loaded by nav.js on every app page, and directly on admin pages. Text comes from /api/explain (one language at a time).
 */
(function () {
  if (window.PMX) return;
  var ES = window.PM_LANG === 'es';
  var L = function (en, es) { return ES ? es : en; };
  var T = window.pmT || function (s) { return s; };
  var path = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  if (path.indexOf('/explain') === 0) return;
  var LIST = null, SC = null, padTop = '', ON = false, btn, bar, pop, lastEl = null, sent = {};
  var KIND = ES
    ? { button: 'botón', link: 'enlace', choice: 'opción', box: 'casilla para escribir', check: 'casilla para marcar', picture: 'imagen', section: 'sección', column: 'columna', field: 'campo' }
    : { button: 'button', link: 'link', choice: 'choice', box: 'box to fill in', check: 'check box', picture: 'picture', section: 'section', column: 'column', field: 'field' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function key(kind, label) {
    var s = String(label || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
    return s ? kind + ':' + s : '';
  }
  function api(q, body) {
    return fetch('/api/explain' + q, body ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  var css = document.createElement('style');
  css.textContent =
    '#pmx_btn{all:unset;box-sizing:border-box;position:fixed;left:14px;bottom:18px;z-index:940;display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 14px 0 6px;border-radius:999px;background:#0F1B2D;color:#fff;font:700 14px/1 Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 16px rgba(15,27,45,.3)}' +
    '#pmx_btn i{font-style:normal;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#E8A33D;color:#0F1B2D;font-size:16px}' +
    '#pmx_btn:focus-visible{outline:3px solid #E8A33D;outline-offset:2px}#pmx_btn.on{background:#E8A33D;color:#0F1B2D}#pmx_btn.on i{background:#0F1B2D;color:#fff}' +
    '#pmx_bar{position:fixed;left:0;right:0;top:0;z-index:960;background:#E8A33D;color:#0F1B2D;font:600 14px/1.35 Inter,system-ui,sans-serif;padding:10px 12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(15,27,45,.25)}' +
    '#pmx_bar a,#pmx_bar button{all:unset;cursor:pointer;background:#0F1B2D;color:#fff;border-radius:8px;padding:7px 12px;font-weight:700;font-size:13.5px}#pmx_bar a:focus-visible,#pmx_bar button:focus-visible{outline:2px solid #fff}' +
    'body.pmx-on button:not(#pmx_btn):not(#pmx_bar *):not(#pmx_pop *):hover,body.pmx-on a:not(#pmx_bar *):not(#pmx_pop *):hover,body.pmx-on select:hover,body.pmx-on input:hover,body.pmx-on textarea:hover,body.pmx-on img:hover,body.pmx-on label:hover,body.pmx-on th:hover,body.pmx-on h1:hover,body.pmx-on h2:hover,body.pmx-on h3:hover,body.pmx-on h4:hover,body.pmx-on .pmx-hit{outline:3px dashed #E8A33D!important;outline-offset:2px;cursor:help!important}' +
    '#pmx_pop{position:fixed;z-index:970;left:50%;transform:translateX(-50%);bottom:76px;width:min(440px,calc(100vw - 20px));background:#fff;color:#0F1B2D;border:1px solid #cfd5dc;border-radius:14px;box-shadow:0 12px 40px rgba(15,27,45,.35);padding:14px 16px;font:15px/1.5 Inter,system-ui,sans-serif}' +
    '#pmx_pop .k{display:inline-block;background:#eee9de;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}#pmx_pop h4{margin:8px 0 6px;font-size:17px}#pmx_pop p{margin:0 0 10px}' +
    '#pmx_pop .row{display:flex;gap:8px;flex-wrap:wrap}#pmx_pop .row a,#pmx_pop .row button{all:unset;cursor:pointer;border-radius:9px;padding:9px 14px;font-weight:700;font-size:14px;background:#E8A33D;color:#0F1B2D}#pmx_pop .row button{background:#eceae4}#pmx_pop .row a:focus-visible,#pmx_pop .row button:focus-visible{outline:2px solid #0F1B2D}' +
    '#pmx_pop small{display:block;color:#5b6473;margin-top:8px;font-size:12.5px}' +
    '@media(max-width:700px){#pmx_btn{bottom:calc(78px + env(safe-area-inset-bottom));padding:0 6px}#pmx_btn span{display:none}#pmx_pop{bottom:calc(126px + env(safe-area-inset-bottom))}}';
  document.head.appendChild(css);

  function screenFor(list) {
    for (var i = 0; i < list.screens.length; i++) if (list.screens[i].paths.indexOf(path) >= 0) return list.screens[i];
    return null;
  }

  function start() {
    api('').then(function (list) {
      if (!list) return;
      LIST = list;
      var sc = screenFor(list);
      if (!sc) return;
      btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'pmx_btn';
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', L('What is this? Tap, then tap anything on the screen', '¿Qué es esto? Toque aquí y luego toque cualquier cosa en la pantalla'));
      btn.innerHTML = '<i aria-hidden="true">?</i><span>' + L('What is this?', '¿Qué es esto?') + '</span>';
      btn.onclick = function () { toggle(sc); };
      document.body.appendChild(btn);
    });
  }

  function toggle(sc) {
    ON = !ON;
    btn.classList.toggle('on', ON);
    btn.setAttribute('aria-pressed', ON ? 'true' : 'false');
    document.body.classList.toggle('pmx-on', ON);
    if (!ON) { if (bar) bar.remove(); bar = null; closePop(); document.body.style.paddingTop = padTop; return; }
    bar = document.createElement('div');
    bar.id = 'pmx_bar'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>' + L('Tap anything on this screen to see what it does.', 'Toque cualquier cosa en esta pantalla para ver qué hace.') + '</span>' +
      '<a href="/explain/' + esc(sc.id) + '">' + L('Explain this whole screen', 'Explicar toda esta pantalla') + '</a><button type="button" id="pmx_done">' + L('Done', 'Listo') + '</button>';
    document.body.appendChild(bar);
    // Push the page down so the bar never covers its top buttons.
    padTop = document.body.style.paddingTop;
    document.body.style.paddingTop = (parseFloat(getComputedStyle(document.body).paddingTop) || 0) + bar.offsetHeight + 'px';
    document.getElementById('pmx_done').onclick = function () { toggle(sc); };
    if (!SC) api('?screen=' + encodeURIComponent(sc.id) + (ES ? '&lang=es' : '')).then(function (d) { if (d) SC = d; });
  }

  var PICK = 'button,a[href],select,input,textarea,img,[role=button],[role=tab],label,th,h1,h2,h3,h4';
  function labelFor(el) {
    var t = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
    var tag = el.tagName.toLowerCase();
    if (tag === 'select' || tag === 'input' || tag === 'textarea') {
      var lab = (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]')) || el.closest('label');
      var lt = lab ? t(lab.firstChild && lab.firstChild.nodeType === 3 ? lab.firstChild.textContent : lab.textContent) : '';
      if (lt) return ['field', lt];
      if (el.getAttribute('aria-label')) return ['field', t(el.getAttribute('aria-label'))];
      if (el.placeholder) return ['box', t(el.placeholder)];
      return [tag === 'select' ? 'choice' : 'box', ''];
    }
    if (tag === 'img') return ['picture', t(el.alt)];
    if (tag === 'th') return ['column', t(el.textContent)];
    if (/^h[1-4]$/.test(tag)) return ['section', t(el.textContent)];
    if (tag === 'label') return ['field', t(el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild.textContent : el.textContent)];
    if (tag === 'a') return ['link', t(el.getAttribute('aria-label') || el.textContent)];
    return ['button', t(el.getAttribute('aria-label') || el.textContent || el.title)];
  }
  // The screen shows translated words in Spanish; the list keeps the English ones, so match either.
  function find(kind, label) {
    if (!SC || !label) return null;
    var all = SC.sections.concat(SC.items), want = key(kind, label), clean = function (s) { return s.replace(/^[\s▶✓✔×✕↻⟳→←·•+\-–—|:]+/, '').replace(/[\s:]+$/, ''); };
    var lc = clean(label);
    for (var i = 0; i < all.length; i++) {
      var it = all[i];
      if (it.key === want || it.key === key(kind, lc) || (it.kind === kind && (T(it.label) === lc || T(it.label) === label))) return it;
    }
    for (i = 0; i < all.length; i++) if (all[i].label === lc || T(all[i].label) === lc) return all[i];
    return null;
  }
  function closePop() { if (pop) pop.remove(); pop = null; if (lastEl) lastEl.classList.remove('pmx-hit'); lastEl = null; }
  function show(el) {
    closePop();
    var kl = labelFor(el), kind = kl[0], label = kl[1].slice(0, 120);
    var it = find(kind, label);
    var title = SC ? SC.title : '';
    var text = it ? (it.written ? it.text : it.text.replace('“' + it.label + '”', '“' + T(it.label) + '”')) : L('This part of the screen is explained on the full page for this screen. A fuller explanation is coming.', 'Esta parte de la pantalla se explica en la página completa de esta pantalla. Pronto tendrá una explicación más completa.');
    var href = '/explain/' + (SC ? SC.id : '') + (it ? '#' + it.key : '');
    lastEl = el; el.classList.add('pmx-hit');
    pop = document.createElement('div');
    pop.id = 'pmx_pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', L('What is this?', '¿Qué es esto?'));
    pop.innerHTML = '<span class="k">' + esc(KIND[kind] || '') + '</span><h4>' + esc(label || title) + '</h4><p>' + esc(text) + '</p>' +
      '<div class="row"><a href="' + esc(href) + '">' + L('Read the full page', 'Leer la página completa') + '</a><button type="button" id="pmx_x">' + L('Close', 'Cerrar') + '</button></div>' +
      (it && !it.written ? '<small>' + L('Placeholder text. The PaintersMax team will write the real explanation soon.', 'Texto provisional. El equipo de PaintersMax escribirá la explicación real pronto.') + '</small>' : '');
    document.body.appendChild(pop);
    document.getElementById('pmx_x').onclick = closePop;
    var first = pop.querySelector('a'); if (first) first.focus({ preventScroll: true });
    if (it && SC && !sent[it.key]) { sent[it.key] = 1; api('', { action: 'opened', screen: SC.id, key: it.key }); }
  }
  function ours(t) { return t.closest && t.closest('#pmx_btn,#pmx_bar,#pmx_pop'); }
  function grab(e) {
    if (!ON || ours(e.target)) return;
    var el = e.target.closest && e.target.closest(PICK);
    if (!el) {
      // Not a button or box: explain the section (layout) it sits in, by its heading.
      var box = e.target.closest && e.target.closest('section,.card,.area,fieldset,form,main > div');
      var h = box && box.querySelector('h1,h2,h3,h4');
      if (!h) return;
      el = h;
    }
    e.preventDefault(); e.stopPropagation();
    if (e.type === 'click') { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); show(el); }
  }
  // Catch the tap before the page sees it, so nothing is saved, opened or sent while explaining.
  document.addEventListener('click', grab, true);
  document.addEventListener('mousedown', function (e) { if (ON && !ours(e.target) && e.target.closest && e.target.closest('select,input,textarea')) e.preventDefault(); }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ON) { if (pop) closePop(); else if (btn) btn.click(); } });
  window.PMX = { on: function () { return ON; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
