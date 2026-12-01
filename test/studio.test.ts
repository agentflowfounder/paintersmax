import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { CREDIT_COST } from "../src/credits.ts";
import { FEATURE_GROUP } from "../src/envelopes.ts";
import { PLAN_LIMITS } from "../src/usage.ts";
import { sha256Hex } from "../src/auth.ts";
import { DEFAULT_ST, PRESETS, SAFETY_TAIL, buildInput, cleanSettings, expired, handleStudio, handleStudioJob, handleStudioLibrary, handleStudioRun, isDataImage, listItems, pollJob, studioCleanup } from "../src/studio.ts";

const PNG = "data:image/png;base64," + "A".repeat(400);

/** SQLite shaped like D1, plus a fake R2, with one master company (id 1) and one client (id 7). */
function realEnv(extra: Record<string, unknown> = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE companies (id INTEGER PRIMARY KEY, slug TEXT, plan TEXT, created_at TEXT);INSERT INTO companies VALUES (1, 'paintersmax-master', 'pro', '2026-01-01'), (7, 'joe', 'basic', '2025-01-01'), (8, 'freebie', 'free', '2025-01-01');");
  db.exec("CREATE TABLE usage_counters (company_id INTEGER NOT NULL, feature TEXT NOT NULL, period TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (company_id, feature, period));");
  db.exec("CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT);");
  db.exec("ALTER TABLE companies ADD COLUMN name TEXT;");
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, company_id INTEGER, role TEXT, email TEXT);INSERT INTO users VALUES (1, 1, 'owner', 'o@x'), (2, 7, 'owner', 'j@x'), (3, 8, 'owner', 'f@x');");
  db.exec("CREATE TABLE sessions (token_hash TEXT, user_id INTEGER, expires_at TEXT);");
  const DB = {
    prepare(sql: string) {
      const st = db.prepare(sql);
      const bound = (...a: any[]) => ({
        async first() { return (st.get(...a) as any) ?? null; },
        async run() { const r = st.run(...a); return { meta: { changes: Number(r.changes) } }; },
        async all() { return { results: st.all(...a) }; },
      });
      return { bind: bound, ...bound() };
    },
  };
  const r2 = new Map<string, Uint8Array>();
  const FILES = {
    async put(k: string, v: any) { r2.set(k, v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(await new Response(v).arrayBuffer())); },
    async get(k: string) { const o = r2.get(k); return o ? { size: o.byteLength, body: o } : null; },
    async delete(k: string) { r2.delete(k); },
  };
  return { env: { DB, FILES, FAL_KEY: "k", ...extra } as any, db, r2 };
}
const count = (db: DatabaseSync, co: number, feature: string) => (db.prepare("SELECT COALESCE(SUM(count),0) AS n FROM usage_counters WHERE company_id = ? AND feature = ?").get(co, feature) as any).n as number;
const setOn = (db: DatabaseSync, s: Record<string, unknown> = {}) =>
  db.prepare("INSERT INTO app_settings (key, value) VALUES ('studio:settings', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify({ ...DEFAULT_ST, enabled: true, ...s }));
/** Gives company `co` credits (one grant row, as credits.ts stores them). */
function grant(db: DatabaseSync, co: number, credits: number) {
  db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?)").run(`aicred:${co}`, JSON.stringify({ grants: [{ id: "g1", credits, source: "topup", on: "2026-11-01", expiresOn: "2027-12-31" }] }));
}

test("every studio feature has a credit price, an envelope and no free monthly amount", () => {
  for (const p of Object.values(PRESETS)) {
    assert.ok(CREDIT_COST[p.feature] >= 1, p.id);
    assert.equal(FEATURE_GROUP[p.feature], "marketing");
    for (const plan of ["free", "starter", "basic", "pro"] as const) assert.equal(PLAN_LIMITS[plan][p.feature], 0);
    // At the cheapest credit price ($0.077) the credits cover at least twice what fal charges.
    assert.ok(CREDIT_COST[p.feature] * 0.077 >= p.usd * 2, `${p.id} margin`);
  }
});

test("settings: off by default, values kept in range", () => {
  assert.equal(cleanSettings(null).enabled, false);
  const s = cleanSettings({ enabled: true, dailyRuns: 9999, dailyVideos: -3, monthlyUsd: "abc", keepDays: 1, videoPaidOnly: false });
  assert.deepEqual(s, { enabled: true, dailyRuns: 200, dailyVideos: 0, videoPaidOnly: false, monthlyUsd: DEFAULT_ST.monthlyUsd, keepDays: 7 });
});

test("buildInput: presets get only their own safe fields", () => {
  const img = buildInput("image", { prompt: "  fresh   white kitchen ", ratio: "9:16", steps: 99 });
  assert.ok(img.ok);
  if (img.ok) {
    assert.deepEqual(img.input.image_size, { width: 768, height: 1360 });
    assert.equal(img.input.prompt, `fresh white kitchen ${SAFETY_TAIL}`);
    assert.equal(img.input.steps, undefined);
  }
  assert.equal(buildInput("edit", { prompt: "make it gray" }).ok, false);
  assert.equal(buildInput("edit", { prompt: "make it gray", image: "https://evil.example/x.jpg" }).ok, false);
  const ed = buildInput("edit", { prompt: "make it gray", image: PNG });
  assert.ok(ed.ok && Array.isArray(ed.input.image_urls));
  const v = buildInput("video", { prompt: "slow push in" });
  assert.ok(v.ok && v.input.image_url === undefined && v.input.duration === 6);
  const vp = buildInput("video_pro", { prompt: "slow push in", image: PNG });
  assert.ok(vp.ok && vp.input.image_url === PNG && vp.input.duration === "5");
  const vo = buildInput("voice", { text: "Call us today", voice: "Hacker", lang: "es" });
  assert.ok(vo.ok && vo.input.voice === "Sarah" && vo.input.language_code === "es");
  const mu = buildInput("music", { prompt: "upbeat guitar" });
  assert.ok(mu.ok && mu.input.duration === 30);
  assert.equal(buildInput("image", { prompt: "a celebrity painting a wall" }).ok, false);
  assert.equal(buildInput("image", { prompt: "hi" }).ok, false);
  assert.equal(isDataImage("data:image/svg+xml;base64,AAAA"), false);
});

let COOKIE = "";
const TOKENS: Record<number, string> = { 1: "a".repeat(64), 2: "b".repeat(64), 3: "c".repeat(64) };
async function withSession<T>(userId: number, _co: number, fn: () => Promise<T>, db?: DatabaseSync): Promise<T> {
  COOKIE = `pm_session=${TOKENS[userId]}`;
  return fn();
}
async function addSessions(db: DatabaseSync) {
  for (const [u, t] of Object.entries(TOKENS)) db.prepare("INSERT INTO sessions VALUES (?, ?, '2999-01-01')").run(await sha256Hex(t), Number(u));
}
const get = (path: string) => new Request(`https://paintersmax.app${path}`, { headers: { cookie: COOKIE } });

/** A fake fal: queue submit, status, result, media download. */
function fakeFal(opts: { submitOk?: boolean; status?: string; resultStatus?: number } = {}) {
  const calls: string[] = [];
  const f = (async (url: string, init?: any) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.startsWith("https://queue.fal.run/") && init?.method === "POST") {
      if (opts.submitOk === false) return new Response(JSON.stringify({ detail: "nope" }), { status: 422 });
      return Response.json({ request_id: "r1", status_url: "https://queue.fal.run/x/requests/r1/status", response_url: "https://queue.fal.run/x/requests/r1" });
    }
    if (url.endsWith("/status")) return Response.json({ status: opts.status ?? "COMPLETED" });
    if (url === "https://queue.fal.run/x/requests/r1") {
      if (opts.resultStatus && opts.resultStatus !== 200) return new Response("{}", { status: opts.resultStatus });
      return Response.json({ images: [{ url: "https://v3.fal.media/files/a/out.jpg", content_type: "image/jpeg" }] });
    }
    if (url.startsWith("https://v3.fal.media/")) return new Response(new Uint8Array(2000), { headers: { "content-type": "image/jpeg" } });
    return new Response("?", { status: 404 });
  }) as any;
  return { f, calls };
}

const post = (path: string, body: unknown) => new Request(`https://paintersmax.app${path}`, { method: "POST", headers: { "content-type": "application/json", cookie: COOKIE }, body: JSON.stringify(body) });

test("run, poll, library: credits taken once, item saved, labeled; failed result gives everything back", async () => {
  const { env, db } = realEnv(); await addSessions(db);
  setOn(db);
  grant(db, 7, 20);
  await withSession(2, 7, async () => {
    const { f } = fakeFal();
    const r = await handleStudioRun(post("/api/studio/run", { preset: "image", prompt: "fresh white kitchen", ratio: "4:5" }), env, f);
    const j: any = await r.json();
    assert.equal(r.status, 200, JSON.stringify(j));
    assert.equal(j.credits, 2);
    assert.equal(count(db, 7, "credit:spent"), 2);
    assert.equal(count(db, 7, "studio:day"), 1);
    assert.equal(count(db, 1, "studio:spend"), 50);
    const pr = await handleStudioJob(get(`/api/studio/job?id=${j.job.id}`), env, f);
    const pj: any = await pr.json();
    assert.equal(pj.job.state, "done");
    assert.equal(pj.items.length, 1);
    const lib: any = await (await handleStudioLibrary(get("/api/studio/library"), env)).json();
    assert.equal(lib.items.length, 1);
    assert.equal(lib.items[0].type, "image");

    // A run fal refuses at result time: nothing made, all comes back.
    const bad = fakeFal({ resultStatus: 422 });
    const r2 = await handleStudioRun(post("/api/studio/run", { preset: "image", prompt: "another kitchen" }), env, bad.f);
    const j2: any = await r2.json();
    assert.equal(count(db, 7, "credit:spent"), 4);
    const p2: any = await (await handleStudioJob(get(`/api/studio/job?id=${j2.job.id}`), env, bad.f)).json();
    assert.equal(p2.job.state, "failed");
    assert.equal(count(db, 7, "credit:spent"), 2);
    assert.equal(count(db, 7, "studio:day"), 1);
    assert.equal(count(db, 1, "studio:spend"), 50);
  });
});

test("guardrails: off, submit refused, daily cap, video cap, paid-only videos, platform cap, out of credits", async () => {
  const { env, db } = realEnv(); await addSessions(db);
  await withSession(2, 7, async () => {
    const { f } = fakeFal();
    let r = await handleStudioRun(post("/api/studio/run", { preset: "image_draft", prompt: "white wall" }), env, f);
    assert.equal(r.status, 503); // off by default
    setOn(db, { dailyRuns: 2, dailyVideos: 1 });
    r = await handleStudioRun(post("/api/studio/run", { preset: "image_draft", prompt: "white wall" }), env, f);
    assert.equal(r.status, 402); // no credits yet
    assert.equal(count(db, 7, "studio:day"), 0);
    assert.equal(count(db, 1, "studio:spend"), 0);
    grant(db, 7, 100);
    const refused = fakeFal({ submitOk: false });
    r = await handleStudioRun(post("/api/studio/run", { preset: "image_draft", prompt: "white wall" }), env, refused.f);
    assert.equal(r.status, 502);
    assert.equal(count(db, 7, "credit:spent"), 0);
    assert.equal(count(db, 7, "studio:day"), 0);
    r = await handleStudioRun(post("/api/studio/run", { preset: "video", prompt: "slow push in" }), env, f);
    assert.equal(r.status, 200);
    r = await handleStudioRun(post("/api/studio/run", { preset: "video", prompt: "slow push in" }), env, f);
    assert.equal(r.status, 429); // one video a day
    r = await handleStudioRun(post("/api/studio/run", { preset: "voice", text: "Call us today" }), env, f);
    assert.equal(r.status, 200);
    r = await handleStudioRun(post("/api/studio/run", { preset: "voice", text: "Call us today" }), env, f);
    assert.equal(r.status, 429); // two runs a day
    assert.equal(count(db, 7, "credit:spent"), 6);
  });
  await withSession(3, 8, async () => {
    grant(db, 8, 100);
    const { f } = fakeFal();
    const r = await handleStudioRun(post("/api/studio/run", { preset: "video", prompt: "slow push in" }), env, f);
    assert.equal(r.status, 402); // free plan, videos paid only
  });
  const { env: env2, db: db2 } = realEnv(); await addSessions(db2);
  setOn(db2, { monthlyUsd: 0.1 });
  grant(db2, 7, 100);
  await withSession(2, 7, async () => {
    const { f } = fakeFal();
    const r = await handleStudioRun(post("/api/studio/run", { preset: "video_pro", prompt: "slow push in", image: PNG }), env2, f);
    assert.equal(r.status, 503); // $0.35 is over the $0.10 platform cap
    assert.equal(count(db2, 7, "credit:spent"), 0);
  });
});

test("the PaintersMax team runs without credits; other companies cannot see a job or file", async () => {
  const { env, db } = realEnv(); await addSessions(db);
  setOn(db);
  let jobId = "";
  await withSession(1, 1, async () => {
    const { f } = fakeFal({ status: "IN_PROGRESS" });
    const r = await handleStudioRun(post("/api/studio/run", { preset: "music", prompt: "upbeat guitar" }), env, f);
    const j: any = await r.json();
    assert.equal(r.status, 200, JSON.stringify(j));
    assert.equal(j.credits, 0);
    jobId = j.job.id;
    const st: any = await (await handleStudio(get("/api/studio"), env)).json();
    assert.equal(st.free, true);
    assert.equal(st.jobs.length, 1);
  });
  await withSession(2, 7, async () => {
    const r = await handleStudioJob(get(`/api/studio/job?id=${jobId}`), env, fakeFal().f);
    assert.equal(r.status, 404);
    const st: any = await (await handleStudio(get("/api/studio"), env)).json();
    assert.equal(st.jobs.length, 0);
    assert.equal(st.manage, undefined);
    const save = await handleStudio(post("/api/studio", { settings: { enabled: false } }), env);
    assert.equal(save.status, 403);
  });
});

test("cleanup: closes stuck jobs with a refund, removes old unstarred items", async () => {
  const { env, db, r2 } = realEnv(); await addSessions(db);
  setOn(db, { keepDays: 30 });
  grant(db, 7, 20);
  let jobId = "";
  await withSession(2, 7, async () => {
    const r = await handleStudioRun(post("/api/studio/run", { preset: "image", prompt: "white wall" }), env, fakeFal({ status: "IN_QUEUE" }).f);
    jobId = ((await r.json()) as any).job.id;
  });
  assert.equal(count(db, 7, "credit:spent"), 2);
  const later = Date.now() + 60 * 60 * 1000;
  const realNow = Date.now;
  Date.now = () => later;
  try {
    await studioCleanup(env, later, fakeFal({ status: "IN_QUEUE" }).f);
  } finally {
    Date.now = realNow;
  }
  assert.equal(count(db, 7, "credit:spent"), 0);
  const job = JSON.parse((db.prepare("SELECT value FROM app_settings WHERE key = ?").get(`studio:job:${jobId}`) as any).value);
  assert.equal(job.state, "failed");

  const old = { id: "oldoldold1", co: 7, type: "image", mime: "image/jpeg", r2: "studio/7/2026-01/oldoldold1.jpg", bytes: 10, preset: "image", text: "x", credits: 2, at: "2026-01-01T00:00:00Z", fav: false };
  const kept = { ...old, id: "keepkeep01", r2: "studio/7/2026-01/keepkeep01.jpg", fav: true };
  for (const it of [old, kept]) {
    db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?)").run(`studio:item:7:${it.id}`, JSON.stringify(it));
    r2.set(it.r2, new Uint8Array(10));
  }
  assert.equal(expired(old as any, 30, Date.parse("2026-03-01")), true);
  await studioCleanup(env, Date.parse("2026-03-01"));
  const left = await listItems(env, 7);
  assert.deepEqual(left.map((i) => i.id), ["keepkeep01"]);
  assert.equal(r2.has(old.r2), false);
});

void pollJob;
