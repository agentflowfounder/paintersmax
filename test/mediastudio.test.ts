import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanMime, cleanProject, handleMediaShare, handleMediaStudio, MAX_SCENES, parseRange, STUDIO_LIMITS, STUDIO_MAX_BYTES, studioAccess } from "../src/mediastudio.ts";

// Media Studio (Rogelio 12/16/2026): paid members start, edit, produce and publish videos in the browser.

test("only paid plans (and master admin) get the studio; limits grow with the plan", () => {
  assert.equal(studioAccess("free", false).allowed, false);
  assert.equal(studioAccess("free", true).allowed, true); // master admin company always
  for (const p of ["starter", "basic", "pro"] as const) assert.equal(studioAccess(p, false).allowed, true);
  assert.ok(STUDIO_LIMITS.starter.projects < STUDIO_LIMITS.basic.projects && STUDIO_LIMITS.basic.projects < STUDIO_LIMITS.pro.projects);
  assert.ok(STUDIO_LIMITS.starter.maxSeconds < STUDIO_LIMITS.pro.maxSeconds);
  assert.ok(STUDIO_MAX_BYTES.video <= 95 * 1024 * 1024, "a Worker takes at most 100 MB per upload");
});

test("file types: recorder types with codecs are cleaned, anything else is refused", () => {
  assert.equal(cleanMime("video/webm;codecs=vp9,opus"), "video/webm");
  assert.equal(cleanMime("audio/mp4"), "audio/mp4");
  assert.equal(cleanMime("IMAGE/JPEG"), "image/jpeg");
  assert.equal(cleanMime("text/html"), null);
  assert.equal(cleanMime("image/svg+xml"), null); // no scripts in pictures
  assert.equal(cleanMime(undefined), null);
});

test("range requests (iPhone Safari needs them to play video)", () => {
  assert.deepEqual(parseRange("bytes=0-", 100), { offset: 0, length: 100 });
  assert.deepEqual(parseRange("bytes=10-19", 100), { offset: 10, length: 10 });
  assert.deepEqual(parseRange("bytes=-30", 100), { offset: 70, length: 30 });
  assert.deepEqual(parseRange("bytes=90-500", 100), { offset: 90, length: 10 });
  assert.equal(parseRange("bytes=200-", 100), null);
  assert.equal(parseRange("bytes=-", 100), null);
  assert.equal(parseRange(null, 100), null);
  assert.equal(parseRange("items=0-1", 100), null);
});

test("projects are cleaned before they are stored", () => {
  const r = cleanProject({ name: "  Fence job ", format: "square", evil: "<script>", brand: { color: "red", accent: "#112233" }, audio: { musicVol: 5, music: { kind: "beat", beat: "upbeat" } }, scenes: [{ dur: 999, look: { s: -5 }, src: { kind: "http", id: 3 }, trans: "explode", text: "x".repeat(500) }, { dur: 2, src: { kind: "studio", id: "7", type: "video", ai: 1 }, slot: true }] }, 300);
  assert.ok(r.ok);
  if (!r.ok) return;
  const p = r.project;
  assert.equal(p.name, "Fence job");
  assert.equal(p.format, "square");
  assert.equal("evil" in p, false);
  assert.equal(p.brand.color, "#0F1B2D"); // not a hex color: default
  assert.equal(p.brand.accent, "#112233");
  assert.equal(p.audio.musicVol, 1);
  assert.equal(p.scenes[0].dur, 60);
  assert.equal(p.scenes[0].look.s, 0);
  assert.equal(p.scenes[0].src.kind, "color"); // unknown source becomes a color scene
  assert.equal(p.scenes[0].trans, "fade");
  assert.equal(p.scenes[0].text.length, 200);
  assert.deepEqual(p.scenes[1].src, { kind: "studio", id: 7, type: "video", ai: true, name: "" });
  assert.equal(p.scenes[1].slot, true);
  assert.equal(r.meta.seconds, 62);
});

test("plan length and scene limits", () => {
  const long = cleanProject({ scenes: [{ dur: 60 }, { dur: 40 }], brand: { endCard: true } }, 90);
  assert.equal(long.ok, false);
  if (!long.ok) assert.match(long.error, /up to 90 seconds/);
  const many = cleanProject({ scenes: Array.from({ length: MAX_SCENES + 1 }, () => ({ dur: 1 })) }, 3000);
  assert.equal(many.ok, false);
  assert.equal(cleanProject(null, 90).ok, false);
});

test("signed-out visitors get 401; unknown publish links show a plain noindex page", async () => {
  const env: any = { DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) }, FILES: {} };
  const r = await handleMediaStudio(new Request("https://paintersmax.app/api/media-studio"), env);
  assert.equal(r.status, 401);
  const s = await handleMediaShare(new Request("https://paintersmax.app/m/abcdefghij"), env, "/m/abcdefghij");
  assert.equal(s.status, 404);
  assert.equal(s.headers.get("x-robots-tag"), "noindex");
  const bad = await handleMediaShare(new Request("https://paintersmax.app/m/../x"), env, "/m/../x");
  assert.equal(bad.status, 404);
});

test("the editor page parses, is in the menu, in Admin, translated, and keeps the safety notes", () => {
  const js = readFileSync(new URL("../public/mediastudio.js", import.meta.url), "utf8");
  new Function(js);
  const html = readFileSync(new URL("../public/media-studio.html", import.meta.url), "utf8");
  assert.match(html, /<main data-nofold>/); // the editor never folds
  assert.match(html, /Sample photo/);
  assert.match(js, /captureStream/);
  assert.match(js, /'Sample photo'/); // AI pictures are always labeled in the video itself
  assert.match(readFileSync(new URL("../public/nav.js", import.meta.url), "utf8"), /\['\/media-studio', 'Media Studio'\]/);
  assert.match(readFileSync(new URL("../public/admincp.js", import.meta.url), "utf8"), /\['\/media-studio', 'Media Studio'/);
  const i18n = readFileSync(new URL("../public/i18n.js", import.meta.url), "utf8");
  for (const s of ["Make my video", "Try a new style", "Publish a link", "Record yourself talking over the video, or add a voice recording you already have. Music gets quieter while you talk."]) assert.ok(i18n.includes(JSON.stringify(s)), s);
  const w = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(w, /"\/m\/\*"/);
});

test("Rogelio's 12/16 fixes: no black preview when stopped, quick video, pick many, play bar above the preview", () => {
  const js = readFileSync(new URL("../public/mediastudio.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../public/media-studio.html", import.meta.url), "utf8");
  assert.match(js, /\(playing \|\| exporting\) && p\.audio\.fadeOut/);
  assert.match(js, /playT = exporting \? tt : 0/);
  assert.match(js, /function quickVideo\(list\)/);
  assert.match(html, /id="quick"/);
  assert.match(html, /id="pkUse"/);
  assert.ok(html.indexOf('id="play"') < html.indexOf('id="cv"'), "play bar sits above the preview so floating buttons never cover it");
  assert.match(html, /\.heic/);
});
