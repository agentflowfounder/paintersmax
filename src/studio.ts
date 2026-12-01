import { adminActor } from "./adminroles.ts";
import { getSessionUser } from "./auth.ts";
import { CREDIT_COST } from "./credits.ts";
import { todayLocal } from "./dates.ts";
import { blobsWithPrefix, readBlob, updateBlob, writeBlob } from "./kv.ts";
import { isQueueUrl, mediaIn } from "./sandbox.ts";
import type { Env } from "./types.ts";
import { consume, refund as refundUse, type Feature } from "./usage.ts";

/**
 * Media Studio (2026-12-01): painters make pictures, short videos, voice-overs and music for their marketing, paid with AI credits.
 * The models run on fal.ai (the FAL_KEY secret); ElevenLabs voices come through fal too, so no separate ElevenLabs key is needed.
 *
 * Rules:
 *  - OFF until the owner turns it on (app_settings studio:settings). The AI_KILL_SWITCH stops it too.
 *  - Only a short list of tested presets, each with a fixed model and a fixed credit price (no free model picking for clients).
 *  - Guardrails: credits per use, a daily number of runs per company, a daily number of videos per company, videos only on a paid
 *    plan (owner can change), a platform-wide monthly dollar cap on fal spend, at most MAX_ITEMS saved items per company.
 *  - A failed run gives back the credits, the daily counts and the dollars.
 *  - Everything made is labeled as made with AI. Items are kept KEEP_DAYS days unless starred.
 *  - The PaintersMax master company (Rogelio and staff) uses it without credits, still inside the platform dollar cap.
 */

export const ST_SETTINGS = "studio:settings";
const JOB = (id: string) => `studio:job:${id}`;
const ITEM = (co: number, id: string) => `studio:item:${co}:${id}`;
const SPEND = "studio:spend"; // usage_counters on the master company; count in mills; period YYYY-MM
export const MAX_ITEMS = 200;

/* ---------------------------------------------------------------- presets */

export type PresetId = "image_draft" | "image" | "edit" | "video" | "video_pro" | "voice" | "music";
export type Ratio = "1:1" | "4:5" | "9:16" | "16:9";
export const RATIOS: Ratio[] = ["1:1", "4:5", "9:16", "16:9"];
const SIZE: Record<Ratio, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "4:5": { width: 1024, height: 1280 },
  "9:16": { width: 768, height: 1360 },
  "16:9": { width: 1360, height: 768 },
};

export interface Preset {
  id: PresetId;
  feature: Feature;
  model: string;
  kind: "image" | "video" | "audio";
  usd: number; // the most fal should charge for one run (checked 2026-12-01 with fal's price list)
  needsImage: "no" | "optional" | "yes";
  isVideo: boolean;
}

export const PRESETS: Record<PresetId, Preset> = {
  image_draft: { id: "image_draft", feature: "studio_image_draft", model: "fal-ai/flux/schnell", kind: "image", usd: 0.005, needsImage: "no", isVideo: false },
  image: { id: "image", feature: "studio_image", model: "fal-ai/flux-2-pro", kind: "image", usd: 0.05, needsImage: "no", isVideo: false },
  edit: { id: "edit", feature: "studio_edit", model: "fal-ai/nano-banana-2/edit", kind: "image", usd: 0.08, needsImage: "yes", isVideo: false },
  video: { id: "video", feature: "studio_video", model: "minimax/h3-max-turbo/image-to-video", kind: "video", usd: 0.16, needsImage: "optional", isVideo: true },
  video_pro: { id: "video_pro", feature: "studio_video_pro", model: "fal-ai/kling-video/v2.5-turbo/pro/image-to-video", kind: "video", usd: 0.35, needsImage: "yes", isVideo: true },
  voice: { id: "voice", feature: "studio_voice", model: "elevenlabs/tts/eleven-v4-turbo", kind: "audio", usd: 0.032, needsImage: "no", isVideo: false },
  music: { id: "music", feature: "studio_music", model: "sonilo/v1.1/text-to-music", kind: "audio", usd: 0.075, needsImage: "no", isVideo: false },
};
export const isPreset = (v: unknown): v is PresetId => typeof v === "string" && Object.prototype.hasOwnProperty.call(PRESETS, v);

/** ElevenLabs voices offered (names from fal's schema for Eleven v4 Turbo). */
export const VOICES = ["Sarah", "Roger", "Laura", "Charlie", "George", "Liam", "Charlotte", "Matilda", "Will", "Jessica", "Eric", "Chris", "Brian", "Daniel", "Lily", "Bill"];

/* ---------------------------------------------------------------- settings */

export interface StSettings {
  enabled: boolean;
  dailyRuns: number; // per company, all presets together
  dailyVideos: number; // per company
  videoPaidOnly: boolean;
  monthlyUsd: number; // platform-wide fal spend cap for the studio
  keepDays: number;
}
export const DEFAULT_ST: StSettings = { enabled: false, dailyRuns: 15, dailyVideos: 3, videoPaidOnly: true, monthlyUsd: 50, keepDays: 60 };
const clampInt = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && v !== null && v !== "" ? Math.max(min, Math.min(max, n)) : def;
};
export function cleanSettings(raw: any): StSettings {
  const o = raw && typeof raw === "object" ? raw : {};
  const usd = Number(o.monthlyUsd);
  return {
    enabled: o.enabled === true,
    dailyRuns: clampInt(o.dailyRuns, 1, 200, DEFAULT_ST.dailyRuns),
    dailyVideos: clampInt(o.dailyVideos, 0, 50, DEFAULT_ST.dailyVideos),
    videoPaidOnly: o.videoPaidOnly !== false,
    monthlyUsd: Number.isFinite(usd) && o.monthlyUsd !== null && o.monthlyUsd !== "" ? Math.round(Math.max(0, Math.min(10000, usd)) * 100) / 100 : DEFAULT_ST.monthlyUsd,
    keepDays: clampInt(o.keepDays, 7, 3650, DEFAULT_ST.keepDays),
  };
}
export const loadSettings = (env: Env) => readBlob(env, ST_SETTINGS, cleanSettings);

/* ---------------------------------------------------------------- input */

const BLOCK = /\b(celebrity|famous (person|actor|singer)|lookalike|look[- ]alike|deepfake|in the likeness of|nude|naked|nsfw)\b/i;
export const SAFETY_TAIL = "No logos, no watermarks, no recognizable real people.";
const clean = (raw: unknown, max: number) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

const DATA_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_IMAGE_CHARS = 4_500_000; // about 3.3 MB of picture; the page shrinks photos before sending
export const isDataImage = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_IMAGE_CHARS && DATA_IMG.test(v);

export type Built = { ok: true; input: Record<string, unknown>; text: string } | { ok: false; error: string };

/** Turns what the painter typed into the model input for one preset. Only known fields with allowed values go through. */
export function buildInput(id: PresetId, b: any): Built {
  const p = PRESETS[id];
  const ratio: Ratio = RATIOS.includes(b?.ratio) ? b.ratio : "1:1";
  const image = b?.image;
  if (p.needsImage === "yes" && !isDataImage(image)) return { ok: false, error: "Add a photo first (JPG, PNG or WebP, up to about 3 MB)." };
  if (image != null && image !== "" && !isDataImage(image)) return { ok: false, error: "That photo could not be read. Try a JPG or PNG." };
  const hasImage = isDataImage(image);

  if (id === "voice") {
    const text = clean(b?.text ?? b?.prompt, 800); // $0.04 per 1,000 characters, so at most about $0.032
    if (text.length < 4) return { ok: false, error: "Write what the voice should say." };
    const voice = VOICES.includes(b?.voice) ? b.voice : "Sarah";
    return { ok: true, text, input: { text, voice, language_code: b?.lang === "es" ? "es" : "en", output_format: "mp3_44100_128" } };
  }
  const prompt = clean(b?.prompt, 1200);
  if (prompt.length < 4) return { ok: false, error: "Describe what you want (at least a few words)." };
  if (BLOCK.test(prompt)) return { ok: false, error: "Keep real people, look-alikes and adult content out of the description." };
  if (id === "music") return { ok: true, text: prompt, input: { prompt: `${prompt}. Instrumental, no vocals.`, duration: 30, num_samples: 1 } };
  const full = `${prompt} ${SAFETY_TAIL}`;
  if (id === "image_draft") return { ok: true, text: prompt, input: { prompt: full, image_size: SIZE[ratio], num_images: 1, output_format: "jpeg", enable_safety_checker: true } };
  if (id === "image") return { ok: true, text: prompt, input: { prompt: full, image_size: SIZE[ratio], output_format: "jpeg", enable_safety_checker: true, safety_tolerance: "2" } };
  if (id === "edit") return { ok: true, text: prompt, input: { prompt: full, image_urls: [image], num_images: 1, output_format: "jpeg" } };
  if (id === "video") {
    const input: Record<string, unknown> = { prompt: full, duration: 6, resolution: "768P", prompt_expansion_mode: "balanced", enable_safety_checker: true };
    if (hasImage) input.image_url = image;
    return { ok: true, text: prompt, input };
  }
  // video_pro
  return { ok: true, text: prompt, input: { prompt: full, image_url: image, duration: "5", negative_prompt: "blur, distort, low quality, text, watermark", enable_safety_checker: true } };
}

/* ---------------------------------------------------------------- counters */

async function masterId(env: Env): Promise<number> {
  const r = await env.DB.prepare("SELECT id FROM companies WHERE slug = 'paintersmax-master'").first<{ id: number }>();
  if (!r) throw new Error("PaintersMax master company is missing");
  return r.id;
}
const mills = (usd: number) => Math.max(1, Math.round(usd * 1000));
const monthOf = (day: string) => day.slice(0, 7);

/** Adds `add` to a counter only if it stays at or under `cap`. */
async function bumpCapped(env: Env, co: number, feature: string, period: string, add: number, cap: number): Promise<boolean> {
  if (add > cap) return false;
  const row = await env.DB.prepare(
    `INSERT INTO usage_counters (company_id, feature, period, count) VALUES (?, ?, ?, ?)
     ON CONFLICT(company_id, feature, period) DO UPDATE SET count = count + excluded.count WHERE count + excluded.count <= ? RETURNING count`,
  )
    .bind(co, feature, period, add, cap)
    .first<{ count: number }>();
  return !!row;
}
async function unbump(env: Env, co: number, feature: string, period: string, sub: number) {
  await env.DB.prepare("UPDATE usage_counters SET count = MAX(count - ?, 0) WHERE company_id = ? AND feature = ? AND period = ?").bind(sub, co, feature, period).run();
}
async function counter(env: Env, co: number, feature: string, period: string): Promise<number> {
  const r = await env.DB.prepare("SELECT count FROM usage_counters WHERE company_id = ? AND feature = ? AND period = ?").bind(co, feature, period).first<{ count: number }>();
  return r?.count ?? 0;
}

export async function monthSpentUsd(env: Env, day = todayLocal()): Promise<number> {
  return (await counter(env, await masterId(env), SPEND, monthOf(day))) / 1000;
}

/* ---------------------------------------------------------------- jobs and items */

export interface Job {
  id: string;
  co: number;
  preset: PresetId;
  model: string;
  text: string;
  ratio: string;
  statusUrl: string;
  responseUrl: string;
  mills: number;
  day: string;
  paidCredits: number; // 0 when the master company made it
  by: string;
  at: string;
  state: "queued" | "running" | "saving" | "done" | "failed";
  error?: string;
  items: string[];
  tries: number;
  savingSince?: string;
}

export interface Item {
  id: string;
  co: number;
  type: "image" | "video" | "audio";
  mime: string;
  r2: string;
  bytes: number;
  preset: PresetId;
  text: string;
  credits: number;
  at: string;
  fav: boolean;
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/aac": "aac", "audio/mp4": "m4a", "audio/ogg": "ogg" };
const kindOf = (mime: string): Item["type"] | null => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : null);

export function cleanItem(raw: any): Item | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || typeof raw.r2 !== "string" || !Number.isInteger(raw.co)) return null;
  return {
    id: raw.id,
    co: raw.co,
    type: raw.type === "video" || raw.type === "audio" ? raw.type : "image",
    mime: String(raw.mime ?? ""),
    r2: raw.r2,
    bytes: Number(raw.bytes) || 0,
    preset: isPreset(raw.preset) ? raw.preset : "image",
    text: String(raw.text ?? "").slice(0, 1200),
    credits: Number(raw.credits) || 0,
    at: String(raw.at ?? ""),
    fav: raw.fav === true,
  };
}
const cleanJob = (raw: any): Job | null => (raw && typeof raw === "object" && typeof raw.id === "string" && Number.isInteger(raw.co) ? (raw as Job) : null);
const ID_RE = /^[a-z0-9]{6,40}$/;
const readJob = (env: Env, id: string) => (ID_RE.test(id) ? readBlob(env, JOB(id), cleanJob) : Promise.resolve(null));
const readItem = (env: Env, co: number, id: string) => (ID_RE.test(id) ? readBlob(env, ITEM(co, id), cleanItem) : Promise.resolve(null));

export async function listItems(env: Env, co: number): Promise<Item[]> {
  const rows = await blobsWithPrefix(env, `studio:item:${co}:`, MAX_ITEMS + 50);
  return rows.map((r) => cleanItem(r.value)).filter((x): x is Item => !!x && x.co === co).sort((a, b) => b.at.localeCompare(a.at));
}

const newId = () => `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

async function saveMedia(env: Env, job: Job, m: { url: string; mime: string }, f: typeof fetch): Promise<string> {
  const r = await f(m.url);
  if (!r.ok) throw new Error(`media fetch ${r.status}`);
  const type = (r.headers.get("content-type") ?? "").split(";")[0];
  const mime = EXT[type] ? type : m.mime;
  const kind = kindOf(mime);
  if (!kind || !EXT[mime]) throw new Error("not media");
  const buf = await r.arrayBuffer();
  if (buf.byteLength > 80 * 1024 * 1024) throw new Error("too large");
  const id = newId();
  const r2 = `studio/${job.co}/${monthOf(job.day)}/${id}.${EXT[mime]}`;
  await env.FILES!.put(r2, buf, { httpMetadata: { contentType: mime } });
  const item: Item = { id, co: job.co, type: kind, mime, r2, bytes: buf.byteLength, preset: job.preset, text: job.text, credits: job.paidCredits, at: new Date().toISOString(), fav: false };
  await writeBlob(env, ITEM(job.co, id), item);
  return id;
}

/** Gives everything back for a run that made nothing: credits, the day's counts and the platform dollars. */
async function giveBack(env: Env, job: Job) {
  const p = PRESETS[job.preset];
  if (job.paidCredits > 0) await refundUse(env, { id: job.co }, p.feature);
  await unbump(env, job.co, "studio:day", job.day, 1);
  if (p.isVideo) await unbump(env, job.co, "studio:video", job.day, 1);
  await unbump(env, await masterId(env), SPEND, monthOf(job.day), job.mills);
}

async function finish(env: Env, job: Job, patch: Partial<Job>, back: boolean): Promise<Job> {
  const next: Job = { ...job, ...patch, savingSince: undefined };
  await writeBlob(env, JOB(job.id), next);
  if (back) await giveBack(env, job);
  return next;
}

/** Checks a job with fal and saves the results once it is done. Two tabs polling at once never save twice. */
export async function pollJob(env: Env, job: Job, f: typeof fetch = fetch): Promise<Job> {
  if (job.state === "done" || job.state === "failed") return job;
  const stale = (j: Job) => j.state === "saving" && !!j.savingSince && Date.now() - Date.parse(j.savingSince) > 3 * 60 * 1000;
  if (job.state === "saving" && !stale(job)) return job;
  const tooOld = Date.now() - Date.parse(job.at) > 45 * 60 * 1000;
  const auth = { authorization: `Key ${env.FAL_KEY}` };
  const sr = await f(job.statusUrl, { headers: auth }).catch(() => null);
  if (!sr) return job;
  const st: any = await sr.json().catch(() => ({}));
  // A job fal still has not finished after 45 minutes is closed and refunded.
  if (tooOld && st.status !== "COMPLETED") return finish(env, job, { state: "failed", error: "It took too long. Your credits were given back." }, true);
  if (sr.status === 404) return finish(env, job, { state: "failed", error: "The AI lost this job. Your credits were given back." }, true);
  if (!sr.ok && sr.status !== 202) return job;
  if (st.status === "IN_QUEUE" || st.status === "IN_PROGRESS") {
    const state = st.status === "IN_QUEUE" ? "queued" : "running";
    if (state !== job.state) {
      const next = { ...job, state } as Job;
      await writeBlob(env, JOB(job.id), next);
      return next;
    }
    return job;
  }
  if (st.status !== "COMPLETED") return job;
  const claimed = await updateBlob(env, JOB(job.id), cleanJob, (cur) => {
    if (!cur) return { error: "gone" };
    if (cur.state === "done" || cur.state === "failed" || (cur.state === "saving" && !stale(cur))) return { error: "taken" };
    return { value: { ...cur, state: "saving" as const, savingSince: new Date().toISOString() } };
  });
  if (!claimed.ok) return (await readJob(env, job.id)) ?? job;
  job = claimed.value!;
  const rr = await f(job.responseUrl, { headers: auth }).catch(() => null);
  const res: any = rr ? await rr.json().catch(() => null) : null;
  if (!rr || !rr.ok) {
    // A 4xx means fal refused the input (often its safety check): nothing was made, so everything comes back.
    if (rr && rr.status >= 400 && rr.status < 500) return finish(env, job, { state: "failed", error: "The AI could not make this one (it may have been blocked by the safety check). Your credits were given back." }, true);
    return finish(env, job, { state: "running", tries: job.tries + 1 }, false);
  }
  const media = mediaIn(res).slice(0, 1);
  if (!media.length) return finish(env, job, { state: "failed", error: "The AI finished but sent nothing back. Your credits were given back." }, true);
  try {
    const id = await saveMedia(env, job, media[0], f);
    return finish(env, job, { state: "done", items: [id] }, false);
  } catch (err) {
    console.error("studio save failed", String(err));
    if (job.tries >= 3) return finish(env, job, { state: "failed", error: "Made, but it could not be saved. Your credits were given back." }, true);
    return finish(env, job, { state: "running", tries: job.tries + 1 }, false);
  }
}

/* ---------------------------------------------------------------- HTTP */

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const notFound = () => json({ error: "Not found." }, 404);

interface Who {
  co: { id: number; plan: string; createdAt: string; slug: string };
  email: string;
  master: boolean;
  owner: boolean; // the master admin (may change settings)
}
async function who(env: Env, request: Request): Promise<Who | null> {
  const user = await getSessionUser(env, request);
  if (!user) return null;
  const co = await env.DB.prepare("SELECT id, plan, created_at AS createdAt, slug FROM companies WHERE id = ?").bind(user.companyId).first<Who["co"]>();
  if (!co) return null;
  const master = co.slug === "paintersmax-master";
  const a = master ? await adminActor(env, request) : null;
  return { co, email: user.email, master, owner: a?.role === "owner" };
}

const presetView = (p: Preset) => ({ id: p.id, kind: p.kind, credits: CREDIT_COST[p.feature], needsImage: p.needsImage, isVideo: p.isVideo });
const itemView = (i: Item) => ({ id: i.id, type: i.type, preset: i.preset, text: i.text, credits: i.credits, at: i.at, fav: i.fav, src: `/api/studio/file?id=${i.id}` });
const jobView = (j: Job) => ({ id: j.id, preset: j.preset, text: j.text, state: j.state, error: j.error, items: j.items, at: j.at });

/** GET: is it on, presets with credit prices, today's counts, open jobs. POST {settings}: the owner saves the switch and limits. */
export async function handleStudio(request: Request, env: Env): Promise<Response> {
  const w = await who(env, request);
  if (!w) return json({ error: "Not signed in." }, 401);
  if (request.method === "POST") {
    if (!w.owner) return json({ error: "Only the PaintersMax owner can change Media Studio settings." }, 403);
    const b: any = await request.json().catch(() => null);
    const s = cleanSettings(b?.settings);
    await writeBlob(env, ST_SETTINGS, s);
    return json({ ok: true, settings: s });
  }
  const s = await loadSettings(env);
  const day = todayLocal();
  const [runs, videos, items, jobs] = await Promise.all([
    counter(env, w.co.id, "studio:day", day),
    counter(env, w.co.id, "studio:video", day),
    listItems(env, w.co.id),
    blobsWithPrefix(env, "studio:job:", 500),
  ]);
  const open = jobs.map((r) => cleanJob(r.value)).filter((j): j is Job => !!j && j.co === w.co.id && (j.state === "queued" || j.state === "running" || j.state === "saving"));
  const ready = s.enabled && !!env.FAL_KEY && !!env.FILES && env.AI_KILL_SWITCH !== "1";
  return json({
    on: ready,
    why: !s.enabled ? "off" : !env.FAL_KEY ? "no_key" : !env.FILES ? "no_storage" : env.AI_KILL_SWITCH === "1" ? "paused" : "",
    presets: Object.values(PRESETS).map(presetView),
    voices: VOICES,
    ratios: RATIOS,
    today: { runs, videos, maxRuns: s.dailyRuns, maxVideos: s.dailyVideos },
    videoLocked: s.videoPaidOnly && !w.master && w.co.plan === "free",
    free: w.master,
    items: items.length,
    maxItems: MAX_ITEMS,
    keepDays: s.keepDays,
    jobs: open.map(jobView),
    manage: w.owner ? { settings: s, monthSpentUsd: await monthSpentUsd(env, day), falKey: !!env.FAL_KEY, storage: !!env.FILES } : undefined,
  });
}

/** POST {preset, prompt|text, ratio?, image?, voice?, lang?}: checks every guardrail, takes the credits and sends the run to fal. */
export async function handleStudioRun(request: Request, env: Env, f: typeof fetch = fetch): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const w = await who(env, request);
  if (!w) return json({ error: "Not signed in." }, 401);
  const b: any = await request.json().catch(() => null);
  if (!isPreset(b?.preset)) return json({ error: "Pick what to make." }, 400);
  const p = PRESETS[b.preset as PresetId];
  const s = await loadSettings(env);
  if (!s.enabled) return json({ error: "Media Studio is not turned on yet." }, 503);
  if (env.AI_KILL_SWITCH === "1") return json({ error: "AI help is paused right now." }, 503);
  if (!env.FAL_KEY || !env.FILES) return json({ error: "Media Studio is not set up yet. Please try again later." }, 503);
  if (p.isVideo && s.videoPaidOnly && !w.master && w.co.plan === "free") return json({ error: "Videos come with a paid plan.", reason: "paid_only" }, 402);
  const built = buildInput(p.id, b);
  if (!built.ok) return json({ error: built.error }, 400);
  if ((await listItems(env, w.co.id)).length >= MAX_ITEMS) return json({ error: `Your studio library is full (${MAX_ITEMS} items). Delete a few you no longer need, then try again.`, reason: "library_full" }, 409);

  const day = todayLocal();
  const month = monthOf(day);
  const master = await masterId(env);
  const m = mills(p.usd);
  // 1. The day's counts for this company.
  if (!(await bumpCapped(env, w.co.id, "studio:day", day, 1, s.dailyRuns))) return json({ error: `You have made ${s.dailyRuns} things today. Try again tomorrow.`, reason: "daily_cap" }, 429);
  if (p.isVideo && !(await bumpCapped(env, w.co.id, "studio:video", day, 1, s.dailyVideos))) {
    await unbump(env, w.co.id, "studio:day", day, 1);
    return json({ error: `You have made ${s.dailyVideos} videos today. Try again tomorrow.`, reason: "video_cap" }, 429);
  }
  const undoDay = async () => {
    await unbump(env, w.co.id, "studio:day", day, 1);
    if (p.isVideo) await unbump(env, w.co.id, "studio:video", day, 1);
  };
  // 2. The platform-wide dollar cap.
  if (!(await bumpCapped(env, master, SPEND, month, m, Math.round(s.monthlyUsd * 1000)))) {
    await undoDay();
    return json({ error: "Media Studio is busy this month. Please try again later.", reason: "platform_cap" }, 503);
  }
  const undoMoney = () => unbump(env, master, SPEND, month, m);
  // 3. Credits (not for the PaintersMax team).
  let paid = 0;
  if (!w.master) {
    const u = await consume(env, { id: w.co.id, plan: w.co.plan, createdAt: w.co.createdAt }, p.feature);
    if (!u.allowed) {
      await undoDay();
      await undoMoney();
      return json({ error: u.reason === "kill_switch" ? "AI help is paused right now." : "You are out of AI credits. Add credits on the AI use and credits page.", reason: u.reason }, 402);
    }
    paid = u.credit ?? 0;
  }
  const undoAll = async () => {
    await undoDay();
    await undoMoney();
    if (paid) await refundUse(env, { id: w.co.id }, p.feature);
  };
  // 4. Send it to fal's queue.
  let sub: any = null;
  try {
    const r = await f(`https://queue.fal.run/${p.model}`, { method: "POST", headers: { authorization: `Key ${env.FAL_KEY}`, "content-type": "application/json" }, body: JSON.stringify(built.input) });
    sub = await r.json().catch(() => null);
    if (!r.ok) {
      await undoAll();
      console.error("studio submit refused", p.model, r.status, JSON.stringify(sub).slice(0, 300));
      return json({ error: "The AI could not start this one. Your credits were not used. Try again in a minute." }, 502);
    }
  } catch {
    await undoAll();
    return json({ error: "Could not reach the AI. Your credits were not used." }, 502);
  }
  if (!isQueueUrl(sub?.status_url) || !isQueueUrl(sub?.response_url)) {
    await undoAll();
    return json({ error: "The AI sent an unexpected answer. Your credits were not used." }, 502);
  }
  const job: Job = { id: newId(), co: w.co.id, preset: p.id, model: p.model, text: built.text, ratio: RATIOS.includes(b?.ratio) ? b.ratio : "", statusUrl: sub.status_url, responseUrl: sub.response_url, mills: m, day, paidCredits: paid, by: w.email, at: new Date().toISOString(), state: "queued", items: [], tries: 0 };
  await writeBlob(env, JOB(job.id), job);
  return json({ ok: true, job: jobView(job), credits: paid });
}

/** GET ?id= : checks one of this company's jobs. */
export async function handleStudioJob(request: Request, env: Env, f: typeof fetch = fetch): Promise<Response> {
  const w = await who(env, request);
  if (!w) return json({ error: "Not signed in." }, 401);
  const job = await readJob(env, new URL(request.url).searchParams.get("id") ?? "");
  if (!job || job.co !== w.co.id) return notFound();
  const next = await pollJob(env, job, f);
  const items = next.state === "done" ? (await Promise.all(next.items.map((id) => readItem(env, w.co.id, id)))).filter((x): x is Item => !!x).map(itemView) : [];
  return json({ job: jobView(next), items });
}

/** GET: this company's library. POST {id, fav?|remove?}: star or delete one. */
export async function handleStudioLibrary(request: Request, env: Env): Promise<Response> {
  const w = await who(env, request);
  if (!w) return json({ error: "Not signed in." }, 401);
  if (request.method === "POST") {
    const b: any = await request.json().catch(() => null);
    const item = await readItem(env, w.co.id, String(b?.id ?? ""));
    if (!item || item.co !== w.co.id) return notFound();
    if (b?.remove === true) {
      await env.FILES?.delete(item.r2);
      await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(ITEM(w.co.id, item.id)).run();
      return json({ ok: true });
    }
    const next = { ...item, fav: b?.fav === true };
    await writeBlob(env, ITEM(w.co.id, item.id), next);
    return json({ ok: true, item: itemView(next) });
  }
  return json({ items: (await listItems(env, w.co.id)).map(itemView) });
}

/** GET ?id=&dl=1 : one of this company's files, with byte ranges so videos can be scrubbed. */
export async function handleStudioFile(request: Request, env: Env): Promise<Response> {
  const w = await who(env, request);
  if (!w) return new Response("Not signed in.", { status: 401 });
  const u = new URL(request.url);
  const item = await readItem(env, w.co.id, u.searchParams.get("id") ?? "");
  if (!item || item.co !== w.co.id || !env.FILES) return new Response("Not found.", { status: 404 });
  const headers = new Headers({ "content-type": item.mime, "cache-control": "private, max-age=300", "accept-ranges": "bytes", "x-robots-tag": "noindex", "x-ai-generated": "true" });
  if (u.searchParams.get("dl") === "1") headers.set("content-disposition", `attachment; filename="made-with-ai-${item.id}.${item.r2.split(".").pop()}"`);
  const m = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  if (m) {
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : undefined;
    if (end != null && end < start) return new Response("Bad range.", { status: 416 });
    const obj = await env.FILES.get(item.r2, { range: end != null ? { offset: start, length: end - start + 1 } : { offset: start } });
    if (!obj) return new Response("Not found.", { status: 404 });
    const last = end != null ? Math.min(end, obj.size - 1) : obj.size - 1;
    headers.set("content-range", `bytes ${start}-${last}/${obj.size}`);
    headers.set("content-length", String(last - start + 1));
    return new Response((obj as any).body, { status: 206, headers });
  }
  const obj = await env.FILES.get(item.r2);
  if (!obj) return new Response("Not found.", { status: 404 });
  headers.set("content-length", String(obj.size));
  return new Response((obj as any).body, { headers });
}

/* ---------------------------------------------------------------- daily clean-up */

export function expired(item: Item, keepDays: number, now = Date.now()): boolean {
  if (item.fav) return false;
  const t = Date.parse(item.at);
  return Number.isFinite(t) && now - t > keepDays * 86400 * 1000;
}

/** Finishes jobs nobody watched (so a closed tab still gets its refund), removes unstarred items past the keep window and job notes older than a week. */
export async function studioCleanup(env: Env, now = Date.now(), f: typeof fetch = fetch): Promise<number> {
  const s = await loadSettings(env);
  let n = 0;
  if (env.FAL_KEY) {
    for (const r of await blobsWithPrefix(env, "studio:job:", 5000)) {
      const j = cleanJob(r.value);
      if (j && (j.state === "queued" || j.state === "running" || j.state === "saving") && now - Date.parse(j.at) > 10 * 60 * 1000) await pollJob(env, j, f).catch(() => null);
    }
  }
  for (const r of await blobsWithPrefix(env, "studio:item:", 5000)) {
    if (n >= 300) break;
    const it = cleanItem(r.value);
    if (it && expired(it, s.keepDays, now)) {
      await env.FILES?.delete(it.r2);
      await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(r.key).run();
      n++;
    }
  }
  for (const r of await blobsWithPrefix(env, "studio:job:", 5000)) {
    const j = cleanJob(r.value);
    if (j && now - Date.parse(j.at) > 7 * 86400 * 1000) await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(r.key).run();
  }
  return n;
}
