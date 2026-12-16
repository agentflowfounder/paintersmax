/* Fold boxes on every app and admin page (Rogelio 12/15/2026: "Apply rule globally to all pages.
 * Each box needs a drop down of what it takes ... until I click it, it needs to be collapsed.")
 *
 * Two kinds of box fold, without moving anything on the page (so page scripts keep working):
 *  1. A card that starts with a heading (h2 or h3): the heading stays, plus its first short line as
 *     "what it takes"; the rest opens on tap.
 *  2. A page section: an h2 that sits directly in <main> and everything after it, up to the next h2.
 *     The first section of a page (its title and the numbers that matter) never folds.
 * Never folded: a box with anything to fill in (form, field, list) or about what needs you now
 * (attention, today, leads, sign-ups, waiting, next step), a page with only one box (folding it would only add a tap), anything inside
 * [data-nofold], and boxes inside Admin's own folds. A box you open stays open on this device.
 * A form field that needs fixing opens its box so the browser can show the message.
 */
(function () {
  if (window.__pmFold) return;
  window.__pmFold = 1;
  var KEY = 'pm_fold:' + location.pathname;
  function getOpen() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function setOpen(t, on) { var s = getOpen(); if (on) s[t] = 1; else delete s[t]; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  var css = document.createElement('style');
  css.textContent =
    '.pmf-h{cursor:pointer;position:relative;padding-right:30px!important;user-select:none}' +
    '.pmf-h:after{content:"\\25BE";position:absolute;right:6px;top:50%;margin-top:-.6em;font-size:18px;line-height:1.2;color:#4A5568;transition:transform .15s}' +
    '.pmf-open>.pmf-h:after,.pmf-h.pmf-open:after{transform:rotate(180deg)}' +
    '.pmf:not(.pmf-open)>:not(.pmf-h):not(.pmf-hint){display:none!important}' +
    '.pmf:not(.pmf-open){padding-bottom:10px}' +
    '.pmf-hint{color:#4A5568}' +
    '.pmf-hide{display:none!important}';
  (document.head || document.documentElement).appendChild(css);

  // Rogelio 12/15: "Keep forms alive. Keep relative information present." Boxes with something to fill in,
  // and boxes about what needs you now, never fold.
  var FIELDS = 'form,input:not([type=hidden]),select,textarea';
  var KEEP = /attention|needs you|today|coming up|leads|sign-?ups|waiting|next step|getting started|alert|problem/i;
  function hasFields(el) { return !!(el && el.querySelector && (el.matches && el.matches(FIELDS) || el.querySelector(FIELDS))); }
  function keepOpen(h, parts) { return KEEP.test(h.textContent || '') || parts.some(hasFields); }
  function key(h) { return (h.textContent || '').trim().slice(0, 80); }
  function wire(h, toggle) {
    h.classList.add('pmf-h');
    h.setAttribute('role', 'button');
    h.setAttribute('tabindex', '0');
    if (h.__pmf) return;
    h.__pmf = 1;
    h.addEventListener('click', function (e) { if (!h.classList.contains('pmf-h') || (e.target.closest('a,button,input,select,textarea,label') && e.target !== h)) return; toggle(); });
    h.addEventListener('keydown', function (e) { if (h.classList.contains('pmf-h') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } });
  }

  // 1. Cards that start with a heading.
  function cards() {
    return [].slice.call(document.querySelectorAll('main .card, section.area .card')).filter(function (c) {
      var f = c.firstElementChild;
      return f && /^H[23]$/.test(f.tagName) && c.children.length > 1 && !c.closest('[data-nofold]') && !c.closest('details.fold') &&
        !(c.parentElement && c.parentElement.closest('.card')) && (c.offsetParent !== null || c.classList.contains('pmf'));
    });
  }
  function unfoldCard(c) {
    c.classList.remove('pmf', 'pmf-open');
    var h = c.firstElementChild;
    if (h && h.classList) { h.classList.remove('pmf-h'); h.removeAttribute('role'); h.removeAttribute('tabindex'); h.removeAttribute('aria-expanded'); }
  }
  function foldCard(c, open) {
    var h = c.firstElementChild;
    if (keepOpen(h, [c])) { if (c.classList.contains('pmf')) unfoldCard(c); return; }
    c.classList.add('pmf');
    var n = h.nextElementSibling;
    if (n && /^(P|SMALL)$/.test(n.tagName) && (n.textContent || '').length < 220) n.classList.add('pmf-hint');
    function set(on) { c.classList.toggle('pmf-open', on); h.setAttribute('aria-expanded', on ? 'true' : 'false'); }
    if (!c.__pmfSet) set(!!open[key(h)]);
    c.__pmfSet = 1;
    h.__pmf = 0; // the card may have been redrawn with a new heading
    wire(h, function () { var on = !c.classList.contains('pmf-open'); set(on); setOpen(key(h), on); });
  }

  // 2. Page sections: <main> > h2 groups, the first one stays open.
  function sections() {
    var m = document.querySelector('main');
    if (!m || m.closest('[data-nofold]')) return [];
    var groups = [], cur = null;
    [].forEach.call(m.children, function (k) {
      if (k.tagName === 'H2') { cur = { h: k, rest: [] }; groups.push(cur); }
      else if (cur) cur.rest.push(k);
    });
    if (groups.length && m.firstElementChild === groups[0].h) groups.shift();
    return groups.filter(function (g) { return g.rest.length && !g.h.hasAttribute('data-nofold'); });
  }
  function foldSection(g, open) {
    var h = g.h;
    if (keepOpen(h, g.rest)) {
      if (h.classList.contains('pmf-h')) { h.classList.remove('pmf-h', 'pmf-open'); h.removeAttribute('role'); h.removeAttribute('tabindex'); h.removeAttribute('aria-expanded'); g.rest.forEach(function (n) { n.classList.remove('pmf-hide'); }); }
      return;
    }
    function set(on) {
      h.classList.toggle('pmf-open', on);
      h.setAttribute('aria-expanded', on ? 'true' : 'false');
      var n = h.nextElementSibling;
      while (n && n.tagName !== 'H2') { if (n.tagName !== 'SCRIPT') n.classList.toggle('pmf-hide', !on); n = n.nextElementSibling; }
    }
    if (!h.__pmfSet) { set(!!open[key(h)]); h.__pmfSet = 1; }
    wire(h, function () { var on = !h.classList.contains('pmf-open'); set(on); setOpen(key(h), on); });
  }

  function scan() {
    var open = getOpen();
    var cs = cards(), ss = sections();
    if (cs.length + ss.length < 2) return; // one box on the page: leave it open
    cs.forEach(function (c) { foldCard(c, open); });
    ss.forEach(function (g) { foldSection(g, open); });
  }
  var t = 0;
  function later() { clearTimeout(t); t = setTimeout(scan, 120); }
  function start() {
    if (document.body && document.body.hasAttribute('data-nofold')) return;
    scan();
    try { new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // A field the browser wants to complain about must be visible.
  document.addEventListener('invalid', function (e) {
    var c = e.target.closest && e.target.closest('.pmf');
    if (c) c.classList.add('pmf-open');
    var d = e.target.closest && e.target.closest('details.fold');
    if (d) d.open = true;
    var x = e.target;
    while (x && x.classList) { if (x.classList.contains('pmf-hide')) { var h = x.previousElementSibling; while (h && h.tagName !== 'H2') h = h.previousElementSibling; if (h && h.click) h.click(); break; } x = x.parentElement; }
  }, true);
  window.pmFoldOpen = function (el) { var c = el && el.closest && el.closest('.pmf'); if (c) c.classList.add('pmf-open'); };
})();
