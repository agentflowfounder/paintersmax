import { test } from "node:test";
import assert from "node:assert/strict";
import { ADD_LIMITS, cleanNote, limitMessage, mediaKind, ownsKey } from "../src/portaladd.ts";
import { baseMime, customerExt, extFor } from "../src/files.ts";
import { renderPortal } from "../src/portal.ts";

test("customer files are sorted into photo, video and voice by type", () => {
  assert.equal(mediaKind("image/jpeg"), "photo");
  assert.equal(mediaKind("audio/webm;codecs=opus"), "voice");
  assert.equal(mediaKind("audio/mp4"), "voice");
  assert.equal(mediaKind("video/quicktime"), "video");
  assert.equal(mediaKind("video/mp4"), "video");
  assert.equal(mediaKind("image/heic"), null);
  assert.equal(mediaKind("text/html"), null);
  assert.equal(mediaKind("application/pdf"), null);
  assert.equal(baseMime("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(customerExt("audio/webm;codecs=opus"), "webm");
  assert.equal(extFor("video/mp4"), null, "painters' own uploads keep their old types");
});

test("each kind stops at its limit with a plain message", () => {
  assert.equal(limitMessage("video", ADD_LIMITS.video - 1), null);
  assert.match(limitMessage("video", ADD_LIMITS.video)!, /the most for one project/);
  assert.match(limitMessage("voice", ADD_LIMITS.voice)!, /voice notes/);
  assert.match(limitMessage("note", ADD_LIMITS.note)!, /notes/);
});

test("a video part key must belong to this job", () => {
  assert.ok(ownsKey("co/4/9/v0123456789abcdef01234567.mp4", 4, 9));
  assert.ok(!ownsKey("co/4/9/v0123456789abcdef01234567.mp4", 5, 9));
  assert.ok(!ownsKey("co/4/10/v0123456789abcdef01234567.mp4", 4, 9));
  assert.ok(!ownsKey("co/4/9/../../x.mp4", 4, 9));
  assert.ok(!ownsKey("co/4/9/v0123456789abcdef01234567.html", 4, 9));
});

test("notes are trimmed, capped and cleaned", () => {
  assert.equal(cleanNote("  hi  "), "hi");
  assert.equal(cleanNote("a\u0000b"), "ab");
  assert.equal(cleanNote("x".repeat(5000)).length, 1000);
  assert.equal(cleanNote(undefined), "");
});

test("project page shows what was sent and the four ways to add more", () => {
  const base: any = { es: false, company: "T", phone: "", email: "", customer: "R", title: "x", stage: "lead", docs: [], signed: {}, pendingSign: [], proofUrl: null, token: "abc" };
  const empty = renderPortal(base);
  assert.doesNotMatch(empty, /What you sent/);
  for (const id of ["add-photos", "add-video", "add-voice", "add-notes"]) assert.match(empty, new RegExp(`id="${id}"`));
  const h = renderPortal({ ...base, photos: [1], videos: [7], voices: [8], notes: [{ text: "<b>gate</b>", at: "2026-12-16" }] });
  assert.match(h, /What you sent/);
  assert.match(h, /<video src="\/portal\/abc\/file\/7"/);
  assert.match(h, /<audio src="\/portal\/abc\/file\/8"/);
  assert.match(h, /&lt;b&gt;gate&lt;\/b&gt;/);
  const full = renderPortal({ ...base, videos: [1, 2], voices: [1, 2, 3] });
  assert.doesNotMatch(full, /id="vid"/);
  assert.doesNotMatch(full, /id="rec"/);
  const es = renderPortal({ ...base, es: true });
  assert.match(es, /Agregue más a su proyecto/);
  assert.doesNotMatch(es, /Add more to your project/);
});
