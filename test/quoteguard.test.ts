import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCK_TEXT, cleanAnswers, cleanFormRec, DEFAULT_CAPS, overCaps, QUOTE_LIMITS, sizeFlag, turnstileOk } from "../src/quoteguard.ts";
import { parseRoute, driveText } from "../src/drive.ts";
import { renderQuotePage, sanitize } from "../src/settings.ts";
import { readFileSync } from "node:fs";

test("approved limits: 2 per visitor a day, 1 per email and job in 24 hours, 6 photos", () => {
  assert.deepEqual(QUOTE_LIMITS, { visitorPerDay: 2, emailJobHours: 24, photos: 6 });
  assert.ok(DEFAULT_CAPS.day <= DEFAULT_CAPS.week && DEFAULT_CAPS.week <= DEFAULT_CAPS.month);
});

test("company caps per day, week and month", () => {
  const caps = { day: 2, week: 5, month: 9 };
  assert.equal(overCaps({ day: 1, week: 1, month: 1 }, caps), false);
  assert.equal(overCaps({ day: 2, week: 2, month: 2 }, caps), true);
  assert.equal(overCaps({ day: 0, week: 5, month: 5 }, caps), true);
  assert.equal(overCaps({ day: 0, week: 0, month: 9 }, caps), true);
});

test("a company's form record: default on with default caps; bad numbers fall back", () => {
  assert.deepEqual(cleanFormRec(null), { paused: false, caps: DEFAULT_CAPS });
  const r = cleanFormRec({ paused: true, caps: { day: "5", week: -3, month: 99999 } });
  assert.equal(r.paused, true);
  assert.deepEqual(r.caps, { day: 5, week: DEFAULT_CAPS.week, month: DEFAULT_CAPS.month });
});

test("guided answers are short plain text", () => {
  const a = cleanAnswers({ Rooms: "3", Surfaces: ["Walls", "Trim"], "<script>": "x".repeat(500), Empty: "" });
  assert.deepEqual(a[0], ["Rooms", "3"]);
  assert.deepEqual(a[1], ["Surfaces", "Walls, Trim"]);
  assert.equal(a[2][0], "script");
  assert.equal(a[2][1].length, 120);
  assert.equal(a.length, 3);
  assert.deepEqual(cleanAnswers("nope"), []);
});

test("size check flags a 10,000 sq ft interior", () => {
  assert.match(sizeFlag("interior", 10000), /Confirm the size on site/);
  assert.equal(sizeFlag("interior", 1800), "");
});

test("Turnstile: off when no secret, checks the token when set", async () => {
  assert.equal(await turnstileOk({} as any, undefined, ""), true);
  const env = { TURNSTILE_SECRET: "s" } as any;
  assert.equal(await turnstileOk(env, "", ""), false);
  const yes = (async () => new Response(JSON.stringify({ success: true }))) as any;
  const no = (async () => new Response(JSON.stringify({ success: false }))) as any;
  assert.equal(await turnstileOk(env, "tok", "1.2.3.4", yes), true);
  assert.equal(await turnstileOk(env, "tok", "1.2.3.4", no), false);
  assert.match(BLOCK_TEXT.duplicate, /already have your request/);
});

test("drive distance reads the Routes answer", () => {
  assert.deepEqual(parseRoute({ routes: [{ distanceMeters: 28968, duration: "1500s" }] }), { miles: 18, minutes: 25 });
  assert.equal(parseRoute({}), null);
  assert.equal(driveText({ miles: 18, minutes: 25, straight: false }), "18 miles, about 25 minutes");
  assert.equal(driveText({ miles: 15, minutes: null, straight: true }), "about 15 miles (straight line)");
});

test("form look: background photo, welcome video and welcome line are cleaned and drawn", () => {
  const s = sanitize({ formBg: "/site-photo/7/abcdef123456", formVideo: "https://youtu.be/abcdefghijk", formWelcome: "  Hi,   I'm Mike. ", tagline: "x" });
  assert.equal(s.formBg, "/site-photo/7/abcdef123456");
  assert.equal(s.formVideo, "abcdefghijk");
  assert.equal(s.formWelcome, "Hi, I'm Mike.");
  assert.equal(sanitize({ formBg: "javascript:alert(1)" }).formBg, undefined);
  assert.equal(sanitize({ formBg: "https://x.example/a.jpg')}body{color:red" }).formBg, undefined);
  const tpl = readFileSync(new URL("../public/q-template.html", import.meta.url), "utf8");
  const html = renderQuotePage(tpl, { slug: "tyler-painters", name: "Tyler Painters" }, s, null, "0x4AAAAAAA_test-key");
  assert.ok(!/\{\{[A-Z]+\}\}/.test(html), "every placeholder is filled");
  assert.ok(html.includes("url('/site-photo/7/abcdef123456')"));
  assert.ok(html.includes("VIDEO='abcdefghijk'"));
  assert.ok(html.includes("Hi, I&#39;m Mike."));
  assert.ok(html.includes("TS_KEY='0x4AAAAAAA_test-key'"));
  assert.ok(html.includes("How can we help you today?"));
  const plain = renderQuotePage(tpl, { slug: "a", name: "A" }, {}, null);
  assert.ok(plain.includes('style=""') && plain.includes("TS_KEY=''"));
});
