import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f: string) => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");

test("privacy page carries the own-voice safety rules (D53) and names the voice providers", () => {
  const p = read("privacy.html");
  assert.match(p, /Your own voice: safety rules built in/);
  for (const rule of ["Owner only, own voice only", "Consent first", "We do not keep the recording", "Used for one thing", "Labeled", "Easy to delete", "We can turn it off"]) assert.ok(p.includes(rule), rule);
  assert.match(p, /within 1 year after it was last used/);
  assert.match(p, /ElevenLabs/);
  assert.match(p, /Voices and recordings/);
  assert.doesNotMatch(p, /attorney|LLC/);
});

test("terms forbid cloning anyone else's voice or face and point to the privacy rules", () => {
  const t = read("terms.html");
  assert.match(t, /AI voices, your own voice and AI faces/);
  assert.match(t, /only your own voice or face/);
  assert.match(t, /https:\/\/paintersmax\.app\/privacy/);
  assert.doesNotMatch(t, /attorney|LLC/);
});
