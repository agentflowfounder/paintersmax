import test from "node:test";
import assert from "node:assert/strict";
import * as b from "../src/broadcasts.ts";
import { PERMS, AREAS } from "../src/adminroles.ts";
import type { SubRow } from "../src/subscriptions.ts";

const row = (companyId: number, o: Partial<SubRow> = {}): SubRow => ({
  companyId, name: `Co ${companyId}`, slug: `co-${companyId}`, email: `c${companyId}@example.com`, door: "grow", state: "paid",
  startedOn: "", renewsOn: "", daysToRenewal: null, renewalCents: 0, paidCents: 0, refundUntil: null, refundCents: 0,
  founding: false, promoCode: "", outreach: "none", outreachNote: "", outreachOn: "", ...o,
});

test("only master admins (owner role) and God Mode see Broadcasts; no team role has it", () => {
  assert.ok(AREAS.includes("broadcasts"));
  assert.ok(PERMS.owner.see.includes("broadcasts") && PERMS.owner.change.includes("broadcasts"));
  for (const r of ["support", "sales", "billing", "readonly"] as const) {
    assert.ok(!PERMS[r].see.includes("broadcasts"), r);
    assert.ok(!PERMS[r].change.includes("broadcasts"), r);
  }
});

test("audience labels use the current plan names only", () => {
  const all = Object.values(b.WHO_LABELS).join(" ");
  assert.match(all, /Local Pro, Contractor, Commercial/);
  assert.doesNotMatch(all, /Launch|Grow|Signature|Basic|Starter/);
});

test("footer: business name, own unsubscribe link, PO box, no LLC; one language each", () => {
  const en = b.fillFooter("en", "Tyler Pro Painting", "https://paintersmax.app/unsubscribe?c=5&t=abc");
  assert.match(en, /Tyler Pro Painting has a PaintersMax account/);
  assert.match(en, /https:\/\/paintersmax\.app\/unsubscribe\?c=5&t=abc/);
  assert.match(en, /PO BOX 1077, TYLER TX 75701/);
  assert.doesNotMatch(en, /LLC|Dallas, TX 75201/);
  const es = b.fillFooter("es", "Pinturas Ana", "L");
  assert.match(es, /Pinturas Ana tiene una cuenta/);
  assert.match(es, /PO BOX 1077, TYLER TX 75701/);
  assert.doesNotMatch(es, /You get this email/);
  assert.equal(b.unsubLink(5, "t"), "https://paintersmax.app/unsubscribe?c=5&t=t");
  assert.equal(b.unsubLink(5, "t", "es"), "https://paintersmax.app/unsubscribe?c=5&t=t&lang=es");
});

test("each client gets one language: Spanish only when they use Spanish and it was written", () => {
  const bc = { subject: "Hi", body: "Hello", subjectEs: "Hola", bodyEs: "Buenas" };
  assert.equal(b.emailLang(bc, "es"), "es");
  assert.equal(b.emailLang(bc, "en"), "en");
  assert.equal(b.emailLang({ ...bc, bodyEs: "" }, "es"), "en");
  const p = b.emailParts(bc, "es", "pie");
  assert.equal(p.subject, "Hola");
  assert.equal(p.text, "Buenas\n\n--\npie");
  assert.doesNotMatch(p.text + p.subject, /Hello|Hi\b/);
});

test("audiences: plans, renewal states, test accounts; cancelled and refunded never", () => {
  const all = { who: "all" as const, doors: [] };
  assert.equal(b.inAudience(all, "free", "free"), true);
  assert.equal(b.inAudience(all, "grow", "cancelled"), false);
  assert.equal(b.inAudience(all, "grow", "refunded"), false);
  assert.equal(b.inAudience({ who: "paid", doors: [] }, "free", "free"), false);
  assert.equal(b.inAudience({ who: "due", doors: [] }, "grow", "due_30"), true);
  assert.equal(b.inAudience({ who: "missed", doors: [] }, "grow", "paid"), false);
  assert.equal(b.inAudience({ who: "all", doors: ["signature"] }, "grow", "paid"), false);
  assert.equal(b.inAudience({ who: "test", doors: [] }, "grow", "paid", false), false);
  assert.equal(b.inAudience({ who: "test", doors: [] }, "grow", "paid", true), true);
});

test("recipients leave out the master company, unsubscribed, do-not-contact, test accounts and missing emails", () => {
  const subs = [row(1, { slug: "paintersmax-master" }), row(2), row(3), row(4), row(5), row(6, { email: "" }), row(7)];
  const f = { noContact: new Set([3]), test: new Set([4]), unsub: new Set([5]) };
  const r = b.pickRecipients(subs, { who: "all", doors: [] }, f);
  assert.deepEqual(r.rows.map((x) => x.companyId), [2, 7]);
  assert.deepEqual(r.skipped, { noContact: 1, unsubscribed: 1, test: 1, noEmail: 1 });
  const t = b.pickRecipients(subs, { who: "test", doors: [] }, f);
  assert.deepEqual(t.rows.map((x) => x.companyId), [4]);
});

test("drafts need a name, a channel, English text, both Spanish parts or none, and a future last day for the notice", () => {
  const base = b.readBroadcast({ id: "abc123x", title: "T", subject: "S", body: "B", email: true, banner: false })!;
  assert.equal(b.draftProblem(base, "2026-12-15"), "");
  assert.match(b.draftProblem({ ...base, title: "" }, "2026-12-15"), /name/);
  assert.match(b.draftProblem({ ...base, email: false }, "2026-12-15"), /email, a Home screen notice/);
  assert.match(b.draftProblem({ ...base, subjectEs: "Hola" }, "2026-12-15"), /Spanish/);
  assert.match(b.draftProblem({ ...base, banner: true, bannerUntil: "" }, "2026-12-15"), /last day/);
  assert.match(b.draftProblem({ ...base, banner: true, bannerUntil: "2026-12-14" }, "2026-12-15"), /past/);
  const r = b.readBroadcast({ id: "abc123x", title: "T", who: "nonsense", doors: ["grow", "bad"], status: "weird" })!;
  assert.equal(r.who, "all");
  assert.deepEqual(r.doors, ["grow"]);
  assert.equal(r.status, "draft");
  assert.equal(b.readBroadcast({ id: "!" }), null);
});

test("calm emails: an inbox that already had a non-urgent email today waits for tomorrow", () => {
  const rows = [row(1), row(2), row(3)];
  const r = b.nextBatch(rows, { day: "2026-12-15", to: ["c2@example.com"] }, "2026-12-15", 20);
  assert.deepEqual(r.now.map((x) => x.companyId), [1, 3]);
  assert.equal(r.tomorrow, 1);
  const small = b.nextBatch(rows, { day: "", to: [] }, "2026-12-15", 2);
  assert.equal(small.now.length, 2);
  assert.equal(small.tomorrow, 0);
});

// ------------------------------------------------------------ the send flow against a small in-memory database

function fakeEnv(companies: { id: number; name: string; slug: string; plan: string; email: string; lang?: string }[]) {
  const kv = new Map<string, string>();
  const stmt = (sql: string, args: unknown[]) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first() {
      if (sql.startsWith("SELECT value FROM app_settings WHERE key = ?")) return kv.has(args[0] as string) ? { value: kv.get(args[0] as string) } : null;
      if (sql.startsWith("SELECT name FROM companies")) return companies.find((c) => c.id === args[0]) ?? null;
      if (sql.startsWith("SELECT plan FROM companies")) return companies.find((c) => c.id === args[0]) ?? null;
      throw new Error("unexpected first: " + sql);
    },
    async all() {
      if (sql.startsWith("SELECT key, value FROM app_settings")) return { results: [...kv].filter(([k]) => k >= (args[0] as string) && k < (args[1] as string)).sort().map(([key, value]) => ({ key, value })) };
      if (sql.includes("FROM companies c")) return { results: companies.map((c) => ({ id: c.id, name: c.name, slug: c.slug, plan: c.plan, email: c.email })) };
      if (sql.startsWith("SELECT company_id, data FROM company_profiles")) return { results: companies.filter((c) => c.lang).map((c) => ({ company_id: c.id, data: JSON.stringify({ language: { ui: c.lang } }) })) };
      throw new Error("unexpected all: " + sql);
    },
    async run() {
      if (sql.startsWith("INSERT INTO app_settings") && sql.includes("DO UPDATE")) { kv.set(args[0] as string, args[1] as string); return { meta: { changes: 1 } }; }
      if (sql.startsWith("INSERT INTO app_settings")) { if (kv.has(args[0] as string)) return { meta: { changes: 0 } }; kv.set(args[0] as string, args[1] as string); return { meta: { changes: 1 } }; }
      if (sql.startsWith("UPDATE app_settings")) { if (kv.get(args[1] as string) !== args[2]) return { meta: { changes: 0 } }; kv.set(args[1] as string, args[0] as string); return { meta: { changes: 1 } }; }
      if (sql.startsWith("DELETE FROM app_settings")) { kv.delete(args[0] as string); return { meta: { changes: 1 } }; }
      throw new Error("unexpected run: " + sql);
    },
  });
  return { env: { DB: { prepare: (sql: string) => stmt(sql, []) }, RESEND_API_KEY: "test" } as any, kv };
}

test("sending: blocked while emails are off, needs the count typed, skips test accounts, one language each, never twice", async () => {
  const { env, kv } = fakeEnv([
    { id: 1, name: "PaintersMax", slug: "paintersmax-master", plan: "signature", email: "boss@example.com" },
    { id: 2, name: "Ana Painting", slug: "ana", plan: "grow", email: "ana@example.com", lang: "es" },
    { id: 3, name: "Bob Painting", slug: "bob", plan: "launch", email: "bob@example.com" },
    { id: 4, name: "Test Co", slug: "test-co", plan: "grow", email: "test@example.com" },
  ]);
  kv.set("admnote:4", JSON.stringify({ notes: [], flags: ["test_account"] }));
  const sent: any[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_u: string, init: any) => { sent.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); }) as any;
  try {
    const today = "2026-12-15";
    const s = await b.saveBroadcast(env, { title: "Winter", subject: "News", body: "Hello", subjectEs: "Noticias", bodyEs: "Hola", who: "all", email: true, banner: true, bannerUntil: "2026-12-31" }, "boss@example.com", today);
    assert.ok(s.ok);
    const id = s.ok ? s.broadcast.id : "";
    const off = await b.sendBatch(env, { id, confirm: 2 }, "boss@example.com", today);
    assert.ok(!off.ok && /switched off/.test(off.error));
    await b.saveSettings(env, { emailsOn: true }, "boss@example.com", today);
    const wrong = await b.sendBatch(env, { id, confirm: 3 }, "boss@example.com", today);
    assert.ok(!wrong.ok && /Type 2/.test(wrong.error));
    assert.equal(sent.length, 0);
    const r = await b.sendBatch(env, { id, confirm: 2 }, "boss@example.com", today);
    assert.ok(r.ok);
    assert.equal(r.ok && r.broadcast.status, "sent");
    assert.deepEqual(sent.map((m) => m.to[0]).sort(), ["ana@example.com", "bob@example.com"]);
    const ana = sent.find((m) => m.to[0] === "ana@example.com");
    assert.equal(ana.subject, "Noticias");
    assert.match(ana.text, /^Hola/);
    assert.doesNotMatch(ana.text, /Hello/);
    assert.match(ana.text, /lang=es/);
    assert.match(ana.headers["List-Unsubscribe"], /^<https:\/\/paintersmax\.app\/api\/unsubscribe\?c=2&t=[a-f0-9]{32}>$/);
    const bob = sent.find((m) => m.to[0] === "bob@example.com");
    assert.equal(bob.subject, "News");
    assert.match(bob.text, /PO BOX 1077, TYLER TX 75701/);
    const again = await b.sendBatch(env, { id, confirm: 2 }, "boss@example.com", today);
    assert.ok(!again.ok && /already sent/.test(again.error));
    assert.equal(sent.length, 2);
    // the Home screen notice shows for the clients in the audience, test accounts included
    assert.equal((await b.bannersFor(env, 3, "launch", today)).length, 1);
    assert.equal((await b.bannersFor(env, 4, "grow", today)).length, 1);
    assert.equal((await b.bannersFor(env, 3, "launch", "2027-01-01")).length, 0);
    // a client who unsubscribes is left out of the next one
    const token = JSON.parse(kv.get("bcun:3")!).token;
    assert.deepEqual(await b.unsubSet(env, 3, token, true), { ok: true, name: "Bob Painting" });
    assert.deepEqual(await b.unsubSet(env, 3, "0".repeat(32), true), { ok: false });
    const next = await b.audienceRows(env, { who: "all", doors: [] }, today);
    assert.deepEqual(next.rows.map((x) => x.companyId), [2]);
    // and both already had today's calm-email slot, so a second broadcast waits for tomorrow
    const s2 = await b.saveBroadcast(env, { title: "Two", subject: "More", body: "Again", who: "all", email: true }, "boss@example.com", today);
    const r2 = await b.sendBatch(env, { id: s2.ok ? s2.broadcast.id : "", confirm: 1 }, "boss@example.com", today);
    assert.ok(r2.ok);
    assert.equal(r2.ok && r2.sentNow, 0);
    assert.equal(r2.ok && r2.waitingTomorrow, 1);
    assert.equal(r2.ok && r2.broadcast.status, "sending");
    assert.equal(sent.length, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a Home screen notice only: no email switch needed, confirm with 0", async () => {
  const { env } = fakeEnv([{ id: 2, name: "Ana", slug: "ana", plan: "free", email: "a@example.com" }]);
  const s = await b.saveBroadcast(env, { title: "N", subject: "Holiday hours", body: "Closed 12/25", who: "free", email: false, banner: true, bannerUntil: "2026-12-26" }, "x", "2026-12-15");
  assert.ok(s.ok);
  const r = await b.sendBatch(env, { id: s.ok ? s.broadcast.id : "", confirm: 0 }, "x", "2026-12-15");
  assert.ok(r.ok && r.broadcast.status === "sent");
  assert.equal((await b.bannersFor(env, 2, "free", "2026-12-15"))[0].subject, "Holiday hours");
  const end = await b.endNotice(env, s.ok ? s.broadcast.id : "", "2026-12-15");
  assert.ok(end.ok);
  assert.equal((await b.bannersFor(env, 2, "free", "2026-12-15")).length, 0);
});
