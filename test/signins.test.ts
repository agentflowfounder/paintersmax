import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLAN_DAYS, planDays, deviceLabel, cityLabel, newSignInEmail, sendsNewSignInEmail, HISTORY_RULE } from "../src/signins.ts";
import { sessionDays } from "../src/auth.ts";

// D68 (approved 12/16/2026): stay-signed-in time by plan.
test("stay-signed-in days follow the plan", () => {
  assert.deepEqual(PLAN_DAYS, { free: 30, starter: 90, basic: 90, pro: 30 });
  assert.equal(planDays("nope"), 30);
  assert.equal(sendsNewSignInEmail("free"), false);
  for (const p of ["starter", "basic", "pro"]) assert.equal(sendsNewSignInEmail(p), true);
  assert.equal(HISTORY_RULE.free.count, 0);
  assert.equal(HISTORY_RULE.starter.count, 10);
  assert.equal(HISTORY_RULE.basic.days, 90);
  assert.equal(HISTORY_RULE.pro.days, 365);
});

const dbFor = (row: unknown) => ({ prepare: () => ({ bind: () => ({ first: async () => row }) }) }) as any;
test("sessionDays: plan time with keep, 14 days without, 14 for admin", async () => {
  const old = "2020-01-01T00:00:00.000Z";
  assert.equal(await sessionDays({ DB: dbFor({ slug: "x", plan: "starter", createdAt: old }) } as any, 1, true), 90);
  assert.equal(await sessionDays({ DB: dbFor({ slug: "x", plan: "pro", createdAt: old }) } as any, 1, true), 30);
  assert.equal(await sessionDays({ DB: dbFor({ slug: "x", plan: "starter", createdAt: old }) } as any, 1, false), 14);
  assert.equal(await sessionDays({ DB: dbFor({ slug: "paintersmax-master", plan: "pro", createdAt: old }) } as any, 1, true), 14);
});

test("device and city labels are short and never include an address", () => {
  assert.match(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Version/17.0 Mobile Safari/604"), /iPhone/);
  const req = { cf: { city: "Tyler", regionCode: "TX" } } as unknown as Request;
  assert.match(cityLabel(req), /Tyler/);
});

test("the New sign-in email follows the wording rules (D72) in both languages", () => {
  for (const lang of ["en", "es"] as const) {
    const m = newSignInEmail({ lang, company: "Tyler Painters", email: "a@x.com", device: "iPhone, Safari", city: "Tyler, TX", when: "12/16/2026" });
    assert.match(m.text, /https:\/\/paintersmax\.app\/your-signin/);
    assert.doesNotMatch(m.subject + m.text, /bank-level|100% secure|guaranteed|certified|fully compliant/i);
  }
});

test("sessions no longer slide forward (D78) and the new pages exist", () => {
  const auth = readFileSync(new URL("../src/auth.ts", import.meta.url), "utf8");
  assert.doesNotMatch(auth, /refreshSession|slideDays/);
  const sec = readFileSync(new URL("../public/security.html", import.meta.url), "utf8");
  assert.doesNotMatch(sec, /bank-level|100% secure|guaranteed|certified|fully compliant/i);
  assert.match(sec, /30 days/);
  assert.match(sec, /Cómo protegemos su negocio/);
  const mine = readFileSync(new URL("../public/your-signin.html", import.meta.url), "utf8");
  assert.match(mine, /signout_all/);
  const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(index, /pathname === "\/api\/signin"/);
});

test("pricing, privacy and terms carry the same security facts as D68", () => {
  const pr = readFileSync(new URL("../public/pricing.html", import.meta.url), "utf8");
  assert.match(pr, /Stay signed in on your phone<\/td><td>30 days<\/td><td>90 days<\/td><td>90 days<\/td><td>30 days<\/td>/);
  assert.match(pr, /passkey[^<]*<\/td><td>&ndash;<\/td><td>&ndash;<\/td><td>Yes<\/td><td>Yes/);
  for (const f of ["pricing", "privacy", "terms", "security", "cant-get-in", "claim", "your-signin"]) {
    assert.doesNotMatch(readFileSync(new URL(`../public/${f}.html`, import.meta.url), "utf8"), /bank-level|100% secure|fully compliant|certified/i, f);
  }
});
