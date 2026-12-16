import { test } from "node:test";
import assert from "node:assert/strict";
import { randomToken, readCookie, sha256Hex } from "../src/auth.ts";

test("tokens are 64 hex chars and unique", () => {
  const a = randomToken();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, randomToken());
});

test("sha256 matches a known value", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("cookie parsing", () => {
  assert.equal(readCookie("a=1; pm_session=xyz; b=2", "pm_session"), "xyz");
  assert.equal(readCookie(null, "pm_session"), null);
  assert.equal(readCookie("a=1", "pm_session"), null);
});

import { signInLinkPage } from "../src/auth.ts";

test("opening a sign-in link shows a Sign in button and never uses the link", async () => {
  const t = "a".repeat(64);
  const r = signInLinkPage(t, "ready");
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /method="post" action="\/api\/auth\/verify"/);
  assert.match(html, new RegExp(`value="${t}"`));
  assert.match(html, />Sign in</);
  assert.doesNotMatch(html, /Entrar/);
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("the sign-in page shows one language at a time, with a switch to the other", async () => {
  const t = "a".repeat(64);
  const es = await signInLinkPage(t, "ready", "es").text();
  assert.match(es, />Entrar</);
  assert.doesNotMatch(es, /Sign in/);
  assert.match(es, new RegExp(`token=${t}&amp;lang=en`));
  const en = await signInLinkPage(t, "ready", "en").text();
  assert.match(en, /lang=es/);
  assert.doesNotMatch(en, /Entrar/);
});

import { pickLang } from "../src/auth.ts";

test("the page language follows the link, then the browser's first language, and defaults to English", () => {
  assert.equal(pickLang("es", "en-US,en;q=0.9"), "es");
  assert.equal(pickLang(null, "es-MX,es;q=0.9,en;q=0.8"), "es");
  assert.equal(pickLang(null, "en-US,es;q=0.8"), "en");
  assert.equal(pickLang(null, null), "en");
  assert.equal(pickLang("fr", "pt-BR"), "en");
});

test("a bad or used sign-in link explains itself in one language and links to a new one", async () => {
  for (const r of [signInLinkPage("<script>", "ready"), signInLinkPage(null, "bad")]) {
    assert.equal(r.status, 400);
    const html = await r.text();
    assert.match(html, /href="\/login"/);
    assert.match(html, /Get a new link/);
    assert.doesNotMatch(html, /Pida uno nuevo/);
    assert.doesNotMatch(html, /<script>/);
  }
  assert.match(await signInLinkPage(null, "bad", "es").text(), /Pida uno nuevo/);
});

import { loginEmail } from "../src/auth.ts";

test("the sign-in email follows the painter's language, and the first one welcomes them", () => {
  const en = loginEmail("https://x/l", { lang: "en" });
  assert.equal(en.subject, "Your PaintersMax sign-in link");
  const es = loginEmail("https://x/l", { lang: "es", welcome: { company: "Pinturas Tyler", credits: 250 } });
  assert.match(es.subject, /enlace de acceso/);
  assert.match(es.text, /Pinturas Tyler/);
  assert.match(es.text, /250 créditos/);
  assert.match(es.text, /https:\/\/x\/l/);
  const w = loginEmail("https://x/l", { lang: "en", welcome: { company: "Bright Co", credits: 0 } });
  assert.match(w.subject, /^Welcome/);
  assert.doesNotMatch(w.text, /credits/);
});

import { KEEP_DAYS, sessionDays, startSession } from "../src/auth.ts";

test("keep me signed in (D66): checked box on the sign-in page, in the page's language only", async () => {
  const t = "a".repeat(64);
  const en = await signInLinkPage(t, "ready", "en").text();
  assert.match(en, /name="keep" value="1" checked/);
  assert.match(en, /Keep me signed in on this device \(up to 90 days\)/);
  const es = await signInLinkPage(t, "ready", "es").text();
  assert.match(es, /Mantener mi sesión abierta en este dispositivo \(hasta 90 días\)/);
  assert.doesNotMatch(es, /Keep me/);
});

test("keep me signed in lasts the plan time (Local Pro 90); admin logins and unchecked stay 14", async () => {
  const fakeEnv = (slug: string) => {
    const inserts: unknown[][] = [];
    const env: any = { DB: { prepare: (sql: string) => ({ bind: (...a: unknown[]) => ({ first: async () => ({ slug, plan: "starter", createdAt: "2020-01-01T00:00:00.000Z" }), run: async () => { if (sql.startsWith("INSERT")) inserts.push(a); } }) }) } };
    return { env, inserts };
  };
  assert.equal(KEEP_DAYS, 90);
  assert.equal(await sessionDays(fakeEnv("tyler-painters").env, 3, true), 90);
  assert.equal(await sessionDays(fakeEnv("tyler-painters").env, 3, false), 14);
  assert.equal(await sessionDays(fakeEnv("paintersmax-master").env, 2, true), 14);
  const f = fakeEnv("tyler-painters");
  const { cookie } = await startSession(f.env, 3, true);
  assert.match(cookie, new RegExp(`Max-Age=${90 * 86400}`));
  const days = (Date.parse(String(f.inserts[0][2])) - Date.now()) / 86_400_000;
  assert.ok(days > 89.9 && days <= 90);
});

import { peekLoginLink } from "../src/auth.ts";

test("the sign-in email says which company it is for, when it was asked for, and that only the newest link works", () => {
  const en = loginEmail("https://x/l", { lang: "en", company: "Tyler Painters", email: "t@x.com", when: "12/15/2026, 1:46 PM CT" });
  assert.match(en.text, /Account: Tyler Painters \(t@x\.com\)\. Asked for on 12\/15\/2026, 1:46 PM CT/);
  assert.match(en.text, /Only the newest link works/);
  assert.match(en.text, /Nobody can get in without this link/);
  const es = loginEmail("https://x/l", { lang: "es", company: "Tyler Painters", email: "t@x.com", when: "15/12/2026 1:46 PM CT" });
  assert.match(es.subject, /enlace de acceso/);
  assert.match(es.text, /Cuenta: Tyler Painters/);
  assert.doesNotMatch(es.text, /Account:/);
});

test("the Sign in page names the account (escaped) and a bad link shows nothing about anyone", async () => {
  const t = "a".repeat(64);
  const html = await signInLinkPage(t, "ready", "en", { email: "t@x.com", company: "Tyler <b>Painters</b>" }).text();
  assert.match(html, /You are signing in as <b>t@x\.com<\/b>/);
  assert.match(html, /Tyler &lt;b&gt;Painters&lt;\/b&gt;/);
  const es = await signInLinkPage(t, "ready", "es", { email: "t@x.com", company: "Tyler" }).text();
  assert.match(es, /Va a entrar como/);
  const bad = await signInLinkPage(null, "bad", "en", { email: "t@x.com", company: "Tyler" }).text();
  assert.doesNotMatch(bad, /t@x\.com/);
  assert.equal(await peekLoginLink({} as any, "not-a-token"), null);
});
