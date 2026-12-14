/* PaintersMax read-aloud (free): the visitor's own browser voice, but the most natural one their device has.
 * Browsers play a flat default voice unless the page picks one, and some Macs ship joke voices (Zarvox, Bad News...).
 * This file ranks the device's voices and uses the best match for the page language (English or Spanish).
 * pmSpeak.say(text, { lang, onstart, onend })  speaks, stopping anything already playing.
 * pmSpeak.stop()                               stops speaking.
 * pmSpeak.pick(voices, lang)                   the voice it would use (used by tests).
 * Paid plans will get AI voices later; this stays the voice for Free.
 */
(function (root) {
  if (root.pmSpeak) return;
  // Voices that sound like a person, best first. Matched against the voice name.
  var GOOD = [
    [/natural|online/i, 100],                       // Microsoft Edge neural voices ("Microsoft Aria Online (Natural)")
    [/\b(premium|enhanced)\b/i, 95],                 // Apple downloaded high-quality voices
    [/^google\b/i, 90],                              // Chrome's network voices ("Google US English", "Google español de Estados Unidos")
    [/\bsiri\b/i, 85],
    [/\b(ava|samantha|allison|susan|zoe|evan|nathan|joelle|noelle|tom|serena|karen|daniel|moira)\b/i, 70],
    [/\b(paulina|mónica|monica|jorge|juan|marisol|angélica|angelica|diego|francisca|isabela)\b/i, 70],
    [/\b(jenny|guy|aria|michelle|dalia|jorge|elvira|alvaro)\b/i, 60]
  ];
  // Novelty and very old voices that sound robotic or silly. Never pick these if anything else exists.
  var BAD = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|rocko|shelley|flo|reed|sandy|eddy|espeak)\b/i;

  function want(lang) { return String(lang || 'en').toLowerCase().slice(0, 2) === 'es' ? 'es' : 'en'; }
  function score(v, lang) {
    var vl = String(v.lang || '').toLowerCase().replace('_', '-');
    if (vl.slice(0, 2) !== lang) return -1;
    var name = String(v.name || '') + ' ' + String(v.voiceURI || '');
    var s = 10;
    if (BAD.test(name)) s -= 100;
    for (var i = 0; i < GOOD.length; i++) if (GOOD[i][0].test(name)) { s += GOOD[i][1]; break; }
    // Local accents first: US English; US or Mexican Spanish.
    if (lang === 'en' && vl === 'en-us') s += 8;
    if (lang === 'es' && (vl === 'es-us' || vl === 'es-mx')) s += 8;
    if (v['default']) s += 1;
    return s;
  }
  function pick(voices, lang) {
    lang = want(lang);
    var best = null, top = -1;
    (voices || []).forEach(function (v) { var s = score(v, lang); if (s > top) { top = s; best = v; } });
    return best;
  }

  var synth = root.speechSynthesis;
  var cached = null;
  function voices() { try { return synth ? synth.getVoices() : []; } catch (e) { return []; } }
  if (synth && typeof synth.addEventListener === 'function') {
    try { synth.addEventListener('voiceschanged', function () { cached = null; }); } catch (e) {}
  }
  function pageLang() {
    var d = root.document && root.document.documentElement;
    return root.PM_LANG === 'es' || (d && /^es/i.test(d.lang || '')) ? 'es' : 'en';
  }
  function stop() { try { synth && synth.cancel(); } catch (e) {} }
  function say(text, o) {
    o = o || {};
    if (!synth || !root.SpeechSynthesisUtterance) { if (o.onend) o.onend(); return false; }
    var lang = want(o.lang || pageLang());
    stop();
    var u = new root.SpeechSynthesisUtterance(String(text || '').slice(0, 1200));
    if (!cached || cached.lang !== lang) cached = { lang: lang, v: pick(voices(), lang) };
    if (cached.v) { u.voice = cached.v; u.lang = cached.v.lang; } else u.lang = lang === 'es' ? 'es-US' : 'en-US';
    u.rate = 0.97; u.pitch = 1;
    u.onstart = function () { if (o.onstart) o.onstart(); };
    u.onend = u.onerror = function () { if (o.onend) o.onend(); };
    // Some browsers fill the voice list a moment after the page loads; this wakes it up for next time.
    if (!voices().length) voices();
    synth.speak(u);
    return true;
  }
  root.pmSpeak = { say: say, stop: stop, pick: pick, available: !!synth };
})(typeof window !== 'undefined' ? window : globalThis);
