/* PaintersMax Media Studio (Rogelio 12/16/2026): start, edit, produce and publish videos and pictures in the browser.
 * Everything is drawn on a <canvas> and recorded with MediaRecorder, so it runs on the painter's own phone or computer
 * and uses no AI. Media, projects and publish links are kept by /api/media-studio.
 * Pieces: project model + undo, media loader, renderer (scenes, looks, words, logo, end card, transitions),
 * sound (made-by-code beats, own songs, voice-over, clip sound, ducking), playback, export, picker, start screen. */
(function () {
  'use strict';
  var T = window.pmT || function (s) { return s; };
  var $ = function (i) { return document.getElementById(i); };
  var API = '/api/media-studio';
  var ES = window.PM_LANG === 'es';

  // ---------- constants ----------
  var FORMATS = { reel: { w: 720, h: 1280 }, square: { w: 720, h: 720 }, wide: { w: 1280, h: 720 } };
  var FONTS = [
    ['sans', 'Clean', 'Inter, system-ui, Arial, sans-serif', '700'],
    ['heavy', 'Heavy', '"Arial Black", Impact, Arial, sans-serif', '900'],
    ['serif', 'Classic', 'Newsreader, Georgia, "Times New Roman", serif', '600'],
    ['round', 'Friendly', '"Trebuchet MS", "Segoe UI", system-ui, sans-serif', '700'],
    ['mono', 'Typewriter', '"Courier New", Courier, monospace', '700'],
  ];
  var TSTYLES = [['box', 'Dark box'], ['shadow', 'Shadow'], ['outline', 'Outline'], ['banner', 'Color band'], ['tag', 'Color tag'], ['glow', 'Glow'], ['ink', 'Dark letters']];
  var LOOK0 = { b: 100, c: 100, s: 100, warm: 0, bw: false, blur: 0 };
  var STYLES = [
    { id: 'clean', name: 'Clean', font: 'sans', ts: 'box', trans: 'fade', vig: 0, look: { b: 102, c: 104, s: 105, warm: 0, bw: false, blur: 0 } },
    { id: 'bold', name: 'Bold', font: 'heavy', ts: 'banner', trans: 'slide', vig: 0, look: { b: 100, c: 118, s: 125, warm: 4, bw: false, blur: 0 } },
    { id: 'film', name: 'Warm film', font: 'serif', ts: 'shadow', trans: 'fade', vig: 0.45, look: { b: 98, c: 106, s: 88, warm: 22, bw: false, blur: 0 } },
    { id: 'bw', name: 'Black and white', font: 'serif', ts: 'outline', trans: 'fade', vig: 0.35, look: { b: 100, c: 122, s: 0, warm: 0, bw: true, blur: 0 } },
    { id: 'vivid', name: 'Vivid', font: 'round', ts: 'tag', trans: 'zoom', vig: 0, look: { b: 104, c: 110, s: 145, warm: 6, bw: false, blur: 0 } },
    { id: 'cool', name: 'Cool modern', font: 'sans', ts: 'box', trans: 'wipe', vig: 0.15, look: { b: 105, c: 108, s: 92, warm: -18, bw: false, blur: 0 } },
    { id: 'night', name: 'Night', font: 'heavy', ts: 'glow', trans: 'zoom', vig: 0.6, look: { b: 88, c: 125, s: 110, warm: -8, bw: false, blur: 0 } },
    { id: 'soft', name: 'Soft pastel', font: 'round', ts: 'ink', trans: 'fade', vig: 0, look: { b: 110, c: 90, s: 78, warm: 8, bw: false, blur: 0.5 } },
    { id: 'retro', name: 'Retro', font: 'mono', ts: 'tag', trans: 'cut', vig: 0.4, look: { b: 102, c: 95, s: 70, warm: 28, bw: false, blur: 0 } },
  ];
  var BEATS = [['calm', 'Calm'], ['upbeat', 'Upbeat'], ['bright', 'Bright'], ['steady', 'Steady'], ['drive', 'Big finish']];
  var TRANS_T = 0.5, END_T = 3;
  var PIC_EXT = '.jpg,.jpeg,.png,.webp,.gif,.heic,.heif', VID_EXT = '.mp4,.mov,.m4v,.webm', AUD_EXT = '.mp3,.m4a,.aac,.wav,.ogg,.webm';

  // ---------- state ----------
  var S = { data: null, proj: null, projId: '', sel: 0, fmt: 'reel', hist: [], fut: [], logo: null, logoImg: null };
  var cv = $('cv'), g = cv.getContext('2d');
  var hasFilter = typeof g.filter === 'string';
  var media = {}; // key -> {el, type, url, ready(Promise), buf}
  var exporting = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function fmtT(t) { t = Math.max(0, t); var m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + (s < 10 ? '0' : '') + s; }
  function api(body) {
    return fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || T('Something went wrong.')); return j; }); });
  }
  function styleOf(id) { for (var i = 0; i < STYLES.length; i++) if (STYLES[i].id === id) return STYLES[i]; return STYLES[0]; }
  function fontOf(id) { for (var i = 0; i < FONTS.length; i++) if (FONTS[i][0] === id) return FONTS[i]; return FONTS[0]; }

  // ---------- project model ----------
  function newScene(o) {
    var st = styleOf(S.proj ? S.proj.style : 'clean');
    return Object.assign({ id: uid(), src: { kind: 'color', id: 0, type: 'image', ai: false, name: '' }, color: '#0F1B2D', slot: false, dur: 3, trimIn: 0, fit: 'cover', zoom: 1, panX: 0, panY: 0, motion: 'in', look: clone(st.look), text: '', sub: '', pos: 'bottom', textStyle: st.ts, anim: 'fade', trans: st.trans, mute: false, label: false }, o || {});
  }
  function newProject(fmt, tpl) {
    var p = { v: 1, name: T('My video'), format: fmt, style: 'clean', font: 'sans', brand: { logo: !!S.logo, corner: 'tr', endCard: true, endText: (S.data && S.data.company) || '', endSub: '', color: '#0F1B2D', accent: '#E8A33D' }, audio: { music: { kind: 'beat', id: 0, beat: 'upbeat', name: '', start: 0 }, musicVol: 0.6, voice: null, voiceVol: 1, clipVol: 0.8, duck: true, fadeOut: true }, scenes: [] };
    S.proj = p;
    (TEMPLATES[tpl] || TEMPLATES.blank).make(p);
    return p;
  }
  function slot(text, sub, extra) { return newScene(Object.assign({ slot: true, color: '#33415A', text: text, sub: sub || '' }, extra || {})); }
  function card(text, sub, extra) { return newScene(Object.assign({ color: '#0F1B2D', text: text, sub: sub || '', pos: 'middle', anim: 'rise', motion: 'none', dur: 2.5 }, extra || {})); }
  var TEMPLATES = {
    blank: { name: 'Blank', hint: 'Start empty and add your own', make: function (p) { p.name = T('My video'); p.scenes = [slot(T('Add a photo or video'), '')]; } },
    beforeafter: { name: 'Before and after', hint: 'Show the change', make: function (p) { p.name = T('Before and after'); p.style = 'bold'; p.scenes = [card(T('Watch this change'), ''), slot(T('Before'), '', { dur: 2.5, pos: 'top' }), slot(T('After'), '', { dur: 3.5, pos: 'top', trans: 'wipe' })]; } },
    showcase: { name: 'Job showcase', hint: 'A finished job, step by step', make: function (p) { p.name = T('Job showcase'); p.style = 'film'; p.scenes = [card(T('Fresh paint, done right'), T('Type the town here')), slot(T('Prep'), ''), slot(T('Paint'), ''), slot(T('The details'), ''), slot(T('Done'), '')]; } },
    offer: { name: 'Special offer', hint: 'Promote an offer or season', make: function (p) { p.name = T('Special offer'); p.style = 'vivid'; p.scenes = [card(T('Type your offer here'), T('Only true offers you will honor')), slot(T('Add a photo of your work'), ''), card(T('Book your free estimate'), T('Tap the link to start'), { color: '#E8A33D' })]; } },
    team: { name: 'Meet the crew', hint: 'Put faces to your name', make: function (p) { p.name = T('Meet the crew'); p.style = 'clean'; p.scenes = [card(T('Meet the crew'), ''), slot(T('Type a true fact about your crew'), ''), slot(T('How we work'), ''), slot(T('Ready when you are'), '')]; } },
    tip: { name: 'Painting tip', hint: 'Teach one quick tip', make: function (p) { p.name = T('Painting tip'); p.style = 'cool'; p.scenes = [card(T('Painting tip'), T('Type the tip in a few words')), slot(T('Step 1'), ''), slot(T('Step 2'), ''), card(T('Questions? Ask us.'), '')]; } },
  };
  // A style sets the look, words and changes on every scene (text and media stay).
  function applyStyle(id, tweak) {
    var st = styleOf(id), p = S.proj;
    p.style = st.id; p.font = st.font;
    p.scenes.forEach(function (s, i) {
      var l = clone(st.look);
      if (tweak) { l.b = clamp(l.b + rnd(-6, 6), 50, 150); l.c = clamp(l.c + rnd(-8, 8), 50, 150); l.s = clamp(l.s + rnd(-15, 15), 0, 200); l.warm = clamp(l.warm + rnd(-10, 10), -50, 50); }
      s.look = l; s.textStyle = st.ts; s.trans = i === 0 ? 'cut' : s.trans === 'wipe' ? 'wipe' : st.trans;
    });
    changed();
  }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function rnd(a, b) { return Math.round(a + Math.random() * (b - a)); }
  function total(p) { p = p || S.proj; var t = 0; p.scenes.forEach(function (s) { t += s.dur; }); return t + (p.brand.endCard ? END_T : 0); }
  function sceneAt(t) {
    var p = S.proj, a = 0;
    for (var i = 0; i < p.scenes.length; i++) { var d = p.scenes[i].dur; if (t < a + d) return { i: i, s: p.scenes[i], lt: t - a, start: a }; a += d; }
    if (p.brand.endCard && t < a + END_T) return { i: p.scenes.length, s: null, end: true, lt: t - a, start: a };
    var last = p.scenes.length - 1;
    return last >= 0 ? { i: last, s: p.scenes[last], lt: p.scenes[last].dur - 0.001, start: a - p.scenes[last].dur } : { i: 0, s: null, lt: 0, start: 0 };
  }

  // ---------- undo + autosave ----------
  var saveTimer = null, histTimer = null, lastSnap = '';
  function snap() { return JSON.stringify(S.proj); }
  function changed(noHist) {
    if (!noHist) {
      clearTimeout(histTimer);
      histTimer = setTimeout(function () { var s = snap(); if (s !== lastSnap) { S.hist.push(lastSnap); if (S.hist.length > 60) S.hist.shift(); S.fut = []; lastSnap = s; undoBtns(); } }, 350);
    }
    clearTimeout(saveTimer);
    $('saveSt').textContent = T('Not saved yet');
    saveTimer = setTimeout(save, 1500);
    redraw();
  }
  function undoBtns() { $('undo').disabled = !S.hist.length; $('redo').disabled = !S.fut.length; }
  function undo() { if (!S.hist.length) return; S.fut.push(snap()); lastSnap = S.hist.pop(); S.proj = JSON.parse(lastSnap); S.sel = Math.min(S.sel, S.proj.scenes.length - 1); loadAll(); fill(); changed(true); undoBtns(); }
  function redo() { if (!S.fut.length) return; S.hist.push(snap()); lastSnap = S.fut.pop(); S.proj = JSON.parse(lastSnap); loadAll(); fill(); changed(true); undoBtns(); }
  var saving = null;
  function save() {
    if (!S.proj) return Promise.resolve();
    if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 800); return saving; }
    $('saveSt').textContent = T('Saving...');
    saving = api({ action: 'saveProject', id: S.projId, project: S.proj }).then(function (j) { S.projId = j.id; $('saveSt').textContent = T('Saved'); }).catch(function (e) { $('saveSt').textContent = e.message; }).then(function () { saving = null; });
    return saving;
  }

  // ---------- media ----------
  var actx = null, master = null, speaker = null, recDest = null;
  function audio() {
    if (actx) return actx;
    var AC = window.AudioContext || window.webkitAudioContext;
    actx = new AC(); master = actx.createGain(); speaker = actx.createGain(); master.connect(speaker); speaker.connect(actx.destination);
    return actx;
  }
  function mkey(src) { return src.kind + ':' + src.id; }
  function fileUrl(src) { return API + '?file=' + src.id; }
  function load(src) {
    if (!src || src.kind === 'color' || src.kind === 'beat') return Promise.resolve(null);
    var k = mkey(src);
    if (media[k]) return media[k].ready;
    var m = media[k] = { type: src.type };
    m.ready = fetch(fileUrl(src), { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(T('Could not load a file.')); return r.blob(); }).then(function (b) {
      m.url = URL.createObjectURL(b);
      if (src.type === 'audio') return b.arrayBuffer().then(function (ab) { return new Promise(function (ok, no) { audio().decodeAudioData(ab, function (buf) { m.buf = buf; ok(m); }, function () { no(new Error(T('This sound file could not be read.'))); }); }); });
      if (src.type === 'video') {
        var v = document.createElement('video');
        v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = m.url;
        m.el = v;
        return new Promise(function (ok) { var done = function () { ok(m); }; v.addEventListener('loadeddata', done, { once: true }); v.addEventListener('error', done, { once: true }); setTimeout(done, 15000); }).then(function () {
          try { var a = audio(); m.gain = a.createGain(); a.createMediaElementSource(v).connect(m.gain); m.gain.connect(master); m.gain.gain.value = 0; } catch (e) { m.gain = null; }
          return m;
        });
      }
      var im = new Image(); im.src = m.url; m.el = im;
      return new Promise(function (ok) { im.onload = function () { ok(m); }; im.onerror = function () { ok(m); }; });
    }).catch(function () { m.failed = true; return m; });
    m.ready.then(function () { redraw(); thumbs(); });
    return m.ready;
  }
  function loadAll() {
    var p = S.proj, list = p.scenes.map(function (s) { return load(s.src); });
    if (p.audio.music && p.audio.music.kind === 'studio') list.push(load({ kind: 'studio', id: p.audio.music.id, type: 'audio' }));
    if (p.audio.voice) list.push(load({ kind: 'studio', id: p.audio.voice.id, type: 'audio' }));
    return Promise.all(list);
  }
  function el(src) { var m = media[mkey(src)]; return m && m.el && !m.failed ? m.el : null; }

  // ---------- renderer ----------
  function size(fmt, q) { var f = FORMATS[fmt] || FORMATS.reel; q = q || 1; return { w: Math.round(f.w * q / 2) * 2, h: Math.round(f.h * q / 2) * 2 }; }
  function filterStr(l, extra) { return 'brightness(' + l.b + '%) contrast(' + l.c + '%) saturate(' + (l.bw ? 0 : l.s) + '%)' + (l.bw ? ' grayscale(1)' : '') + (l.blur ? ' blur(' + l.blur + 'px)' : '') + (extra || ''); }
  function drawMedia(c, W, H, s, lt, look) {
    var e = el(s.src);
    var iw = e ? (e.videoWidth || e.naturalWidth || 0) : 0, ih = e ? (e.videoHeight || e.naturalHeight || 0) : 0;
    c.fillStyle = s.color || '#0F1B2D'; c.fillRect(0, 0, W, H);
    if (!e || !iw || !ih) {
      if (s.slot && !exporting) { c.save(); c.strokeStyle = 'rgba(255,255,255,.55)'; c.setLineDash([W * 0.02, W * 0.015]); c.lineWidth = Math.max(2, W * 0.006); c.strokeRect(W * 0.08, H * 0.2, W * 0.84, H * 0.5); c.fillStyle = 'rgba(255,255,255,.8)'; c.font = '600 ' + Math.round(Math.min(W, H) * 0.04) + 'px Inter, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText(T('Tap here to add a photo or video'), W / 2, H * 0.45); c.restore(); }
      return;
    }
    var q = Math.min(1, lt / Math.max(0.1, s.dur)), z = s.zoom, dx = s.panX, dy = s.panY;
    if (s.motion === 'in') z *= 1 + 0.12 * q;
    else if (s.motion === 'out') z *= 1.12 - 0.12 * q;
    else if (s.motion === 'left') { z *= 1.12; dx += 0.8 - 1.6 * q; }
    else if (s.motion === 'right') { z *= 1.12; dx += -0.8 + 1.6 * q; }
    var cover = Math.max(W / iw, H / ih), fitK = s.fit === 'contain' ? Math.min(W / iw, H / ih) : cover;
    if (s.fit === 'contain') { // soft background from the same picture
      c.save(); if (hasFilter) c.filter = 'blur(' + Math.round(Math.min(W, H) * 0.03) + 'px) brightness(55%)'; var bw = iw * cover * 1.1, bh = ih * cover * 1.1; c.drawImage(e, (W - bw) / 2, (H - bh) / 2, bw, bh); c.restore();
      if (!hasFilter) { c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, W, H); }
    }
    var dw = iw * fitK * z, dh = ih * fitK * z;
    var x = (W - dw) / 2 - dx * Math.max(0, (dw - W) / 2), y = (H - dh) / 2 - dy * Math.max(0, (dh - H) / 2);
    c.save(); if (hasFilter) c.filter = filterStr(look); c.drawImage(e, x, y, dw, dh); c.restore();
    if (!hasFilter && (look.bw || look.s < 60)) { c.save(); c.globalCompositeOperation = 'saturation'; c.fillStyle = 'rgba(128,128,128,' + (look.bw ? 1 : (1 - look.s / 100) * 0.8) + ')'; c.fillRect(0, 0, W, H); c.restore(); }
  }
  function drawLookOverlay(c, W, H, look, vig) {
    if (look.warm) { c.save(); c.globalCompositeOperation = 'soft-light'; c.fillStyle = look.warm > 0 ? 'rgba(255,140,40,' + (look.warm / 100) + ')' : 'rgba(40,120,255,' + (-look.warm / 100) + ')'; c.fillRect(0, 0, W, H); c.restore(); }
    if (vig) { var gr = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,' + vig + ')'); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
  }
  function wrap(c, text, maxW) {
    var out = [];
    String(text).split('\n').forEach(function (para) {
      var words = para.split(/\s+/).filter(Boolean), line = '';
      words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; });
      if (line) out.push(line);
    });
    return out.slice(0, 6);
  }
  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function drawWords(c, W, H, s, lt, font, accent) {
    if (!s.text && !s.sub) return;
    var base = Math.round(Math.min(W, H) * 0.075), F = fontOf(font);
    // While editing (paused) the words show in full; they animate when the video plays and in the export.
    var p = s.anim === 'none' || (!playing && !exporting) ? 1 : Math.min(1, lt / 0.6), ease = 1 - Math.pow(1 - p, 3);
    var text = s.text, sub = s.sub;
    if (s.anim === 'type' && (playing || exporting)) { var n = Math.floor(Math.min(1, lt / 1.2) * (text.length + sub.length)); text = text.slice(0, n); sub = sub.slice(0, Math.max(0, n - s.text.length)); }
    c.save();
    c.textAlign = 'center'; c.textBaseline = 'top';
    c.font = F[3] + ' ' + base + 'px ' + F[2];
    var lines = wrap(c, text, W * 0.82), lh = base * 1.18;
    var sb = Math.round(base * 0.55); c.font = '500 ' + sb + 'px ' + F[2];
    var slines = wrap(c, sub, W * 0.82), slh = sb * 1.3;
    var hgt = lines.length * lh + (slines.length ? slines.length * slh + base * 0.25 : 0);
    var y = s.pos === 'top' ? H * 0.1 : s.pos === 'middle' ? (H - hgt) / 2 : H * 0.9 - hgt;
    if (s.anim === 'rise') y += (1 - ease) * base * 1.2;
    c.globalAlpha = s.anim === 'fade' || s.anim === 'rise' ? ease : 1;
    if (s.anim === 'pop') { var k = p < 1 ? 0.6 + 0.5 * Math.sin(p * Math.PI * 0.75) : 1; c.translate(W / 2, y + hgt / 2); c.scale(k, k); c.translate(-W / 2, -(y + hgt / 2)); }
    var ts = s.textStyle, pad = base * 0.35, maxw = 0;
    c.font = F[3] + ' ' + base + 'px ' + F[2]; lines.forEach(function (l) { maxw = Math.max(maxw, c.measureText(l).width); });
    c.font = '500 ' + sb + 'px ' + F[2]; slines.forEach(function (l) { maxw = Math.max(maxw, c.measureText(l).width); });
    if (ts === 'box') { c.fillStyle = 'rgba(15,27,45,.78)'; roundRect(c, (W - maxw) / 2 - pad, y - pad, maxw + pad * 2, hgt + pad * 2, pad * 0.6); c.fill(); }
    if (ts === 'banner') { c.fillStyle = accent; c.fillRect(0, y - pad, W, hgt + pad * 2); }
    if (ts === 'tag') { c.fillStyle = accent; roundRect(c, (W - maxw) / 2 - pad * 1.4, y - pad, maxw + pad * 2.8, hgt + pad * 2, (hgt + pad * 2) / 2.2); c.fill(); }
    var dark = ts === 'banner' || ts === 'tag' || ts === 'ink';
    var fill = dark ? '#0F1B2D' : '#ffffff';
    function line(t, yy, sz, wt) {
      c.font = wt + ' ' + sz + 'px ' + F[2];
      if (ts === 'shadow') { c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = sz * 0.35; c.shadowOffsetY = sz * 0.06; }
      if (ts === 'glow') { c.shadowColor = accent; c.shadowBlur = sz * 0.6; }
      if (ts === 'outline') { c.lineJoin = 'round'; c.lineWidth = sz * 0.14; c.strokeStyle = '#000'; c.strokeText(t, W / 2, yy); }
      c.fillStyle = fill; c.fillText(t, W / 2, yy);
      c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
    }
    lines.forEach(function (l, i) { line(l, y + i * lh, base, F[3]); });
    var sy = y + lines.length * lh + (lines.length ? base * 0.25 : 0);
    slines.forEach(function (l, i) { line(l, sy + i * slh, sb, '500'); });
    c.restore();
  }
  function drawBadge(c, W, H) {
    var sz = Math.round(Math.min(W, H) * 0.032), txt = ES ? 'Foto de muestra' : 'Sample photo';
    c.save(); c.font = '700 ' + sz + 'px Inter, system-ui, sans-serif'; var w = c.measureText(txt).width + sz * 1.2;
    c.fillStyle = 'rgba(15,27,45,.85)'; roundRect(c, sz * 0.8, sz * 0.8, w, sz * 1.8, sz * 0.4); c.fill();
    c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(txt, sz * 1.4, sz * 1.7); c.restore();
  }
  function drawLogo(c, W, H, corner) {
    var im = S.logoImg; if (!im || !im.naturalWidth) return;
    var bw = Math.min(W, H) * 0.2, bh = bw * im.naturalHeight / im.naturalWidth, m = Math.min(W, H) * 0.035;
    if (bh > Math.min(W, H) * 0.14) { bh = Math.min(W, H) * 0.14; bw = bh * im.naturalWidth / im.naturalHeight; }
    var x = corner[1] === 'l' ? m : W - bw - m, y = corner[0] === 't' ? m : H - bh - m;
    if (corner[0] === 't' && corner[1] === 'l' && S.proj.scenes.some(function (s) { return s.label || s.src.ai; })) y += Math.min(W, H) * 0.08; // keep clear of "Sample photo"
    c.save(); c.globalAlpha = 0.92; c.drawImage(im, x, y, bw, bh); c.restore();
  }
  function drawEnd(c, W, H, lt) {
    var b = S.proj.brand, F = fontOf(S.proj.font), p = Math.min(1, lt / 0.6), base = Math.round(Math.min(W, H) * 0.085);
    c.fillStyle = b.color; c.fillRect(0, 0, W, H);
    c.fillStyle = b.accent; c.fillRect(W * 0.3, H * 0.62, W * 0.4 * p, Math.max(4, H * 0.006));
    c.save(); c.globalAlpha = p;
    var im = S.logoImg;
    if (b.logo && im && im.naturalWidth) { var lw = Math.min(W, H) * 0.42, lh = lw * im.naturalHeight / im.naturalWidth; if (lh > H * 0.22) { lh = H * 0.22; lw = lh * im.naturalWidth / im.naturalHeight; } c.drawImage(im, (W - lw) / 2, H * 0.36 - lh, lw, lh); }
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.font = F[3] + ' ' + base + 'px ' + F[2];
    wrap(c, b.endText, W * 0.84).forEach(function (l, i) { c.fillText(l, W / 2, H * 0.5 + i * base * 1.15); });
    c.font = '500 ' + Math.round(base * 0.55) + 'px ' + F[2]; c.fillStyle = 'rgba(255,255,255,.9)';
    wrap(c, b.endSub, W * 0.84).forEach(function (l, i) { c.fillText(l, W / 2, H * 0.7 + i * base * 0.75); });
    c.restore();
  }
  function drawScene(c, W, H, s, lt) {
    var st = styleOf(S.proj.style);
    drawMedia(c, W, H, s, lt, s.look);
    drawLookOverlay(c, W, H, s.look, st.vig);
    drawWords(c, W, H, s, lt, S.proj.font, S.proj.brand.accent);
    if (s.label || s.src.ai) drawBadge(c, W, H);
  }
  function render(c, W, H, t) {
    var p = S.proj, a = sceneAt(t);
    c.save(); c.clearRect(0, 0, W, H);
    if (a.end) {
      var prevS = p.scenes[p.scenes.length - 1];
      if (prevS && a.lt < TRANS_T) { drawScene(c, W, H, prevS, prevS.dur); c.globalAlpha = a.lt / TRANS_T; }
      drawEnd(c, W, H, a.lt); c.globalAlpha = 1;
    } else if (a.s) {
      var s = a.s, prev = p.scenes[a.i - 1], k = a.lt / TRANS_T;
      if (prev && s.trans !== 'cut' && k < 1) {
        var e = k * k * (3 - 2 * k);
        if (s.trans === 'fade') { drawScene(c, W, H, prev, prev.dur); c.globalAlpha = e; drawScene(c, W, H, s, a.lt); }
        else if (s.trans === 'slide') { c.save(); c.translate(-e * W, 0); drawScene(c, W, H, prev, prev.dur); c.restore(); c.save(); c.translate((1 - e) * W, 0); drawScene(c, W, H, s, a.lt); c.restore(); }
        else if (s.trans === 'zoom') { drawScene(c, W, H, prev, prev.dur); c.save(); c.globalAlpha = e; var z = 1.25 - 0.25 * e; c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-W / 2, -H / 2); drawScene(c, W, H, s, a.lt); c.restore(); }
        else if (s.trans === 'wipe') { drawScene(c, W, H, prev, prev.dur); c.save(); c.beginPath(); c.rect(0, 0, W * e, H); c.clip(); drawScene(c, W, H, s, a.lt); c.restore(); c.fillStyle = '#fff'; c.fillRect(W * e - 2, 0, 4, H); }
        c.globalAlpha = 1;
      } else drawScene(c, W, H, s, a.lt);
      if (p.brand.logo) drawLogo(c, W, H, p.brand.corner);
    } else { c.fillStyle = '#0F1B2D'; c.fillRect(0, 0, W, H); }
    if ((playing || exporting) && p.audio.fadeOut && t > total() - 0.6) { c.fillStyle = 'rgba(0,0,0,' + Math.min(1, (t - (total() - 0.6)) / 0.6) + ')'; c.fillRect(0, 0, W, H); }
    c.restore();
  }
  var playT = 0;
  function redraw() { if (!S.proj || playing) return; render(g, cv.width, cv.height, playT); timeUi(); }
  function timeUi() { var tt = total(); $('tm').textContent = fmtT(playT) + ' / ' + fmtT(tt); if (!scrubbing) $('scrub').value = tt ? Math.round(playT / tt * 1000) : 0; }

  // ---------- video sync ----------
  function syncVideos(t, hard) {
    var p = S.proj, a = sceneAt(t), want = {};
    function keep(s, lt) {
      if (!s || s.src.type !== 'video') return;
      var m = media[mkey(s.src)]; if (!m || !m.el) return;
      var v = m.el, target = Math.min(s.trimIn + lt, (v.duration || 1e9) - 0.05);
      want[mkey(s.src)] = 1;
      if (m.gain) m.gain.gain.value = s.mute ? 0 : p.audio.clipVol * duckFor(t, true);
      if (!playing) { if (Math.abs(v.currentTime - target) > 0.04 || hard) { try { v.currentTime = target; } catch (e) {} } return; }
      if (lt >= (v.duration || 1e9) - s.trimIn - 0.05) { if (!v.paused) v.pause(); return; } // hold last frame
      if (v.paused) { try { v.currentTime = target; } catch (e) {} var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      else if (Math.abs(v.currentTime - target) > 0.3) { try { v.currentTime = target; } catch (e) {} }
    }
    if (a.s) keep(a.s, a.lt);
    if (a.s && a.lt < TRANS_T && p.scenes[a.i - 1] && a.s.trans !== 'cut') { var pv = p.scenes[a.i - 1]; if (!want[mkey(pv.src)]) { var m = media[mkey(pv.src)]; if (m && m.type === 'video' && m.el && !m.el.paused) m.el.pause(); want[mkey(pv.src)] = 1; } }
    Object.keys(media).forEach(function (k) { var m = media[k]; if (m.el && m.type === 'video' && !want[k]) { if (!m.el.paused) m.el.pause(); if (m.gain) m.gain.gain.value = 0; } });
  }
  function duckFor(t, clip) {
    var v = S.proj.audio.voice, vm = v && media['studio:' + v.id];
    if (!vm || !vm.buf || !S.proj.audio.duck) return 1;
    return t >= v.at && t < v.at + vm.buf.duration ? (clip ? 0.25 : 0.3) : 1;
  }

  // ---------- sound ----------
  var beatCache = {};
  function beat(name, seconds) {
    seconds = Math.ceil(Math.max(8, seconds) / 10) * 10;
    var k = name + ':' + seconds;
    if (beatCache[k]) return beatCache[k];
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, sr = 44100;
    var o = new OAC(2, sr * seconds, sr);
    var cfg = { calm: { bpm: 72, drums: 0, pad: 0.07, pluck: 0.09, bass: 0 }, upbeat: { bpm: 116, drums: 1, pad: 0.04, pluck: 0.05, bass: 0.22 }, bright: { bpm: 104, drums: 0.6, pad: 0.03, pluck: 0.1, bass: 0.12 }, steady: { bpm: 84, drums: 0.7, pad: 0.06, pluck: 0.04, bass: 0.2, lo: 1 }, drive: { bpm: 126, drums: 1.1, pad: 0.05, pluck: 0.06, bass: 0.28 } }[name] || { bpm: 100, drums: 1, pad: 0.05, pluck: 0.05, bass: 0.2 };
    var beatLen = 60 / cfg.bpm, bar = beatLen * 4;
    var out = o.createGain(); out.gain.value = 0.8; out.connect(o.destination);
    var noise = o.createBuffer(1, sr, sr), nd = noise.getChannelData(0); for (var i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    // I–V–vi–IV in C, the friendliest progression there is.
    var CH = [[261.63, 329.63, 392.0], [196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]];
    var lp = o.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cfg.lo ? 900 : 1800; lp.connect(out);
    function env(node, t, a, peak, d) { node.gain.setValueAtTime(0.0001, t); node.gain.linearRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
    function kick(t) { var os = o.createOscillator(), gn = o.createGain(); os.frequency.setValueAtTime(150, t); os.frequency.exponentialRampToValueAtTime(45, t + 0.12); env(gn, t, 0.005, 0.9 * cfg.drums, 0.3); os.connect(gn); gn.connect(out); os.start(t); os.stop(t + 0.4); }
    function hiss(t, hp, peak, d) { var sN = o.createBufferSource(), f = o.createBiquadFilter(), gn = o.createGain(); sN.buffer = noise; f.type = 'highpass'; f.frequency.value = hp; env(gn, t, 0.002, peak * cfg.drums, d); sN.connect(f); f.connect(gn); gn.connect(out); sN.start(t, Math.random() * 0.5); sN.stop(t + d + 0.05); }
    function tone(t, fr, type, peak, a, d, dest) { var os = o.createOscillator(), gn = o.createGain(); os.type = type; os.frequency.value = fr; env(gn, t, a, peak, d); os.connect(gn); gn.connect(dest || out); os.start(t); os.stop(t + a + d + 0.05); }
    for (var b = 0, t0 = 0; t0 < seconds; b++, t0 = b * bar) {
      var ch = CH[b % 4];
      if (cfg.pad) ch.forEach(function (fr) { tone(t0, fr, 'sawtooth', cfg.pad, 0.25, bar - 0.2, lp); tone(t0, fr * 1.005, 'triangle', cfg.pad, 0.25, bar - 0.2, lp); });
      for (var q = 0; q < 8; q++) {
        var t = t0 + q * beatLen / 2;
        if (t >= seconds) break;
        if (cfg.pluck) tone(t, ch[q % 3] * (q % 4 === 3 ? 2 : 1), 'triangle', cfg.pluck, 0.005, 0.28);
        if (cfg.bass && q % 2 === 0) tone(t, ch[0] / 2, 'triangle', cfg.bass, 0.01, beatLen * 0.8);
        if (cfg.drums) {
          if (q % 4 === 0 || (name === 'drive' && q % 2 === 0) || (name === 'steady' && q === 5)) kick(t);
          if (q === 2 || q === 6) hiss(t, 1200, 0.45, 0.16);
          hiss(t + (name === 'steady' && q % 2 ? beatLen * 0.08 : 0), 7000, 0.12, 0.05);
        }
      }
    }
    beatCache[k] = new Promise(function (ok) { var r = o.startRendering(); if (r && r.then) r.then(ok); else o.oncomplete = function (e) { ok(e.renderedBuffer); }; });
    return beatCache[k];
  }
  var running = [];
  function musicBuffer() {
    var mu = S.proj.audio.music;
    if (!mu) return Promise.resolve(null);
    if (mu.kind === 'beat') return beat(mu.beat, total() + 1);
    return load({ kind: 'studio', id: mu.id, type: 'audio' }).then(function (m) { return m && m.buf; });
  }
  function startSound(t0) {
    var a = audio(), now = a.currentTime + 0.05, p = S.proj, tt = total();
    return musicBuffer().then(function (buf) {
      if (!playing) return;
      if (buf) {
        var src = a.createBufferSource(), gn = a.createGain(); src.buffer = buf; src.loop = true; src.connect(gn); gn.connect(master);
        var vol = p.audio.musicVol, v = p.audio.voice, vm = v && media['studio:' + v.id];
        gn.gain.setValueAtTime(vol * duckFor(t0), now);
        if (vm && vm.buf && p.audio.duck) {
          var vs = v.at - t0, ve = v.at + vm.buf.duration - t0;
          if (vs > 0) { gn.gain.setValueAtTime(vol, now + vs - 0.3); gn.gain.linearRampToValueAtTime(vol * 0.3, now + vs); }
          if (ve > 0) { gn.gain.setValueAtTime(vol * 0.3, now + ve); gn.gain.linearRampToValueAtTime(vol, now + ve + 0.4); }
        }
        if (p.audio.fadeOut) { var fs = tt - 1.5 - t0; if (fs > 0) { gn.gain.setValueAtTime(vol, now + fs); } gn.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.05, tt - t0)); }
        src.start(now, ((p.audio.music.start || 0) + t0) % buf.duration);
        running.push(src);
      }
      var v2 = p.audio.voice, vm2 = v2 && media['studio:' + v2.id];
      if (vm2 && vm2.buf && t0 < v2.at + vm2.buf.duration) {
        var vsrc = a.createBufferSource(), vg = a.createGain(); vsrc.buffer = vm2.buf; vg.gain.value = p.audio.voiceVol; vsrc.connect(vg); vg.connect(master);
        vsrc.start(now + Math.max(0, v2.at - t0), Math.max(0, t0 - v2.at));
        running.push(vsrc);
      }
    });
  }
  function stopSound() { running.forEach(function (s) { try { s.stop(); } catch (e) {} }); running = []; }

  // ---------- playback ----------
  var playing = false, playStart = 0, raf = 0, onEnd = null;
  function unlockVideos() { Object.keys(media).forEach(function (k) { var m = media[k]; if (m.el && m.type === 'video' && !m.unlocked) { m.unlocked = 1; var pr = m.el.play(); if (pr && pr.then) pr.then(function () { m.el.pause(); }).catch(function () {}); } }); }
  function play(from, done) {
    if (!S.proj || !S.proj.scenes.length) return;
    var a = audio(); if (a.state === 'suspended') a.resume();
    unlockVideos();
    if (from == null) from = playT >= total() - 0.05 ? 0 : playT;
    playing = true; onEnd = done || null; $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', T('Pause'));
    return loadAll().then(function () {
      syncVideos(from, true);
      playStart = a.currentTime - from + 0.05;
      return startSound(from);
    }).then(function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); });
  }
  function tick() {
    if (!playing) return;
    var t = audio().currentTime - playStart, tt = total();
    if (t >= tt) { playT = exporting ? tt : 0; stop(); if (onEnd) { var f = onEnd; onEnd = null; f(); } return; }
    playT = Math.max(0, t);
    syncVideos(playT);
    render(g, cv.width, cv.height, playT);
    timeUi();
    if (exporting) progress(playT / tt);
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    playing = false; cancelAnimationFrame(raf); stopSound();
    Object.keys(media).forEach(function (k) { var m = media[k]; if (m.el && m.type === 'video' && !m.el.paused) m.el.pause(); });
    $('play').textContent = '▶'; $('play').setAttribute('aria-label', T('Play'));
    redraw();
  }
  function seek(t) { playT = clamp(t, 0, total()); syncVideos(playT, true); redraw(); var a = sceneAt(playT); if (a.s && a.s.src.type === 'video') { var m = media[mkey(a.s.src)]; if (m && m.el) m.el.addEventListener('seeked', redraw, { once: true }); } }
  function seekScene(i) { var a = 0; for (var k = 0; k < i; k++) a += S.proj.scenes[k].dur; seek(a + Math.min(0.6, S.proj.scenes[i] ? S.proj.scenes[i].dur / 2 : 0)); }

  // ---------- export ----------
  var recorder = null, outBlob = null, outName = '', outSaved = null;
  function pickMime() {
    if (!window.MediaRecorder) return null;
    var list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  function progress(f) { $('progBar').style.width = Math.round(f * 100) + '%'; $('progTxt').textContent = T('Making your video...') + ' ' + Math.round(f * 100) + '%'; }
  function makeVideo() {
    if (!S.proj.scenes.length) return;
    var mime = pickMime();
    if (mime === null || !cv.captureStream) { alertMsg(T('This browser cannot make videos. Use Chrome, Edge, or Safari on a newer iPhone.')); return; }
    stop();
    var q = Number($('q').value) || 1, sz = size(S.proj.format, q), keep = { w: cv.width, h: cv.height };
    $('make').disabled = true; $('prog').classList.remove('hide'); $('out').classList.add('hide'); progress(0);
    exporting = true;
    loadAll().then(function () { return musicBuffer(); }).then(function () {
      cv.width = sz.w; cv.height = sz.h;
      var a = audio(); if (a.state === 'suspended') a.resume();
      if (!recDest) recDest = a.createMediaStreamDestination();
      master.connect(recDest); speaker.gain.value = 0;
      var stream = cv.captureStream(30), tracks = stream.getVideoTracks().concat(recDest.stream.getAudioTracks());
      var ms = new MediaStream(tracks), chunks = [];
      recorder = new MediaRecorder(ms, mime ? { mimeType: mime, videoBitsPerSecond: q > 1 ? 8000000 : 5000000, audioBitsPerSecond: 160000 } : undefined);
      recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = function () {
        exporting = false; try { master.disconnect(recDest); } catch (e) {} speaker.gain.value = 1;
        cv.width = keep.w; cv.height = keep.h; seekScene(S.sel);
        $('make').disabled = false; $('prog').classList.add('hide');
        if (recorder && recorder.cancelled) { recorder = null; return; }
        recorder = null;
        var type = (chunks[0] && chunks[0].type) || mime || 'video/webm';
        var blob = new Blob(chunks, { type: type.split(';')[0] });
        showOut(blob, (S.proj.name || 'video').replace(/[^\p{L}\p{N}\- ]+/gu, '') + (/mp4/.test(type) ? '.mp4' : '.webm'));
      };
      recorder.start(250);
      play(0, function () { setTimeout(function () { if (recorder && recorder.state !== 'inactive') recorder.stop(); }, 300); });
    }).catch(function (e) { exporting = false; speaker && (speaker.gain.value = 1); cv.width = keep.w; cv.height = keep.h; $('make').disabled = false; $('prog').classList.add('hide'); alertMsg(e.message || T('Something went wrong.')); });
  }
  function cancelExport() { if (recorder) { recorder.cancelled = true; stop(); if (recorder.state !== 'inactive') recorder.stop(); } }
  function stillPicture() {
    stop();
    var q = Number($('q').value) || 1, sz = size(S.proj.format, Math.max(1.5, q)), c = document.createElement('canvas');
    c.width = sz.w; c.height = sz.h;
    exporting = true; render(c.getContext('2d'), sz.w, sz.h, playT); exporting = false;
    c.toBlob(function (b) { showOut(b, (S.proj.name || 'picture').replace(/[^\p{L}\p{N}\- ]+/gu, '') + '.png'); }, 'image/png');
  }
  function showOut(blob, name) {
    outBlob = blob; outName = name; outSaved = null;
    var u = URL.createObjectURL(blob), box = $('outMedia');
    box.innerHTML = /^image\//.test(blob.type) ? '<img alt="">' : '<video controls playsinline></video>';
    box.firstChild.src = u;
    $('outInfo').textContent = T('Ready:') + ' ' + name + ' (' + (blob.size / 1048576).toFixed(1) + ' MB).' + (/webm/.test(name) ? ' ' + T('WebM plays on computers and Android. iPhones and some apps need MP4: make the video in Safari or a newer Chrome to get MP4.') : '');
    $('out').classList.remove('hide'); $('pubBox').classList.add('hide');
    $('share').disabled = !(navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] }));
    $('out').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function saveOut() {
    if (outSaved) return Promise.resolve(outSaved);
    var ai = S.proj.scenes.some(function (s) { return s.src.ai || s.label; });
    $('saveOut').disabled = true; $('saveOut').textContent = T('Saving...');
    return upload(new File([outBlob], outName, { type: outBlob.type }), { ai: ai, made: true }).then(function (it) { outSaved = it; $('saveOut').textContent = T('Saved to my Studio'); return it; }).catch(function (e) { $('saveOut').disabled = false; $('saveOut').textContent = T('Save to my Studio'); alertMsg(e.message); throw e; });
  }
  function alertMsg(m) { $('prog').classList.add('hide'); $('lenMsg').textContent = m; }

  // ---------- upload ----------
  function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 600000) return Promise.resolve(file);
    return new Promise(function (ok) {
      var im = new Image(), u = URL.createObjectURL(file);
      im.onload = function () {
        var k = Math.min(1, 2160 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(u); ok(b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file); }, 'image/jpeg', 0.88);
      };
      im.onerror = function () { ok(file); };
      im.src = u;
    });
  }
  function upload(file, o) {
    o = o || {};
    if (/\.(heic|heif)$/i.test(file.name) || /heic|heif/i.test(file.type)) return Promise.reject(new Error(T('iPhone HEIC photos do not open in this browser. On the iPhone, add them from the phone itself (it changes them to JPG), or set Settings > Camera > Formats > Most Compatible.')));
    return shrink(file).then(function (f) {
      var fd = new FormData(); fd.append('file', f); fd.append('name', o.name || f.name || 'file'); if (o.ai) fd.append('ai', '1'); if (o.made) fd.append('made', '1');
      return fetch(API, { method: 'POST', body: fd }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || T('Could not save.')); return j; }); });
    }).then(function (j) { S.data.media.unshift(j.item); if (j.storage) storageMsg(j.storage); return j.item; });
  }
  function storageMsg(st) { $('storage').textContent = st.message || (T('Storage used:') + ' ' + st.percent + '%'); }

  // ---------- picker ----------
  var pick = { want: 'visual', src: 'studio', cb: null, multi: false, chosen: [] };
  function openPicker(want, cb, multi) {
    pick.want = want; pick.cb = cb; pick.src = 'studio'; pick.multi = !!multi; pick.chosen = [];
    useBtn();
    $('pkT').textContent = want === 'audio' ? T('Pick a sound') : want === 'any' ? T('My media') : T('Pick a picture or video');
    $('upFile').accept = want === 'audio' ? 'audio/*,' + AUD_EXT : want === 'any' ? 'image/*,video/*,audio/*,' + PIC_EXT + ',' + VID_EXT + ',' + AUD_EXT : 'image/*,video/*,' + PIC_EXT + ',' + VID_EXT;
    $('pkAi').parentNode.classList.toggle('hide', want === 'audio');
    [].forEach.call($('pkTabs').children, function (b) { b.classList.toggle('hide', want === 'audio' && b.getAttribute('data-src') !== 'studio'); });
    $('picker').classList.remove('hide'); listPicker();
  }
  function useBtn() { var n = pick.chosen.length; $('pkUse').classList.toggle('hide', !pick.multi); $('pkUse').disabled = !n; $('pkUse').textContent = T('Use these') + ' (' + n + ')'; }
  function chosenHas(m) { return pick.chosen.some(function (z) { return z.kind === m.kind && z.id === m.id; }); }
  function closePicker() { $('picker').classList.add('hide'); $('pkList').innerHTML = ''; }
  function listPicker() {
    [].forEach.call($('pkTabs').children, function (b) { b.setAttribute('aria-selected', b.getAttribute('data-src') === pick.src ? 'true' : 'false'); });
    var items = S.data.media.filter(function (m) { return m.kind === pick.src && (pick.want === 'any' || (pick.want === 'audio' ? m.type === 'audio' : m.type !== 'audio')); });
    var box = $('pkList'); box.innerHTML = '';
    $('pkMsg').textContent = items.length ? '' : (pick.src === 'photo' ? T('No job photos yet. Add photos to a job and they show here.') : pick.src === 'marketing' ? T('No pictures in My files yet.') : T('Nothing here yet. Tap "Add from this phone or computer".'));
    if (pick.src === 'photo' && items.length) $('pkMsg').textContent = T('Only post a customer\'s home when they say yes.');
    items.forEach(function (m) {
      var b = document.createElement('button'); b.className = 'mi' + (m.type === 'audio' ? ' aud' : ''); b.type = 'button';
      var url = API + '?file=' + m.id;
      b.innerHTML = m.type === 'audio' ? '♪ ' + esc(m.name) : (m.type === 'video' ? '<video muted playsinline preload="metadata" src="' + url + '#t=0.5"></video>' : '<img loading="lazy" alt="" src="' + url + '">') + '<span class="ty">' + esc(m.type === 'video' ? T('Video') : m.made ? T('Made here') : T('Picture')) + '</span><span class="nm">' + esc(m.name) + '</span>';
      b.setAttribute('aria-label', m.name);
      if (pick.multi && chosenHas(m)) b.classList.add('on');
      b.onclick = function () {
        var cb = pick.cb; if (!cb) { window.open(url, '_blank'); return; }
        if (pick.multi) { if (chosenHas(m)) pick.chosen = pick.chosen.filter(function (z) { return !(z.kind === m.kind && z.id === m.id); }); else pick.chosen.push(m); b.classList.toggle('on', chosenHas(m)); useBtn(); return; }
        closePicker(); cb(m);
      };
      var wrapEl = document.createElement('div'); wrapEl.style.position = 'relative'; wrapEl.appendChild(b);
      if (!pick.cb && m.kind === 'studio') {
        var x = document.createElement('button'); x.type = 'button'; x.className = 'd sm'; x.textContent = '✕'; x.setAttribute('aria-label', T('Delete'));
        x.style.cssText = 'position:absolute;right:4px;top:4px;min-height:28px;padding:2px 8px';
        x.onclick = function () { if (!confirm(T('Delete this file from your Studio? Projects that use it will show an empty scene.'))) return; api({ action: 'deleteFile', id: m.id }).then(function () { S.data.media = S.data.media.filter(function (z) { return !(z.kind === 'studio' && z.id === m.id); }); listPicker(); }).catch(function (e) { $('pkMsg').textContent = e.message; }); };
        wrapEl.appendChild(x);
      }
      box.appendChild(wrapEl);
    });
  }
  function doUploads(files) {
    files = [].slice.call(files || []);
    if (!files.length) return Promise.resolve([]);
    var done = [], i = 0, ai = $('pkAi').checked;
    $('upProg').classList.remove('hide');
    function next() {
      if (i >= files.length) { $('upProg').classList.add('hide'); return done; }
      var f = files[i]; $('upTxt').textContent = T('Adding') + ' ' + (i + 1) + ' / ' + files.length + ': ' + f.name; $('upBar').style.width = Math.round(i / files.length * 100) + '%';
      return upload(f, { ai: ai }).then(function (it) { done.push(it); }).catch(function (e) { $('pkMsg').textContent = f.name + ': ' + e.message; }).then(function () { i++; return next(); });
    }
    return next();
  }

  // ---------- editor UI ----------
  function cur() { return S.proj.scenes[S.sel]; }
  function thumbs() {
    if (!S.proj || $('editor').classList.contains('hide')) return;
    var strip = $('strip'); strip.innerHTML = '';
    var f = size(S.proj.format, 1), tw = S.proj.format === 'wide' ? 112 : S.proj.format === 'square' ? 72 : 56, th = Math.round(tw * f.h / f.w);
    S.proj.scenes.forEach(function (s, i) {
      var b = document.createElement('button'); b.className = 'th' + (i === S.sel ? ' on' : ''); b.type = 'button'; b.setAttribute('aria-label', T('Scene') + ' ' + (i + 1));
      var c = document.createElement('canvas'); c.width = tw * 2; c.height = th * 2; c.style.width = tw + 'px'; c.style.height = th + 'px';
      var x = c.getContext('2d'); x.scale(tw * 2 / f.w, th * 2 / f.h); drawScene(x, f.w, f.h, s, Math.min(1, s.dur));
      b.appendChild(c); var sp = document.createElement('span'); sp.textContent = (i + 1) + ' · ' + s.dur + 's'; b.appendChild(sp);
      b.onclick = function () { S.sel = i; fill(); seekScene(i); thumbs(); };
      strip.appendChild(b);
    });
    var add = document.createElement('button'); add.className = 'addth'; add.type = 'button'; add.textContent = '+'; add.setAttribute('aria-label', T('Add scenes'));
    add.style.height = th + 'px';
    add.onclick = addScenes; strip.appendChild(add);
  }
  function addScenes() {
    if (S.proj.scenes.length >= 40) { $('lenMsg').textContent = T('A project can have up to 40 scenes.'); return; }
    openPicker('visual', function (list) { addMany(list); seekScene(S.sel); }, true);
  }
  function sceneFrom(m, base) {
    var s = base ? Object.assign({}, base) : newScene({ text: '', motion: m.type === 'video' ? 'none' : 'in' });
    s.src = { kind: m.kind, id: m.id, type: m.type === 'video' ? 'video' : 'image', ai: !!m.ai, name: m.name || '' };
    s.slot = false; if (m.ai) s.label = true;
    if (m.type === 'video') { s.motion = 'none'; s.trimIn = 0; }
    return s;
  }
  function fitVideoDur(s) { var e = el(s.src); if (e && e.duration && isFinite(e.duration)) { s.dur = Math.max(0.5, Math.min(Math.round((e.duration - s.trimIn) * 2) / 2, 15)); fill(); thumbs(); changed(); } }
  function fill() {
    var p = S.proj, s = cur();
    $('pname').value = p.name;
    $('sceneBox').classList.toggle('hide', !s);
    if (s) {
      $('dur').value = s.dur; $('trim').value = s.trimIn; $('trimWrap').classList.toggle('hide', s.src.type !== 'video');
      $('fit').value = s.fit; $('zoom').value = s.zoom; $('motion').value = s.motion; $('panX').value = s.panX; $('panY').value = s.panY;
      $('trans').value = s.trans; $('trans').parentNode && ($('transWrap').classList.toggle('hide', S.sel === 0)); $('mute').checked = s.mute; $('mute').parentNode.classList.toggle('hide', s.src.type !== 'video');
      $('label').checked = s.label || s.src.ai; $('label').disabled = !!s.src.ai; $('bgcol').value = s.color;
      $('txt').value = s.text; $('sub').value = s.sub; $('pos').value = s.pos; $('anim').value = s.anim;
      [].forEach.call($('tstyles').children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === s.textStyle ? 'true' : 'false'); });
      $('lb').value = s.look.b; $('lc').value = s.look.c; $('ls').value = s.look.s; $('lw').value = s.look.warm; $('lbl').value = s.look.blur; $('lbw').checked = s.look.bw;
      $('left').disabled = S.sel === 0; $('right').disabled = S.sel >= p.scenes.length - 1; $('del').disabled = p.scenes.length < 2;
    }
    $('font').value = p.font;
    [].forEach.call($('styles').children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === p.style ? 'true' : 'false'); });
    var mu = p.audio.music;
    [].forEach.call($('beats').children, function (b) { b.setAttribute('aria-pressed', mu && mu.kind === 'beat' && mu.beat === b.getAttribute('data-v') ? 'true' : 'false'); });
    $('musicName').textContent = !mu ? T('No music.') : mu.kind === 'beat' ? T('PaintersMax beat:') + ' ' + T(nameOf(BEATS, mu.beat)) : T('My song:') + ' ' + mu.name;
    $('mv').value = p.audio.musicVol; $('vv').value = p.audio.voiceVol; $('cvv').value = p.audio.clipVol; $('duck').checked = p.audio.duck; $('fade').checked = p.audio.fadeOut;
    $('voiceName').textContent = p.audio.voice ? T('Voice:') + ' ' + p.audio.voice.name : T('No voice yet.');
    $('va').value = p.audio.voice ? p.audio.voice.at : 0; $('va').disabled = !p.audio.voice;
    $('logoOn').checked = p.brand.logo; $('logoOn').disabled = !S.logo; $('corner').value = p.brand.corner;
    $('logoMsg').textContent = S.logo ? T('Uses the logo you picked in Logo studio.') : T('No logo yet. Pick or upload one in Logo studio, then come back.');
    $('endOn').checked = p.brand.endCard; $('endT').value = p.brand.endText; $('endS').value = p.brand.endSub; $('bc').value = p.brand.color; $('ac').value = p.brand.accent;
    var tt = total(), max = S.data.limits.maxSeconds;
    $('lenMsg').textContent = T('Length:') + ' ' + fmtT(tt) + ' · ' + T('Your plan makes videos up to') + ' ' + fmtT(max) + '.';
    timeUi();
  }
  function nameOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i][0] === id) return list[i][1]; return id; }
  function bindScene(id, key, conv, after) {
    $(id).addEventListener('input', function () { var s = cur(); if (!s) return; s[key] = conv(this); if (after) after(s); changed(); if (key !== 'text' && key !== 'sub') thumbsSoon(); });
  }
  var thTimer = 0; function thumbsSoon() { clearTimeout(thTimer); thTimer = setTimeout(thumbs, 300); }
  function num(lo, hi) { return function (e) { var v = Number(e.value); return isFinite(v) ? clamp(v, lo, hi) : lo; }; }
  function val(e) { return e.value; }
  function chk(e) { return e.checked; }
  function setupEditor() {
    TSTYLES.forEach(function (t) { var b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = T(t[1]); b.setAttribute('data-v', t[0]); b.onclick = function () { cur().textStyle = t[0]; fill(); changed(); thumbsSoon(); }; $('tstyles').appendChild(b); });
    FONTS.forEach(function (f) { var o = document.createElement('option'); o.value = f[0]; o.textContent = T(f[1]); $('font').appendChild(o); });
    BEATS.forEach(function (bt) { var b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = '♪ ' + T(bt[1]); b.setAttribute('data-v', bt[0]); b.onclick = function () { S.proj.audio.music = { kind: 'beat', id: 0, beat: bt[0], name: '', start: 0 }; fill(); changed(); previewBeat(bt[0]); }; $('beats').appendChild(b); });
    STYLES.forEach(function (st) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-v', st.id);
      var c = document.createElement('canvas'); c.width = 192; c.height = 120; b.appendChild(c);
      var nm = document.createElement('b'); nm.textContent = T(st.name); b.appendChild(nm);
      b.onclick = function () { applyStyle(st.id); fill(); thumbs(); };
      $('styles').appendChild(b);
    });
    [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) {
      b.onclick = function () { var t = b.getAttribute('data-tab'); [].forEach.call(document.querySelectorAll('[data-tab]'), function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); }); [].forEach.call(document.querySelectorAll('[data-pane]'), function (p) { p.classList.toggle('hide', p.getAttribute('data-pane') !== t); }); if (t === 'style') styleThumbs(); if (t === 'export') fill(); };
    });
    bindScene('dur', 'dur', num(0.5, 60));
    bindScene('trim', 'trimIn', num(0, 3600));
    bindScene('fit', 'fit', val); bindScene('zoom', 'zoom', num(1, 3)); bindScene('motion', 'motion', val); bindScene('panX', 'panX', num(-1, 1)); bindScene('panY', 'panY', num(-1, 1));
    bindScene('trans', 'trans', val); bindScene('mute', 'mute', chk); bindScene('label', 'label', chk);
    bindScene('bgcol', 'color', val);
    bindScene('txt', 'text', val); bindScene('sub', 'sub', val); bindScene('pos', 'pos', val); bindScene('anim', 'anim', val);
    ['lb:b', 'lc:c', 'ls:s', 'lw:warm', 'lbl:blur'].forEach(function (x) { var a = x.split(':'); $(a[0]).addEventListener('input', function () { cur().look[a[1]] = Number(this.value); changed(); thumbsSoon(); }); });
    $('lbw').addEventListener('change', function () { cur().look.bw = this.checked; changed(); thumbsSoon(); });
    $('lookAll').onclick = function () { var l = cur().look; S.proj.scenes.forEach(function (s) { s.look = clone(l); }); changed(); thumbs(); };
    $('lookReset').onclick = function () { cur().look = clone(styleOf(S.proj.style).look); fill(); changed(); thumbs(); };
    $('surprise').onclick = function () { var list = STYLES.filter(function (s) { return s.id !== S.proj.style; }); applyStyle(list[Math.floor(Math.random() * list.length)].id, true); fill(); thumbs(); styleThumbs(); };
    $('font').onchange = function () { S.proj.font = this.value; changed(); thumbs(); };
    $('pname').addEventListener('input', function () { S.proj.name = this.value.slice(0, 60); changed(); });
    $('change').onclick = function () { openPicker('visual', function (m) { var s = sceneFrom(m, cur()); S.proj.scenes[S.sel] = s; load(s.src).then(function () { if (s.src.type === 'video') fitVideoDur(s); }); fill(); thumbs(); changed(); seekScene(S.sel); }); };
    $('toColor').onclick = function () { var s = cur(); s.src = { kind: 'color', id: 0, type: 'image', ai: false, name: '' }; s.slot = false; s.label = false; s.motion = 'none'; if (!s.text) { s.text = T('Your words here'); s.pos = 'middle'; } fill(); thumbs(); changed(); };
    $('left').onclick = function () { move(-1); }; $('right').onclick = function () { move(1); };
    $('dup').onclick = function () { if (S.proj.scenes.length >= 40) return; var s = clone(cur()); s.id = uid(); S.proj.scenes.splice(S.sel + 1, 0, s); S.sel++; fill(); thumbs(); changed(); };
    $('del').onclick = function () { if (S.proj.scenes.length < 2) return; S.proj.scenes.splice(S.sel, 1); S.sel = Math.max(0, S.sel - 1); fill(); thumbs(); changed(); };
    $('undo').onclick = undo; $('redo').onclick = redo;
    // sound
    $('pickSong').onclick = function () { openPicker('audio', function (m) { S.proj.audio.music = { kind: 'studio', id: m.id, beat: '', name: m.name, start: 0 }; load({ kind: 'studio', id: m.id, type: 'audio' }); fill(); changed(); }); };
    $('noMusic').onclick = function () { S.proj.audio.music = null; fill(); changed(); };
    $('pickVoice').onclick = function () { openPicker('audio', function (m) { S.proj.audio.voice = { id: m.id, name: m.name, at: 0 }; load({ kind: 'studio', id: m.id, type: 'audio' }); fill(); changed(); }); };
    $('noVoice').onclick = function () { S.proj.audio.voice = null; fill(); changed(); };
    $('va').addEventListener('input', function () { if (S.proj.audio.voice) { S.proj.audio.voice.at = clamp(Number(this.value) || 0, 0, 3600); changed(); } });
    [['mv', 'musicVol'], ['vv', 'voiceVol'], ['cvv', 'clipVol']].forEach(function (x) { $(x[0]).addEventListener('input', function () { S.proj.audio[x[1]] = Number(this.value); changed(true); }); $(x[0]).addEventListener('change', function () { changed(); }); });
    $('duck').onchange = function () { S.proj.audio.duck = this.checked; changed(); };
    $('fade').onchange = function () { S.proj.audio.fadeOut = this.checked; changed(); };
    $('recBtn').onclick = recordVoice;
    // brand
    $('logoOn').onchange = function () { S.proj.brand.logo = this.checked; changed(); };
    $('corner').onchange = function () { S.proj.brand.corner = this.value; changed(); };
    $('endOn').onchange = function () { S.proj.brand.endCard = this.checked; fill(); changed(); };
    [['endT', 'endText'], ['endS', 'endSub'], ['bc', 'color'], ['ac', 'accent']].forEach(function (x) { $(x[0]).addEventListener('input', function () { S.proj.brand[x[1]] = this.value; changed(); if (x[0] === 'ac') thumbsSoon(); }); });
    // playback
    $('play').onclick = function () { if (playing) stop(); else play(); };
    cv.addEventListener('click', function () { if (exporting) return; var a = sceneAt(playT); if (!playing && a.s && a.s.slot) { S.sel = a.i; fill(); thumbs(); $('change').click(); return; } if (playing) stop(); else play(); });
    $('scrub').addEventListener('input', function () { scrubbing = true; if (playing) stop(); seek(this.value / 1000 * total()); });
    $('scrub').addEventListener('change', function () { scrubbing = false; });
    // export
    $('make').onclick = function () { save().then(makeVideo); };
    $('still').onclick = stillPicture;
    $('cancel').onclick = cancelExport;
    $('dl').onclick = function () { var a = document.createElement('a'); a.href = URL.createObjectURL(outBlob); a.download = outName; document.body.appendChild(a); a.click(); a.remove(); };
    $('share').onclick = function () { var f = new File([outBlob], outName, { type: outBlob.type }); navigator.share({ files: [f], title: S.proj.name }).catch(function () {}); };
    $('saveOut').onclick = function () { saveOut().catch(function () {}); };
    $('pub').onclick = function () {
      $('pub').disabled = true;
      saveOut().then(function (it) { return api({ action: 'publish', id: it.id, title: S.proj.name }); }).then(function (j) { $('pubUrl').value = j.url; $('pubBox').classList.remove('hide'); refreshLinks(); }).catch(function (e) { $('outInfo').textContent = e.message; }).then(function () { $('pub').disabled = false; });
    };
    $('copy').onclick = function () { var v = $('pubUrl').value; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { $('copy').textContent = T('Copied'); }).catch(function () { $('pubUrl').select(); }); };
    $('saveFile').onclick = function () { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ paintersmaxStudio: 1, project: S.proj }, null, 1)], { type: 'application/json' })); a.download = (S.proj.name || 'project').replace(/[^\p{L}\p{N}\- ]+/gu, '') + '.json'; document.body.appendChild(a); a.click(); a.remove(); };
    $('dupProj').onclick = function () { save().then(function () { var p = clone(S.proj); p.name = (p.name + ' ' + T('(copy)')).slice(0, 60); return api({ action: 'saveProject', project: p }).then(function (j) { openProject(j.id, p); }); }).catch(function (e) { $('lenMsg').textContent = e.message; }); };
    $('delProj').onclick = function () { if (!confirm(T('Delete this project? Your pictures and videos stay in your Studio.'))) return; clearTimeout(saveTimer); var id = S.projId; (id ? api({ action: 'deleteProject', id: id }) : Promise.resolve()).then(function () { S.proj = null; S.projId = ''; goHome(); }); };
    $('back').onclick = function () { stop(); clearTimeout(saveTimer); save().then(goHome); };
    // picker
    $('pkClose').onclick = closePicker;
    $('pkUse').onclick = function () { var cb = pick.cb, list = pick.chosen.slice(); closePicker(); if (cb && list.length) cb(list); };
    $('picker').addEventListener('click', function (e) { if (e.target === this) closePicker(); });
    [].forEach.call($('pkTabs').children, function (b) { b.onclick = function () { pick.src = b.getAttribute('data-src'); listPicker(); }; });
    $('pkUpload').onclick = function () { $('upFile').click(); };
    $('upFile').onchange = function () { var fs = this.files; pick.src = 'studio'; doUploads(fs).then(function (items) { $('upFile').value = ''; if (pick.multi) { items.forEach(function (it) { if (it.type !== 'audio' && !chosenHas(it)) pick.chosen.push(it); }); useBtn(); listPicker(); return; } listPicker(); if (items.length === 1 && pick.cb && (pick.want === 'any' || (pick.want === 'audio') === (items[0].type === 'audio'))) { var cb = pick.cb; closePicker(); cb(items[0]); } else if (items.length > 1 && pick.want === 'visual' && S.proj) { closePicker(); addMany(items); } }); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePicker(); if ((e.ctrlKey || e.metaKey) && e.key === 'z' && S.proj && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); e.shiftKey ? redo() : undo(); } });
    window.addEventListener('beforeunload', function () { if (S.proj && saveTimer) save(); });
  }
  var scrubbing = false;
  function addMany(items) {
    if (!Array.isArray(items)) items = [items];
    items.filter(function (m) { return m.type !== 'audio'; }).forEach(function (m) { if (S.proj.scenes.length >= 40) return; var s = sceneFrom(m); S.proj.scenes.splice(++S.sel, 0, s); load(s.src).then(function () { if (s.src.type === 'video') fitVideoDur(s); }); });
    fill(); thumbs(); changed();
  }
  function move(d) { var a = S.proj.scenes, i = S.sel, j = i + d; if (j < 0 || j >= a.length) return; var t = a[i]; a[i] = a[j]; a[j] = t; S.sel = j; fill(); thumbs(); changed(); seekScene(j); }
  function styleThumbs() {
    var s = cur(); if (!s) return;
    [].forEach.call($('styles').children, function (b) {
      var st = styleOf(b.getAttribute('data-v')), c = b.querySelector('canvas'), x = c.getContext('2d'), f = size(S.proj.format, 1);
      var tmp = Object.assign({}, s, { look: st.look, textStyle: st.ts, text: s.text || T(st.name), sub: '', anim: 'none' }), keep = { style: S.proj.style, font: S.proj.font };
      S.proj.style = st.id; S.proj.font = st.font;
      x.save(); x.clearRect(0, 0, c.width, c.height); var k = Math.max(c.width / f.w, c.height / f.h); x.translate((c.width - f.w * k) / 2, (c.height - f.h * k) / 2); x.scale(k, k); drawScene(x, f.w, f.h, tmp, 1); x.restore();
      S.proj.style = keep.style; S.proj.font = keep.font;
    });
  }
  var previewSrc = null;
  function previewBeat(name) {
    if (playing) return;
    var a = audio(); if (a.state === 'suspended') a.resume();
    if (previewSrc) { try { previewSrc.stop(); } catch (e) {} }
    beat(name, 8).then(function (buf) { var s = a.createBufferSource(), gn = a.createGain(); s.buffer = buf; gn.gain.setValueAtTime(0.7, a.currentTime); gn.gain.linearRampToValueAtTime(0.0001, a.currentTime + 6); s.connect(gn); gn.connect(a.destination); s.start(); s.stop(a.currentTime + 6); previewSrc = s; });
  }
  var rec = null;
  function recordVoice() {
    if (rec) { rec.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { $('voiceName').textContent = T('This browser cannot record. Record on your phone\'s voice app and add the file instead.'); return; }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      var mt = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].filter(function (t) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t); })[0];
      var chunks = [], started = Date.now(), timer;
      rec = new MediaRecorder(stream, mt ? { mimeType: mt } : undefined);
      rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        clearInterval(timer); stream.getTracks().forEach(function (t) { t.stop(); });
        var type = ((chunks[0] && chunks[0].type) || mt || 'audio/webm').split(';')[0], ext = /mp4/.test(type) ? 'm4a' : 'webm';
        rec = null; $('recBtn').textContent = T('● Record my voice'); $('recBtn').classList.remove('rec'); $('recTime').textContent = T('Saving...');
        var d = new Date(), name = T('Voice') + ' ' + (d.getMonth() + 1) + '-' + d.getDate() + ' ' + d.getHours() + '-' + ('0' + d.getMinutes()).slice(-2) + '.' + ext;
        upload(new File([new Blob(chunks, { type: type })], name, { type: type }), { name: name }).then(function (it) { S.proj.audio.voice = { id: it.id, name: it.name, at: Math.round(playT * 2) / 2 }; load({ kind: 'studio', id: it.id, type: 'audio' }); $('recTime').textContent = ''; fill(); changed(); }).catch(function (e) { $('recTime').textContent = e.message; });
      };
      rec.start(500);
      // Watch the video while you talk: playback starts with the recording (sound from the speaker is muted).
      speakerHold = true; audio(); speaker.gain.value = 0;
      if (S.proj.scenes.length) play(playT, function () { if (rec) rec.stop(); });
      var stopAll = rec.onstop; rec.onstop = function () { speakerHold = false; speaker.gain.value = 1; stop(); stopAll(); };
      $('recBtn').textContent = T('■ Stop'); $('recBtn').classList.add('rec');
      timer = setInterval(function () { var s = Math.floor((Date.now() - started) / 1000); $('recTime').textContent = T('Recording') + ' ' + fmtT(s); if (s >= 300 && rec) rec.stop(); }, 250);
    }).catch(function () { $('voiceName').textContent = T('The microphone is blocked. Allow it in your browser settings and try again.'); });
  }
  var speakerHold = false;

  // ---------- start screen ----------
  var newFmt = 'reel';
  function goHome() {
    stop(); S.proj = null; S.projId = '';
    $('editor').classList.add('hide'); $('home').classList.remove('hide'); $('saveSt').textContent = '';
    refresh();
    window.scrollTo(0, 0);
  }
  function refresh() {
    return fetch(API).then(function (r) { if (r.status === 401) { location.href = '/login'; throw 0; } return r.json(); }).then(function (j) {
      S.data = j;
      if (!j.allowed) { $('locked').classList.remove('hide'); $('home').classList.add('hide'); return; }
      storageMsg(j.storage);
      var box = $('projects'); box.innerHTML = '';
      $('projMsg').textContent = j.projects.length ? j.projects.length + ' / ' + j.limits.projects + ' ' + T('projects on your plan.') : T('No projects yet. Pick a starting point above.');
      j.projects.forEach(function (p) {
        var b = document.createElement('button'); b.className = 'proj'; b.type = 'button';
        b.innerHTML = esc(p.name) + '<small>' + esc(T(p.format === 'reel' ? 'Tall' : p.format === 'square' ? 'Square' : 'Wide')) + ' · ' + fmtT(p.seconds) + ' · ' + esc(showDate(p.updated)) + '</small>';
        b.onclick = function () { openProject(p.id); };
        box.appendChild(b);
      });
      renderLinks(j.links || []);
    }).catch(function (e) { if (e) $('projMsg').textContent = T('Could not load.'); });
  }
  function showDate(iso) { var d = new Date(iso); if (isNaN(d)) return ''; return ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2) + '/' + d.getFullYear(); }
  function refreshLinks() { fetch(API).then(function (r) { return r.json(); }).then(function (j) { if (j.links) { S.data.links = j.links; renderLinks(j.links); } }); }
  function renderLinks(list) {
    var box = $('links'); box.innerHTML = list.length ? '' : '<p class="muted">' + esc(T('No published links yet.')) + '</p>';
    list.forEach(function (l) {
      var d = document.createElement('div'); d.className = 'row'; d.style.margin = '6px 0';
      d.innerHTML = '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.title) + '</a><span class="muted">' + esc(showDate(l.at)) + '</span>';
      var off = document.createElement('button'); off.className = 'd sm'; off.type = 'button'; off.textContent = T('Turn off');
      off.onclick = function () { if (!confirm(T('Turn this link off? Anyone who has it will no longer see the video.'))) return; api({ action: 'unpublish', token: l.token }).then(refreshLinks); };
      var cp = document.createElement('button'); cp.className = 's sm'; cp.type = 'button'; cp.textContent = T('Copy link');
      cp.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(l.url).then(function () { cp.textContent = T('Copied'); }); };
      d.appendChild(cp); d.appendChild(off); box.appendChild(d);
    });
  }
  function startEditor() {
    $('home').classList.add('hide'); $('editor').classList.remove('hide');
    var f = size(S.proj.format, 1); cv.width = f.w; cv.height = f.h;
    S.sel = 0; S.hist = []; S.fut = []; lastSnap = snap(); undoBtns(); playT = 0;
    fill(); thumbs(); loadAll().then(function () { redraw(); thumbs(); });
    redraw(); window.scrollTo(0, 0);
  }
  function openProject(id, p) {
    var get = p ? Promise.resolve({ project: p }) : fetch(API + '?project=' + encodeURIComponent(id)).then(function (r) { return r.json(); });
    get.then(function (j) {
      if (!j.project) throw new Error(j.error || T('Project not found.'));
      S.proj = j.project; S.projId = id;
      S.proj.scenes.forEach(function (s) { if (!s.id) s.id = uid(); });
      startEditor(); $('saveSt').textContent = T('Saved');
    }).catch(function (e) { $('projMsg').textContent = e.message; });
  }
  function setupHome() {
    [].forEach.call($('nf').children, function (b) { b.onclick = function () { newFmt = b.getAttribute('data-f'); [].forEach.call($('nf').children, function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); }; });
    Object.keys(TEMPLATES).forEach(function (k) {
      var t = TEMPLATES[k], b = document.createElement('button'); b.className = 'tpl'; b.type = 'button';
      b.innerHTML = esc(T(t.name)) + '<small>' + esc(T(t.hint)) + '</small>';
      b.onclick = function () { if (S.data.projects.length >= S.data.limits.projects) { $('projMsg').textContent = T('Your plan keeps this many projects. Delete an old one first.'); return; } newProject(newFmt, k); applyStyle(S.proj.style); S.projId = ''; startEditor(); save(); };
      $('tpls').appendChild(b);
    });
    $('homeUpload').onclick = function () { openPicker('any', null); $('upFile').click(); };
    $('quick').onclick = function () {
      if (S.data.projects.length >= S.data.limits.projects) { $('projMsg').textContent = T('Your plan keeps this many projects. Delete an old one first.'); return; }
      openPicker('visual', quickVideo, true);
    };
    $('homeLib').onclick = function () { openPicker('any', null); };
    $('openFile').onclick = function () { $('projFile').click(); };
    $('projFile').onchange = function () {
      var f = this.files[0]; if (!f) return;
      f.text().then(function (txt) { var j = JSON.parse(txt); if (!j || !j.project || !Array.isArray(j.project.scenes)) throw new Error(); return api({ action: 'saveProject', project: j.project }).then(function (r) { openProject(r.id, j.project); }); }).catch(function (e) { $('projMsg').textContent = (e && e.message) || T('That is not a Media Studio project file.'); });
      this.value = '';
    };
  }
  // One tap: the chosen photos and videos become a finished video (style, beat, words, closing scene), ready to edit.
  function quickVideo(list) {
    if (!list || !list.length) return;
    var styles = ['clean', 'bold', 'film', 'vivid', 'cool'], st = styles[Math.floor(Math.random() * styles.length)];
    newProject(newFmt, 'blank');
    var p = S.proj; p.name = T('My video'); p.style = st;
    p.audio.music = { kind: 'beat', id: 0, beat: ['upbeat', 'bright', 'steady'][Math.floor(Math.random() * 3)], name: '', start: 0 };
    p.scenes = [];
    var moves = ['in', 'out', 'left', 'right'];
    list.slice(0, 39).forEach(function (m, i) { var s = sceneFrom(m); s.dur = m.type === 'video' ? 5 : 2.5; if (m.type !== 'video') s.motion = moves[i % 4]; p.scenes.push(s); });
    p.scenes[0].text = (S.data && S.data.company) || ''; p.scenes[0].pos = 'bottom';
    applyStyle(st); S.projId = '';
    startEditor(); save();
    p.scenes.forEach(function (s) { if (s.src.type === 'video') load(s.src).then(function () { fitVideoDur(s); }); });
  }
  function boot() {
    setupHome(); setupEditor();
    fetch('/api/logos/active').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
      if (j.logo && j.logo.full) { S.logo = j.logo; var im = new Image(); im.onload = function () { S.logoImg = im; redraw(); }; try { var lu = new URL(j.logo.full, location.href); im.src = lu.pathname + lu.search; } catch (e) { im.src = j.logo.full; } }
    }).catch(function () {});
    refresh().then(function () { if (S.data && S.data.allowed) $('home').classList.remove('hide'); });
  }
  boot();
})();
