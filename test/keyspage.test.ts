import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KEYS, keyStatus } from "../src/keyspage.ts";

// Keys and settings page (Rogelio 12/16/2026): one card per variable, secret and storage; secret values never leave the server.

test("a secret's value is never sent, only whether it is set", () => {
  const env = { STRIPE_SECRET_KEY: "sk_live_should_never_show", FROM_EMAIL: "hello@paintersmax.app", RESEND_API_KEY: "  ", FILES: {} };
  for (const k of KEYS.filter((k) => k.kind === "secret")) assert.equal("value" in keyStatus(env, k), false, k.name);
  const stripe = KEYS.find((k) => k.name === "STRIPE_SECRET_KEY")!;
  assert.deepEqual(keyStatus(env, stripe), { set: true });
  assert.deepEqual(keyStatus(env, KEYS.find((k) => k.name === "RESEND_API_KEY")!), { set: false }); // blank counts as missing
  assert.deepEqual(keyStatus(env, KEYS.find((k) => k.name === "FROM_EMAIL")!), { set: true, value: "hello@paintersmax.app" });
  assert.equal(keyStatus(env, KEYS.find((k) => k.name === "FILES")!).set, true);
  for (const k of KEYS) assert.ok(!(k.showValue && k.kind === "secret"), k.name + " is a secret and cannot show its value");
});

test("every key the app reads (except test-only addresses) has a card", () => {
  const types = readFileSync(new URL("../src/types.ts", import.meta.url), "utf8");
  const names = [...types.slice(0, types.indexOf("export type JobType")).matchAll(/^\s{2}([A-Z][A-Z0-9_]+)\??:/gm)].map((m) => m[1]);
  const skip = new Set(["ASSETS", "PLACES_API_BASE", "GEMINI_API_BASE", "ANTHROPIC_API_BASE", "OPENAI_API_BASE", "CF_API_BASE", "GOOGLE_TOKEN_URL", "GOOGLE_REDIRECT_BASE", "DEV_LOG_LINKS", "PREVIEW_SIGNIN"]);
  const have = new Set(KEYS.map((k) => k.name));
  for (const n of names) if (!skip.has(n)) assert.ok(have.has(n), "no card for " + n);
  assert.equal(have.size, KEYS.length, "duplicate card");
});

test("cards use plain words and the current plan names only", () => {
  for (const k of KEYS) {
    assert.ok(k.what && k.plans && k.billed && k.where, k.name);
    assert.doesNotMatch(`${k.what} ${k.plans} ${k.billed}`, /\$\d|Launch|Grow plan|Signature|Basic and Pro|LLC/, k.name);
  }
});
