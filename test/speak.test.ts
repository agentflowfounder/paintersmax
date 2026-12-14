import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
await import("../public/speak.js");
const S = (globalThis as any).pmSpeak;

const v = (name: string, lang: string, extra: any = {}) => ({ name, lang, voiceURI: name, ...extra });

test("read-aloud picks a natural voice over the device default and joke voices", () => {
  const mac = [v("Albert", "en-US", { default: true }), v("Zarvox", "en-US"), v("Fred", "en-US"), v("Samantha", "en-US"), v("Ava (Premium)", "en-US")];
  assert.equal(S.pick(mac, "en").name, "Ava (Premium)");
  assert.equal(S.pick(mac.slice(0, 4), "en").name, "Samantha");
  const win = [v("Microsoft David - English (United States)", "en-US", { default: true }), v("Microsoft Aria Online (Natural) - English (United States)", "en-US"), v("Google US English", "en-US")];
  assert.match(S.pick(win, "en").name, /Aria Online/);
  const chrome = [v("Microsoft Zira", "en-US", { default: true }), v("Google UK English Male", "en-GB"), v("Google US English", "en-US")];
  assert.equal(S.pick(chrome, "en").name, "Google US English");
});

test("read-aloud uses a Spanish voice on Spanish pages and never an English one", () => {
  const list = [v("Google US English", "en-US"), v("Monica", "es-ES"), v("Paulina", "es-MX"), v("Google español de Estados Unidos", "es-US")];
  assert.equal(S.pick(list, "es").lang, "es-US");
  assert.equal(S.pick(list.slice(0, 3), "es").name, "Paulina");
  assert.equal(S.pick([v("Google US English", "en-US")], "es"), null);
  assert.equal(S.pick([], "en"), null);
  assert.equal(S.pick([v("Android voice", "en_US")], "en").name, "Android voice");
});

test("read-aloud without speech support does nothing and says so", () => {
  let ended = false;
  assert.equal(S.available, false);
  assert.equal(S.say("Hello", { onend: () => { ended = true; } }), false);
  assert.equal(ended, true);
});

test("the quote page and Ask panel use the shared voice picker", () => {
  const tpl = readFileSync(new URL("../public/q-template.html", import.meta.url), "utf8");
  assert.match(tpl, /<script src="\/speak.js"><\/script>/);
  assert.match(tpl, /pmSpeak\.say\(/);
  assert.doesNotMatch(tpl, /new SpeechSynthesisUtterance/);
  assert.match(readFileSync(new URL("../public/nav.js", import.meta.url), "utf8"), /'\/speak.js', '\/livevoice.js', '\/ask.js'/);
  assert.match(readFileSync(new URL("../public/ask.js", import.meta.url), "utf8"), /pmSpeak\.say\(/);
});
