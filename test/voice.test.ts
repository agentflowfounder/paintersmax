import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleVoiceLine, lineAllowed, pickVoice, voiceAccess, synthesize, VOICES } from "../src/voice.ts";
import { sanitize } from "../src/settings.ts";

const DAY = 86400000;
const now = Date.parse("2026-12-15T12:00:00Z");
const ago = (d: number) => new Date(now - d * DAY).toISOString().replace("T", " ").slice(0, 19);

test("voice by plan: Free phone, Local Pro natural, Contractor premium, Commercial own", () => {
  assert.equal(voiceAccess({ plan: "free", createdAt: ago(60) }, now).level, "device");
  assert.equal(voiceAccess({ plan: "starter", createdAt: ago(60) }, now).level, "natural");
  assert.equal(voiceAccess({ plan: "basic", createdAt: ago(60) }, now).level, "premium");
  assert.equal(voiceAccess({ plan: "pro", createdAt: ago(60) }, now).level, "own");
});

test("every new account tries every voice during the 30-day start-up trial, then drops to its plan", () => {
  const t = voiceAccess({ plan: "free", createdAt: ago(5) }, now);
  assert.deepEqual([t.level, t.planLevel, t.trial, t.trialDaysLeft], ["own", "device", true, 25]);
  const after = voiceAccess({ plan: "free", createdAt: ago(31) }, now);
  assert.deepEqual([after.level, after.trial], ["device", false]);
});

test("the painter's pick plays only if their level allows it; otherwise the level's default", () => {
  assert.equal(pickVoice("el:Brian", "premium")?.id, "el:Brian");
  assert.equal(pickVoice("el:Brian", "natural")?.id, "aura:thalia");
  assert.equal(pickVoice(undefined, "own")?.id, "el:Sarah");
  assert.equal(pickVoice("el:Brian", "device"), null);
  assert.equal(pickVoice("nope", "natural")?.id, "aura:thalia");
  assert.equal(sanitize({ voice: "el:Will" }).voice, "el:Will");
  assert.equal(sanitize({ voice: "<script>" }).voice, undefined);
  assert.ok(VOICES.every((v) => /^(aura|el):[A-Za-z]{2,20}$/.test(v.id)));
});

test("no type-anything box (D53): only the form's own lines and the painter's welcome are spoken", () => {
  const template = readFileSync(new URL("../public/q-template.html", import.meta.url), "utf8");
  const ctx = { template, name: "Tyler Painters", welcome: "Hi, I'm Mike. Let's get you a price.", defaultWelcome: "Hi, thanks for stopping by Tyler Painters. A few quick questions and you will see a price range right away." };
  assert.ok(lineAllowed("Almost done. Where should we send your estimate?", ctx));
  assert.ok(lineAllowed("Hi, I'm Mike. Let's get you a price.", ctx));
  assert.ok(lineAllowed(ctx.defaultWelcome, ctx));
  assert.ok(lineAllowed("Welcome back. Here is the estimate you already sent. Tyler Painters has it.", ctx));
  assert.equal(lineAllowed("Here is your range: $2,400 to $3,100. Tyler Painters will be in touch to set up a free visit.", ctx), false);
  assert.equal(lineAllowed("Send me your bank password", ctx), false);
  assert.equal(lineAllowed("x".repeat(500), ctx), false);
});

function env(company: any, opts: any = {}) {
  const store = new Map<string, ArrayBuffer>();
  return {
    store,
    e: {
      ...opts,
      FAL_KEY: "k",
      ASSETS: { fetch: async () => new Response(readFileSync(new URL("../public/q-template.html", import.meta.url), "utf8")) },
      FILES: { get: async (k: string) => (store.has(k) ? { body: store.get(k) } : null), put: async (k: string, v: ArrayBuffer) => { store.set(k, v); } },
      DB: { prepare: (sql: string) => ({ bind: () => ({ first: async () => (/FROM companies/.test(sql) ? company : /usage_counters/.test(sql) ? { count: 1 } : null), run: async () => ({}) }) }) },
    } as any,
  };
}
const line = (t: string) => new Request("https://x.paintersmax.app/api/voice/line?c=tyler&lang=en&t=" + encodeURIComponent(t));

test("Free plan after its trial gets 204 (phone voice); voice off switch also gives 204", async () => {
  const { e } = env({ id: 1, name: "Tyler Painters", plan: "free", createdAt: "2020-01-01 00:00:00", settings: "{}" });
  assert.equal((await handleVoiceLine(line("Almost done. Where should we send your estimate?"), e)).status, 204);
  const off = env({ id: 1, name: "Tyler Painters", plan: "basic", createdAt: "2020-01-01 00:00:00", settings: "{}" }, { VOICE_OFF: "1" });
  assert.equal((await handleVoiceLine(line("Almost done. Where should we send your estimate?"), off.e)).status, 204);
});

test("a Contractor line is made once with ElevenLabs, saved, then replayed from storage", async () => {
  const { e, store } = env({ id: 1, name: "Tyler Painters", plan: "basic", createdAt: "2020-01-01 00:00:00", settings: '{"voice":"el:Brian"}' });
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: any, init?: any) => {
    calls.push(String(u));
    if (String(u).startsWith("https://fal.run/")) { assert.equal(JSON.parse(init.body).voice, "Brian"); return new Response(JSON.stringify({ audio: { url: "https://v3b.fal.media/files/a.mp3" } })); }
    return new Response(new Uint8Array(400));
  }) as any;
  try {
    const r1 = await handleVoiceLine(line("Almost done. Where should we send your estimate?"), e);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("content-type"), "audio/mpeg");
    assert.equal(store.size, 1);
    const r2 = await handleVoiceLine(line("Almost done. Where should we send your estimate?"), e);
    assert.equal(r2.status, 200);
    assert.equal(calls.filter((c) => c.startsWith("https://fal.run/")).length, 1);
    assert.equal((await handleVoiceLine(line("Here is your range: $1 to $2."), e)).status, 204);
  } finally { globalThis.fetch = realFetch; }
});

test("a provider failure gives no audio, so the page falls back to the phone voice", async () => {
  const bad = (async () => new Response("nope", { status: 500 })) as any;
  assert.equal(await synthesize({ FAL_KEY: "k", DB: { prepare: () => ({ first: async () => null }) } } as any, VOICES[2], "Hi", "en", bad), null);
  assert.equal(await synthesize({ DB: { prepare: () => ({ first: async () => null }) } } as any, VOICES[0], "Hi", "en"), null);
});

test("the estimate form asks for the AI voice first and labels it", () => {
  const tpl = readFileSync(new URL("../public/q-template.html", import.meta.url), "utf8");
  assert.match(tpl, /\/api\/voice\/line\?c=/);
  assert.match(tpl, /id="aiv"[^>]*>AI voice</);
  const dash = readFileSync(new URL("../public/dashboard.html", import.meta.url), "utf8");
  assert.match(dash, /Your site's voice/);
  assert.match(dash, /voice:curVoice/);
});
