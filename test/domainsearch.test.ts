import test from "node:test";
import assert from "node:assert/strict";
import { checkNames, cleanDomain, findNames, nameIdeas, parseNames, readDomain, reasonText, sortResults, words } from "../src/domainsearch.ts";

test("cleanDomain keeps real domain names only", () => {
  assert.equal(cleanDomain(" https://www.RiveraPainting.com/about "), "riverapainting.com");
  assert.equal(cleanDomain("longview-painters.pro."), "longview-painters.pro");
  for (const bad of ["", "nodot", "-bad.com", "bad-.com", "a b.com", "x.c0m", "<script>.com", "a".repeat(64) + ".com"]) assert.equal(cleanDomain(bad), "", bad);
});

test("parseNames splits, cleans, drops repeats and caps at 20", () => {
  assert.deepEqual(parseNames("a1.com, a1.com\nb2.pro;  junk  c3.net"), ["a1.com", "b2.pro", "c3.net"]);
  assert.equal(parseNames(Array.from({ length: 30 }, (_, i) => `n${i}.com`).join(",")).length, 20);
});

test("words drops company endings and cleans symbols", () => {
  assert.deepEqual(words("Rivera & Sons Painting, LLC"), ["rivera", "and", "sons", "painting"]);
  assert.deepEqual(words("O'Neil's Co."), ["oneils"]);
});

test("nameIdeas makes .com then .pro names from the business and city", () => {
  const n = nameIdeas("Rivera Painting LLC", "Longview");
  assert.equal(n[0], "riverapainting.com");
  assert.ok(n.includes("longviewpainters.com"));
  assert.ok(n.includes("riverapaintingtx.com"));
  assert.ok(n.includes("riverapainting.pro"));
  assert.ok(!n.includes("riverapaintingpainting.com"));
  assert.ok(n.length <= 20 && n.every((x) => cleanDomain(x) === x));
  assert.ok(nameIdeas("Rivera", "").includes("riverapainting.com"));
  assert.deepEqual(nameIdeas("", ""), []);
});

test("readDomain turns Cloudflare answers into plain results", () => {
  assert.deepEqual(readDomain({ name: "a1.com", registrable: true, tier: "standard", pricing: { currency: "USD", registration_cost: "10.44", renewal_cost: "10.44" } }, "live", true), {
    name: "a1.com", available: true, premium: false, costCents: 1044, renewCents: 1044, why: "", source: "live", ours: true,
  });
  const taken = readDomain({ name: "b2.uk", registrable: false, reason: "extension_not_supported_via_api" }, "live", false)!;
  assert.equal(taken.available, false);
  assert.equal(taken.costCents, null);
  assert.equal(taken.why, reasonText("extension_not_supported_via_api"));
  assert.equal(reasonText("something_new"), "Not available");
  assert.equal(readDomain({ name: "not a domain" }, "search", false), null);
});

test("sortResults puts available, standard and cheaper names first", () => {
  const r = (name: string, available: boolean, costCents: number | null, premium = false) => ({ name, available, premium, costCents, renewCents: costCents, why: "", source: "live" as const, ours: false });
  const out = sortResults([r("taken.com", false, null), r("prem.com", true, 90000, true), r("dear.pro", true, 1500), r("cheap.com", true, 1044)]);
  assert.deepEqual(out.map((x) => x.name), ["cheap.com", "dear.pro", "prem.com", "taken.com"]);
});

function mockFetch(handler: (url: string, init: any) => { status?: number; body: unknown }) {
  const calls: { url: string; init: any }[] = [];
  const old = globalThis.fetch;
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    const r = handler(String(url), init);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }) as any;
  return { calls, restore: () => { globalThis.fetch = old; } };
}
const env = { CF_REGISTRAR_TOKEN: "test-token", CF_ACCOUNT_ID: "acct123", CF_API_BASE: "https://cf.mock/client/v4" } as any;

test("without the secrets it says how to set it up and calls nothing", async () => {
  const m = mockFetch(() => ({ body: {} }));
  try {
    const r = await findNames({} as any, "Rivera Painting", "Longview");
    assert.ok(r.ok && !r.configured && r.note.includes("CF_REGISTRAR_TOKEN"));
    assert.equal(m.calls.length, 0);
  } finally { m.restore(); }
});

test("findNames searches, then checks our ideas plus Cloudflare's live, and never registers", async () => {
  const m = mockFetch((url, init) => {
    if (url.includes("/registrar/domain-search")) return { body: { success: true, result: { domains: [{ name: "riverapaint.co", registrable: true, tier: "standard", pricing: { registration_cost: "25.00", renewal_cost: "25.00" } }] } } };
    const names: string[] = JSON.parse(init.body).domains;
    return { body: { success: true, result: { domains: names.map((n) => (n === "riverapainting.com" ? { name: n, registrable: false, reason: "domain_unavailable" } : { name: n, registrable: true, tier: "standard", pricing: { registration_cost: n.endsWith(".pro") ? "15.00" : "10.44", renewal_cost: "10.44" } })) } } };
  });
  try {
    const r = await findNames(env, "Rivera Painting", "Longview");
    assert.ok(r.ok && r.configured);
    assert.equal(m.calls.length, 2);
    assert.ok(m.calls[0].url.startsWith("https://cf.mock/client/v4/accounts/acct123/registrar/domain-search?q=rivera%20painting%20longview"));
    assert.equal(m.calls[0].init.headers.authorization, "Bearer test-token");
    assert.ok(m.calls[1].url.endsWith("/accounts/acct123/registrar/domain-check"));
    assert.equal(m.calls[1].init.method, "POST");
    const sent: string[] = JSON.parse(m.calls[1].init.body).domains;
    assert.ok(sent.length <= 20 && sent.includes("riverapainting.com") && sent.includes("riverapaint.co"));
    assert.ok(m.calls.every((c) => !c.url.includes("/registrations")));
    if (!r.configured) return;
    assert.equal(r.results[0].available, true);
    assert.equal(r.results[r.results.length - 1].name, "riverapainting.com");
    assert.equal(r.results.find((x) => x.name === "riverapaint.co")!.ours, false);
    assert.equal(r.results.find((x) => x.name === "longviewpainters.com")!.source, "live");
  } finally { m.restore(); }
});

test("if the live check fails, search answers come back marked as possibly old", async () => {
  const m = mockFetch((url) => url.includes("domain-search")
    ? { body: { success: true, result: { domains: [{ name: "riverapainting.com", registrable: true, pricing: { registration_cost: "10.44", renewal_cost: "10.44" } }] } } }
    : { status: 500, body: { success: false, errors: [{ message: "boom" }] } });
  try {
    const r = await findNames(env, "Rivera Painting", "");
    assert.ok(r.ok && r.configured && r.results[0].source === "search" && r.note.includes("few hours old"));
  } finally { m.restore(); }
});

test("checkNames explains a refused token and too many searches in plain words", async () => {
  let status = 403;
  const m = mockFetch(() => ({ status, body: { success: false, errors: [{ message: "Authentication error" }] } }));
  try {
    const a = await checkNames(env, ["a1.com"]);
    assert.ok(!a.ok && a.error.includes("Registrar Domains Read"));
    status = 429;
    const b = await checkNames(env, ["a1.com"]);
    assert.ok(!b.ok && b.error.includes("Too many"));
    const c = await checkNames(env, ["not a domain"]);
    assert.ok(!c.ok && c.error.includes("full domain name"));
    assert.equal(m.calls.length, 2);
  } finally { m.restore(); }
});
