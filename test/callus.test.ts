import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ATTACH, baseMime, callUsAccess, checkFiles, cleanTesters, cleanNewRequest, cleanPhone, DEFAULT_SETTINGS, extOf, fileKey, hasCallUs, KEEP_DAYS, LIFE_LINES, readRequest, readSettings, showPhone } from "../src/callus.ts";
import { isLifeHelp, LIFE_ANSWER } from "../src/helplib.ts";

test("phone numbers are kept as 10 digits and shown the usual way", () => {
  assert.equal(cleanPhone("(903) 555-0123"), "9035550123");
  assert.equal(cleanPhone("+1 903.555.0123"), "9035550123");
  assert.equal(cleanPhone("555-0123"), "");
  assert.equal(cleanPhone("123-456-7890"), "");
  assert.equal(cleanPhone(null), "");
  assert.equal(showPhone("9035550123"), "(903) 555-0123");
});

test("a call request needs a topic, a few words and a phone number", () => {
  assert.deepEqual(cleanNewRequest({ topic: "x", question: "help me please", phone: "9035550123" }), { error: "Pick what the call is about." });
  assert.ok("error" in cleanNewRequest({ topic: "app", question: "hi", phone: "9035550123" }));
  assert.ok("error" in cleanNewRequest({ topic: "app", question: "my site will not publish", phone: "12" }));
  const ok = cleanNewRequest({ topic: "estimates", question: "  my estimate is stuck  ", phone: "903-555-0123", bestTime: "zzz", lang: "es" });
  assert.deepEqual(ok, { topic: "estimates", question: "my estimate is stuck", phone: "9035550123", bestTime: "any", lang: "es" });
});

test("settings fall back to the defaults Rogelio approved (7 AM to 5 PM, 1 business day)", () => {
  assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
  assert.match(DEFAULT_SETTINGS.hours, /^7 AM to 5 PM/);
  assert.equal(DEFAULT_SETTINGS.promise, "within 1 business day");
  const s = readSettings({ on: false, maxOpen: 99, notifyEmail: "not an email", hours: "8 AM to 4 PM" });
  assert.equal(s.on, false);
  assert.equal(s.maxOpen, DEFAULT_SETTINGS.maxOpen);
  assert.equal(s.notifyEmail, "");
  assert.equal(s.hours, "8 AM to 4 PM");
});

test("stored requests are checked when read back", () => {
  assert.equal(readRequest(null), null);
  assert.equal(readRequest({ id: "bad id!", companyId: 1, question: "x", phone: "9035550123" }), null);
  const r = readRequest({ id: "abc123def", companyId: 7, topic: "painting", question: "peeling ceiling", phone: "9035550123", status: "weird" });
  assert.equal(r?.status, "open");
  assert.equal(r?.bestTime, "any");
});

test("Call us is a premium service: only Contractor and Commercial can ask for a call", () => {
  assert.equal(hasCallUs("free"), false);
  assert.equal(hasCallUs("launch"), false); // Local Pro
  assert.ok(hasCallUs("grow") && hasCallUs("signature"));
});

test("the Call now number is empty by default and checked when saved", () => {
  assert.equal(DEFAULT_SETTINGS.callNumber, "");
  assert.equal(readSettings({ callNumber: "(903) 555-0123" }).callNumber, "9035550123");
  assert.equal(readSettings({ callNumber: "12345" }).callNumber, "");
});

test("Life help lists 988, SAMHSA and 911 with the right numbers", () => {
  assert.deepEqual(LIFE_LINES.map((l) => l.tel), ["988", "18006624357", "911"]);
  assert.match(LIFE_ANSWER.en, /988/);
  assert.match(LIFE_ANSWER.en, /1-800-662-4357/);
  assert.match(LIFE_ANSWER.es, /988/);
});

test("life questions get the free lines; work questions do not", () => {
  for (const q of ["I have been drinking too much", "my brother is addicted to pills", "I want to die", "tengo problemas con las drogas", "estoy deprimido"]) assert.ok(isLifeHelp(q), q);
  for (const q of ["how do I end my subscription", "how do I send an estimate", "what primer for a bathroom ceiling", "change my prices"]) assert.equal(isLifeHelp(q), false, q);
});

test("the menu and the help page link to Call us and Life help", () => {
  assert.match(readFileSync(new URL("../public/nav.js", import.meta.url), "utf8"), /\['\/callus', 'Call us'\]/);
  const help = readFileSync(new URL("../public/help.html", import.meta.url), "utf8");
  assert.match(help, /href="\/callus"/);
  assert.match(help, /href="\/callus#life"/);
  const page = readFileSync(new URL("../public/callus.html", import.meta.url), "utf8");
  assert.match(page, /name="robots" content="noindex"/);
  assert.match(page, /id="life"/);
});

test("painters can add up to 4 photos, one video and one voice note", () => {
  const MB = 1024 * 1024;
  assert.deepEqual(checkFiles([]), { ok: true });
  assert.deepEqual(checkFiles([{ kind: "photo", type: "image/jpeg", size: MB }, { kind: "video", type: "video/mp4", size: 40 * MB }, { kind: "voice", type: "audio/webm;codecs=opus", size: MB }]), { ok: true });
  assert.ok("error" in checkFiles(Array.from({ length: 5 }, () => ({ kind: "photo" as const, type: "image/jpeg", size: MB }))));
  assert.ok("error" in checkFiles([{ kind: "photo", type: "image/gif", size: MB }]));
  assert.ok("error" in checkFiles([{ kind: "video", type: "video/mp4", size: 81 * MB }]));
  assert.ok("error" in checkFiles([{ kind: "video", type: "video/mp4", size: MB }, { kind: "video", type: "video/mp4", size: MB }]));
  assert.ok("error" in checkFiles([{ kind: "voice", type: "audio/webm", size: 7 * MB }]));
  assert.ok("error" in checkFiles([{ kind: "photo", type: "image/png", size: 0 }]));
  assert.equal(ATTACH.video.seconds, 60);
  assert.equal(ATTACH.voice.seconds, 120);
  assert.equal(KEEP_DAYS, 90);
});

test("file types and storage paths", () => {
  assert.equal(baseMime("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(extOf("voice", "audio/mp4"), "m4a");
  assert.equal(extOf("video", "video/quicktime"), "mov");
  assert.equal(extOf("photo", "application/pdf"), null);
  assert.equal(fileKey(7, "abc123def", 2, "jpg"), "callus/7/abc123def/2.jpg");
});

test("stored file lists are checked when read back", () => {
  const r = readRequest({ id: "abc123def", companyId: 7, topic: "painting", question: "peeling ceiling", phone: "9035550123",
    files: [{ n: 0, kind: "photo", mime: "image/jpeg", size: 10 }, { n: 1, kind: "exe", mime: "x/y", size: 1 }, { n: 2, kind: "voice", mime: "audio/webm;codecs=opus", size: 5 }] });
  assert.deepEqual(r?.files.map((f) => f.kind), ["photo", "voice"]);
  assert.equal(r?.files[1].mime, "audio/webm");
  assert.equal(r?.filesGone, false);
});

test("the Call us page has the mic, photos, video and voice note; admin shows them", () => {
  const page = readFileSync(new URL("../public/callus.html", import.meta.url), "utf8");
  assert.match(page, /id="q"[^>]*data-voice=/);
  assert.match(page, /id="f_photo" accept="image\/\*" multiple/);
  assert.match(page, /id="f_video" accept="video\/\*"/);
  assert.match(page, /MediaRecorder/);
  const admin = readFileSync(new URL("../public/callus-admin.html", import.meta.url), "utf8");
  assert.match(admin, /<video controls/);
  assert.match(admin, /<audio controls/);
});

test("the Call us page shows progress, does not prefill a phone number, and says who it is for", () => {
  const page = readFileSync(new URL("../public/callus.html", import.meta.url), "utf8");
  assert.match(page, /class="spin"/);
  assert.match(page, /Working on it/);
  assert.doesNotMatch(page, /S\.phone/);
  assert.match(page, /come with Contractor and Commercial/);
  assert.doesNotMatch(page, /Local Pro, Contractor and Commercial can ask/);
  // The busy label must not use a data-t attribute: the topic tiles listen for it, and the Ask button once turned into a tile.
  const busy = page.match(/function busy\([^)]*\)\{[^\n]*/)?.[0] ?? "";
  assert.ok(busy.length > 40 && !busy.includes("dataset"), "busy() must not use dataset");
  assert.match(page, /b\._label/);
  assert.match(page, /tel:\+1/);
  // The global fold rule closes boxes without fields. Life help and the request list must stay open.
  assert.match(page, /<h2 id="mine_h"[^>]*data-nofold/);
  assert.match(page, /<div class="card life" id="life" data-nofold>/);
});

test("beta mode: only the master company and testers on Contractor or Commercial get Call us", () => {
  const beta = readSettings({});
  assert.equal(beta.beta, true, "beta is on by default");
  assert.deepEqual(callUsAccess("signature", "paintersmax-master", beta), { eligible: true, reason: "" });
  assert.deepEqual(callUsAccess("grow", "tyler-painters", beta), { eligible: false, reason: "beta" });
  const testing = readSettings({ testers: "tyler-painters\nhttps://east-texas.paintersmax.app" });
  assert.deepEqual(testing.testers, ["tyler-painters", "east-texas"]);
  assert.equal(callUsAccess("grow", "tyler-painters", testing).eligible, true);
  assert.deepEqual(callUsAccess("launch", "east-texas", testing), { eligible: false, reason: "not_in_plan" });
  const open = readSettings({ beta: false });
  assert.equal(callUsAccess("grow", "anyone", open).eligible, true);
  assert.equal(callUsAccess("free", "anyone", open).reason, "not_in_plan");
  assert.deepEqual(cleanTesters("bad_slug!, ok-one, ok-one"), ["ok-one"]);
});

test("topic taps switch in place and the AI gets every photo", () => {
  const page = readFileSync(new URL("../public/callus.html", import.meta.url), "utf8");
  assert.match(page, /function pickTopic\(id\)/);
  assert.doesNotMatch(page, /topic=t\.dataset\.t;render\(\)/, "a topic tap must not redraw the page (it wiped the AI answer)");
  assert.match(page, /ADD\.photo\.forEach\(f=>fd\.append\('photo',f\)\);r=await post/);
  assert.match(page, /data-chip/);
  assert.match(page, /Call us is coming soon/);
  assert.match(page, /class="prem">Premium/);
  const nav = readFileSync(new URL("../public/nav.js", import.meta.url), "utf8");
  assert.match(nav, /pm_callus_ok/);
  const src = readFileSync(new URL("../src/callus.ts", import.meta.url), "utf8");
  assert.match(src, /more: files\.slice\(1\)/);
});
