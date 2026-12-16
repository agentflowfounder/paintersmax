import { getSessionUser } from "./auth.ts";
import { adminActor, can, logAudit } from "./adminroles.ts";
import { sendLeadEmail } from "./email.ts";
import { blobsWithPrefix, newId, readBlob, str, updateBlob, writeBlob } from "./kv.ts";
import { loadDoor } from "./sitebuilder.ts";
import { consume, refund } from "./usage.ts";
import { visionAsk } from "./vision.ts";
import { isLifeHelp, LIFE_ANSWER } from "./helplib.ts";
import type { Env } from "./types.ts";

/**
 * Call us: Contractor and Commercial companies ask for a phone call from Rogelio (plan 12/14/2026; premium tiers only since 12/16, D79).
 * Month 1: the AI help chat answers first; a "Call me" request emails the owner and shows in /callus-admin; he calls back.
 * Life help (988, SAMHSA, 911) is shown on every account, Free included. We point to help and never counsel.
 * A Life help tap is counted per month and line only, with no company, name or words attached (countLifeTap).
 * Data lives in app_settings (no migration): callus:settings, and one row per request callreq:<companyId>:<id>.
 */

export const TOPICS = ["painting", "estimates", "app"] as const;
export type CallTopic = (typeof TOPICS)[number];
export const TOPIC_LABELS: Record<CallTopic, string> = { painting: "Painting and jobs", estimates: "Estimates and prices", app: "The app and troubleshooting" };
export const BEST_TIMES = ["morning", "midday", "afternoon", "any"] as const;
export type BestTime = (typeof BEST_TIMES)[number];
export const BEST_TIME_LABELS: Record<BestTime, string> = { morning: "Morning", midday: "Around noon", afternoon: "Afternoon", any: "Any time" };

/** The free lines on the Life help card. Checked on samhsa.gov 12/14/2026. */
export const LIFE_LINES = [
  { id: "988", name: "988 Suicide & Crisis Lifeline", how: "Call or text 988", tel: "988", sms: "988", url: "https://988lifeline.org" },
  { id: "samhsa", name: "SAMHSA National Helpline", how: "Call 1-800-662-4357", tel: "18006624357", sms: "", url: "https://www.samhsa.gov/find-help/helplines/national-helpline" },
  { id: "911", name: "Emergency", how: "Call 911", tel: "911", sms: "", url: "" },
] as const;
export type LifeLine = (typeof LIFE_LINES)[number]["id"];

export interface CallSettings {
  on: boolean;
  days: string;
  hours: string;
  promise: string;
  maxOpen: number;
  /** Where request emails go. Empty = NOTIFY_EMAIL. */
  notifyEmail: string;
  /** A public number for the "Call now" button (10 digits). Empty in month 1: nobody sees a number (D62). */
  callNumber: string;
  /** Beta mode (Rogelio 12/16/2026): only the master company and the tester companies below can use Call us. On by default. */
  beta: boolean;
  /** Company slugs (web addresses) that test Call us during the beta. */
  testers: string[];
}
export const DEFAULT_SETTINGS: CallSettings = { on: true, days: "Monday to Saturday", hours: "7 AM to 5 PM Central", promise: "within 1 business day", maxOpen: 3, notifyEmail: "", callNumber: "", beta: true, testers: [] };
/** The master admin's own company always sees Call us, so Rogelio can test it. */
export const MASTER_SLUG = "paintersmax-master";
export function cleanTesters(v: unknown): string[] {
  const raw = Array.isArray(v) ? v.map(String) : String(v ?? "").split(/[\s,]+/);
  const out: string[] = [];
  for (const x of raw) {
    const slug = x.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\.paintersmax\.app.*$/, "");
    if (/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug) && !out.includes(slug)) out.push(slug);
    if (out.length >= 25) break;
  }
  return out;
}
/** Can this company use Call us? Premium plans only, and during the beta only the testers (plus the master company). */
export function callUsAccess(door: string, slug: string, s: CallSettings): { eligible: boolean; reason: "" | "beta" | "not_in_plan" } {
  if (slug === MASTER_SLUG) return { eligible: true, reason: "" };
  if (s.beta && !s.testers.includes(slug)) return { eligible: false, reason: "beta" };
  return hasCallUs(door) ? { eligible: true, reason: "" } : { eligible: false, reason: "not_in_plan" };
}
export const SETTINGS_KEY = "callus:settings";

export function readSettings(raw: unknown): CallSettings {
  const r = (raw ?? {}) as any;
  const n = Number(r.maxOpen);
  const email = str(r.notifyEmail, 200).toLowerCase();
  return {
    on: typeof r.on === "boolean" ? r.on : DEFAULT_SETTINGS.on,
    days: str(r.days, 60) || DEFAULT_SETTINGS.days,
    hours: str(r.hours, 60) || DEFAULT_SETTINGS.hours,
    promise: str(r.promise, 60) || DEFAULT_SETTINGS.promise,
    maxOpen: Number.isInteger(n) && n >= 1 && n <= 10 ? n : DEFAULT_SETTINGS.maxOpen,
    notifyEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "",
    callNumber: cleanPhone(r.callNumber),
    beta: typeof r.beta === "boolean" ? r.beta : DEFAULT_SETTINGS.beta,
    testers: cleanTesters(r.testers),
  };
}

export type CallStatus = "open" | "done" | "cancelled";
export interface CallRequest {
  id: string;
  companyId: number;
  topic: CallTopic;
  question: string;
  phone: string;
  bestTime: BestTime;
  lang: "en" | "es";
  status: CallStatus;
  by: string;
  createdAt: string;
  doneAt: string;
  doneBy: string;
  note: string;
  files: CallFile[];
  /** True once the files were deleted after KEEP_DAYS. */
  filesGone: boolean;
}
export const reqKey = (c: number, id: string) => `callreq:${c}:${id}`;

/** What a painter can add to a call request (Rogelio 12/15/2026): photos, one short video, one voice note. Kept KEEP_DAYS, then deleted. */
const MB = 1024 * 1024;
export const ATTACH = {
  photo: { max: 4, bytes: 8 * MB, mimes: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string, string> },
  video: { max: 1, bytes: 80 * MB, seconds: 60, mimes: { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" } as Record<string, string> },
  voice: { max: 1, bytes: 6 * MB, seconds: 120, mimes: { "audio/webm": "webm", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/x-m4a": "m4a", "audio/aac": "aac" } as Record<string, string> },
} as const;
export type AttachKind = keyof typeof ATTACH;
export const KEEP_DAYS = 90;
export interface CallFile {
  n: number;
  kind: AttachKind;
  mime: string;
  size: number;
}
export const fileKey = (c: number, id: string, n: number, ext: string) => `callus/${c}/${id}/${n}.${ext}`;
/** The browser's type for a file, without extras like ";codecs=opus". */
export const baseMime = (t: string) => String(t || "").split(";")[0].trim().toLowerCase();
export const extOf = (kind: AttachKind, mime: string) => ATTACH[kind].mimes[baseMime(mime)] ?? null;

/** Checks the files sent with a request before anything is saved. Returns the list to save, or what is wrong in plain words. */
export function checkFiles(files: { kind: AttachKind; type: string; size: number }[]): { ok: true } | { error: string } {
  for (const k of Object.keys(ATTACH) as AttachKind[]) {
    const mine = files.filter((f) => f.kind === k);
    const rule = ATTACH[k];
    if (mine.length > rule.max) return { error: k === "photo" ? `Add up to ${rule.max} photos.` : k === "video" ? "Add one video." : "Add one voice note." };
    for (const f of mine) {
      if (!extOf(k, f.type)) return { error: k === "photo" ? "Photos must be JPG, PNG or WebP." : k === "video" ? "The video must be MP4, MOV or WebM." : "That voice note can't be played. Record it again." };
      if (f.size <= 0) return { error: "One of the files is empty." };
      if (f.size > rule.bytes) return { error: k === "photo" ? "A photo is too big (8 MB at most)." : k === "video" ? "The video is too big. Keep it under 60 seconds." : "The voice note is too long. Keep it under 2 minutes." };
    }
  }
  return { ok: true };
}
const ID_RE = /^[a-z0-9]{6,30}$/;

/** A US phone number written the way people type it. Returns digits only (10), or "" when it is not a phone number. */
export function cleanPhone(v: unknown): string {
  const d = str(v, 40).replace(/\D/g, "");
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(ten) ? ten : "";
}
export const showPhone = (d: string) => (d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d);

export function readRequest(raw: unknown): CallRequest | null {
  const r = raw as any;
  if (!r || !ID_RE.test(String(r.id ?? "")) || !Number.isInteger(r.companyId)) return null;
  const question = str(r.question, 1000);
  const phone = cleanPhone(r.phone);
  if (!question || !phone) return null;
  return {
    id: r.id,
    companyId: r.companyId,
    topic: (TOPICS as readonly string[]).includes(r.topic) ? r.topic : "app",
    question,
    phone,
    bestTime: (BEST_TIMES as readonly string[]).includes(r.bestTime) ? r.bestTime : "any",
    lang: r.lang === "es" ? "es" : "en",
    status: r.status === "done" || r.status === "cancelled" ? r.status : "open",
    by: str(r.by, 200),
    createdAt: str(r.createdAt, 30),
    doneAt: str(r.doneAt, 30),
    doneBy: str(r.doneBy, 200),
    note: str(r.note, 1000),
    files: Array.isArray(r.files)
      ? r.files
          .filter((f: any) => Number.isInteger(f?.n) && f.n >= 0 && f.n < 10 && (f.kind === "photo" || f.kind === "video" || f.kind === "voice") && extOf(f.kind, f.mime))
          .map((f: any) => ({ n: f.n, kind: f.kind, mime: baseMime(f.mime), size: Number(f.size) || 0 }))
          .slice(0, 6)
      : [],
    filesGone: r.filesGone === true,
  };
}

/** Checks what a painter typed into the "Call me" form. */
export function cleanNewRequest(b: any): { topic: CallTopic; question: string; phone: string; bestTime: BestTime; lang: "en" | "es" } | { error: string } {
  const topic = (TOPICS as readonly string[]).includes(b?.topic) ? (b.topic as CallTopic) : null;
  if (!topic) return { error: "Pick what the call is about." };
  const question = str(b?.question, 1000);
  if (question.length < 5) return { error: "Write a few words about what you need, so Rogelio can get ready for the call." };
  const phone = cleanPhone(b?.phone);
  if (!phone) return { error: "Enter a 10-digit phone number we can call." };
  const bestTime = (BEST_TIMES as readonly string[]).includes(b?.bestTime) ? (b.bestTime as BestTime) : "any";
  return { topic, question, phone, bestTime, lang: b?.lang === "es" ? "es" : "en" };
}

/** Call us is a premium service: Contractor ("grow") and Commercial ("signature"). Free and Local Pro ("launch") see a locked card. */
export const hasCallUs = (door: string) => door === "grow" || door === "signature";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function companyRequests(env: Env, c: number): Promise<CallRequest[]> {
  const rows = await blobsWithPrefix(env, `callreq:${c}:`, 200);
  return rows.map((r) => readRequest(r.value)).filter((x): x is CallRequest => !!x).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

const forClient = (r: CallRequest) => ({ id: r.id, topic: r.topic, question: r.question, phone: showPhone(r.phone), bestTime: r.bestTime, status: r.status, createdAt: r.createdAt, doneAt: r.doneAt, attached: { photo: r.files.filter((f) => f.kind === "photo").length, video: r.files.filter((f) => f.kind === "video").length, voice: r.files.filter((f) => f.kind === "voice").length } });

const LOOK_PROMPT = [
  "You help a painting company owner with a question about painting, estimating or the PaintersMax app. They sent up to 4 photos of the same job.",
  "Look at every photo. Say briefly what you see across them (mention a photo by its number when it matters), then what to do. Answer in plain words, in short steps. Say what you see first, then what to do.",
  "Never set or quote a price. Never give legal, tax or medical advice. If you are not sure, say so and suggest asking Rogelio on a call.",
  "Write plain text only: no asterisks, no markdown, no headings. Use short numbered steps like \"1. \".",
  "Keep it under 220 words.",
].join("\n");

/** Reads a multipart "Call me" or "look" form into plain fields and files. */
async function readForm(request: Request): Promise<{ fields: Record<string, string>; files: { kind: AttachKind; file: File }[] } | null> {
  let fd: FormData;
  try {
    fd = await request.formData();
  } catch {
    return null;
  }
  const fields: Record<string, string> = {};
  const files: { kind: AttachKind; file: File }[] = [];
  for (const [k, v] of fd.entries()) {
    if (typeof v === "string") fields[k] = v.slice(0, 2000);
    else if (k === "photo" || k === "video" || k === "voice") files.push({ kind: k, file: v as File });
  }
  return { fields, files };
}

/** A tap on a Life help line is counted for the whole platform. Only the line and the month are kept: no company, no person, no words. */
async function countLifeTap(env: Env, line: LifeLine, month: string) {
  await updateBlob(env, `lifehelp:${month}`, (raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const l of LIFE_LINES) out[l.id] = Number.isInteger(r[l.id]) ? (r[l.id] as number) : 0;
    return out;
  }, (cur) => ({ value: { ...cur, [line]: (cur[line] ?? 0) + 1 } }));
}

/**
 * /api/callus (signed in)
 *  GET                         settings painters see, the plan, Life help lines, this company's requests, the phone on file
 *  POST {action:"request", topic, question, phone, bestTime, lang}   asks for a call (Contractor and Commercial)
 *  POST {action:"cancel", id}  takes back an open request
 *  POST {action:"lifehelp", line}  counts a tap on a Life help line, with nothing that says who tapped
 */
export async function handleCallUs(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Not signed in." }, 401);
  const co = await env.DB.prepare("SELECT id, plan, slug FROM companies WHERE id = ?").bind(user.companyId).first<{ id: number; plan: string; slug: string }>();
  if (!co) return json({ error: "Not found." }, 404);
  const { door } = await loadDoor(env, co.id, co.plan);
  const settings = await readBlob(env, SETTINGS_KEY, readSettings);
  const { eligible, reason } = callUsAccess(door, String(co.slug ?? ""), settings);
  if (request.method === "GET") {
const list = eligible ? await companyRequests(env, co.id) : [];
    return json({
      eligible,
      reason,
      beta: settings.beta,
      on: settings.on,
      callNumber: eligible && settings.on ? settings.callNumber : "",
      callNumberShown: eligible && settings.on && settings.callNumber ? showPhone(settings.callNumber) : "",
      days: settings.days,
      hours: settings.hours,
      promise: settings.promise,
      maxOpen: settings.maxOpen,
      topics: TOPICS.map((id) => ({ id, label: TOPIC_LABELS[id] })),
      bestTimes: BEST_TIMES.map((id) => ({ id, label: BEST_TIME_LABELS[id] })),
      lifeLines: LIFE_LINES,
      requests: list.slice(0, 20).map(forClient),
    });
  }
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  const now = new Date().toISOString();
  let b: any;
  let upload: { kind: AttachKind; file: File }[] = [];
  if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const f = await readForm(request);
    if (!f) return json({ error: "The files could not be read. Try again." }, 400);
    b = f.fields;
    upload = f.files;
  } else {
    try {
      b = await request.json();
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }
  }
  if (b?.action === "look") {
    // The AI helper looks at every photo (up to 4) with the question. Uses one help question, like the help chat.
    const question = str(b?.question, 1000);
    const lang = b?.lang === "es" ? "es" : "en";
    if (question.length < 5) return json({ error: "Write a few words about what you need." }, 400);
    if (isLifeHelp(question)) return json({ ok: true, answer: LIFE_ANSWER[lang], lifeHelp: true });
    if (!eligible) return json({ error: reason === "beta" ? "Call us is still being tested. The Help guide is open to everyone." : "The photo helper comes with Contractor and Commercial. The Help guide is open to everyone.", reason }, 403);
    const photos = upload.filter((u) => u.kind === "photo").map((u) => u.file).slice(0, ATTACH.photo.max);
    if (!photos.length || photos.some((p) => !extOf("photo", p.type) || p.size > ATTACH.photo.bytes)) return json({ error: "Add JPG, PNG or WebP photos (8 MB each at most)." }, 400);
    const full = (await env.DB.prepare("SELECT id, plan, created_at AS createdAt FROM companies WHERE id = ?").bind(co.id).first<{ id: number; plan: string; createdAt: string }>()) ?? { id: co.id, plan: co.plan, createdAt: null };
    const used = await consume(env, full, "help_chat");
    if (!used.allowed) return json({ error: used.reason === "kill_switch" ? "The AI helper is paused right now. Ask for a call instead." : "You have used this month's help questions. Ask for a call instead." }, 429);
    const files: { mime: string; data: string }[] = [];
    for (const p of photos) {
      const bytes = new Uint8Array(await p.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      files.push({ mime: baseMime(p.type), data: btoa(bin) });
    }
    const out = await visionAsk(env, { system: LOOK_PROMPT + (lang === "es" ? "\nAnswer in Spanish, using usted." : ""), user: `${question}\n\n(${files.length} photo${files.length > 1 ? "s" : ""} of the same job.)`, mime: files[0].mime, data: files[0].data, more: files.slice(1), maxTokens: 700 }, { json: false });
    if (!out.ok) {
      await refund(env, full, "help_chat");
      return json({ error: "The AI helper could not look at the photos right now. Nothing was used. Ask for a call instead." }, 503);
    }
    return json({ ok: true, answer: out.text.trim() });
  }
  if (b?.action === "lifehelp") {
    const line = LIFE_LINES.find((l) => l.id === b?.line)?.id;
    if (line) await countLifeTap(env, line, now.slice(0, 7)).catch(() => {});
    return json({ ok: true });
  }
  if (b?.action === "request") {
    if (!eligible) return json({ error: reason === "beta" ? "Call us is still being tested and is not open yet." : "Calls with Rogelio come with Contractor and Commercial.", reason }, 403);
    if (!settings.on) return json({ error: "Call requests are paused right now. Please use Feedback, and we will write back." }, 503);
    const i = cleanNewRequest(b);
    if ("error" in i) return json({ error: i.error }, 400);
    const open = (await companyRequests(env, co.id)).filter((r) => r.status === "open");
    if (open.length >= settings.maxOpen) return json({ error: `You already have ${open.length} call requests waiting. Rogelio will call you ${settings.promise}.` }, 429);
    const check = checkFiles(upload.map((u) => ({ kind: u.kind, type: u.file.type, size: u.file.size })));
    if ("error" in check) return json({ error: check.error }, 400);
    if (upload.length && !env.FILES) return json({ error: "Files can't be saved right now. Send the request without them, and Rogelio will ask on the call." }, 503);
    const r: CallRequest = { id: newId(), companyId: co.id, ...i, status: "open", by: user.email, createdAt: now, doneAt: "", doneBy: "", note: "", files: [], filesGone: false };
    for (const [n, u] of upload.entries()) {
      const mime = baseMime(u.file.type);
      await env.FILES!.put(fileKey(co.id, r.id, n, extOf(u.kind, mime)!), u.file.stream(), { httpMetadata: { contentType: mime } });
      r.files.push({ n, kind: u.kind, mime, size: u.file.size });
    }
    await writeBlob(env, reqKey(co.id, r.id), r);
    const body = [
      `${user.companyName} asked for a call.`,
      ``,
      `About: ${TOPIC_LABELS[r.topic]}`,
      `Best time: ${BEST_TIME_LABELS[r.bestTime]}`,
      `Phone: ${showPhone(r.phone)}`,
      `Language: ${r.lang === "es" ? "Spanish" : "English"}`,
      `Signed in as: ${user.email}`,
      ...(r.files.length ? [`Added: ${r.files.map((f) => f.kind).join(", ")}`] : []),
      ``,
      r.question,
      ``,
      `Mark it done after the call: https://paintersmax.app/callus-admin`,
    ].join("\n");
    await sendLeadEmail(env, settings.notifyEmail || env.NOTIFY_EMAIL, `Call request: ${user.companyName} (${TOPIC_LABELS[r.topic]})`, body).catch(() => {});
    return json({ ok: true, request: forClient(r) });
  }
  if (b?.action === "cancel") {
    const id = str(b?.id, 30);
    if (!ID_RE.test(id)) return json({ error: "Not found." }, 404);
    const res = await updateBlob(env, reqKey(co.id, id), readRequest, (r) => {
      if (!r || r.companyId !== co.id) return { error: "Not found." };
      if (r.status !== "open") return { error: "That request is already closed." };
      return { value: { ...r, status: "cancelled" as const, doneAt: now, doneBy: user.email } };
    });
    if (!res.ok) return json({ error: res.error }, res.error === "Not found." ? 404 : 400);
    return json({ ok: true, request: forClient(res.value!) });
  }
  return json({ error: "Unknown action." }, 400);
}

/**
 * /api/admin/callus (master admin, Feedback area)
 *  GET  ?status=open|done|all   requests with company names, oldest waiting first; settings; Life help tap counts by month
 *  POST {action:"done", companyId, id, note}     marks a call made, with a short note
 *  POST {action:"reopen", companyId, id}
 *  POST {action:"settings", ...CallSettings}     owner-level change (Settings area)
 */
export async function handleCallUsAdmin(request: Request, env: Env): Promise<Response> {
  const who = await adminActor(env, request).catch(() => null);
  if (!who || !can(who.role, "feedback", "see")) return json({ error: "Not found." }, 404);
  if (request.method === "GET" && new URL(request.url).searchParams.get("file") === "1") {
    // One attached photo, video or voice note, for staff only. Never cached by a browser or a proxy.
    const q = new URL(request.url).searchParams;
    const c = Number(q.get("c"));
    const id = str(q.get("id"), 30);
    const n = Number(q.get("n"));
    if (!Number.isInteger(c) || !ID_RE.test(id) || !Number.isInteger(n) || !env.FILES) return json({ error: "Not found." }, 404);
    const r = await readBlob(env, reqKey(c, id), readRequest);
    const f = r?.files.find((x) => x.n === n);
    if (!r || !f || r.filesGone) return json({ error: "Not found." }, 404);
    const range = request.headers.get("range");
    const obj = await env.FILES.get(fileKey(c, id, n, extOf(f.kind, f.mime)!), range ? { range: request.headers } : undefined);
    if (!obj) return json({ error: "Not found." }, 404);
    const h = new Headers({ "content-type": f.mime, "cache-control": "private, no-store", "accept-ranges": "bytes", "content-disposition": `inline; filename="call-${id}-${n}.${extOf(f.kind, f.mime)}"` });
    const rr = (obj as any).range as { offset?: number; length?: number } | undefined;
    if (range && rr && typeof rr.offset === "number") {
      const len = rr.length ?? obj.size - rr.offset;
      h.set("content-range", `bytes ${rr.offset}-${rr.offset + len - 1}/${obj.size}`);
      h.set("content-length", String(len));
      return new Response((obj as R2ObjectBody).body, { status: 206, headers: h });
    }
    h.set("content-length", String(obj.size));
    return new Response((obj as R2ObjectBody).body, { headers: h });
  }
  if (request.method === "GET") {
    const status = new URL(request.url).searchParams.get("status") || "open";
    const all = (await blobsWithPrefix(env, "callreq:", 5000)).map((r) => readRequest(r.value)).filter((x): x is CallRequest => !!x);
    const list = status === "all" ? all : all.filter((r) => r.status === (status === "done" ? "done" : "open"));
    list.sort((a, b) => (status === "open" ? (a.createdAt > b.createdAt ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
    const ids = [...new Set(list.map((r) => r.companyId))];
    const names = new Map<number, string>();
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      const res = await env.DB.prepare(`SELECT id, name FROM companies WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ id: number; name: string }>();
      for (const c of res.results ?? []) names.set(c.id, c.name);
    }
    const life = (await blobsWithPrefix(env, "lifehelp:", 60)).map((r) => ({ month: r.key.slice("lifehelp:".length), counts: r.value })).sort((a, b) => (a.month < b.month ? 1 : -1)).slice(0, 12);
    return json({
      settings: await readBlob(env, SETTINGS_KEY, readSettings),
      defaults: DEFAULT_SETTINGS,
      counts: { open: all.filter((r) => r.status === "open").length, done: all.filter((r) => r.status === "done").length },
      requests: list.slice(0, 300).map((r) => ({ ...r, files: r.filesGone ? [] : r.files.map((f) => ({ ...f, url: `/api/admin/callus?file=1&c=${r.companyId}&id=${r.id}&n=${f.n}` })), phoneShown: showPhone(r.phone), topicLabel: TOPIC_LABELS[r.topic], bestTimeLabel: BEST_TIME_LABELS[r.bestTime], companyName: names.get(r.companyId) ?? `#${r.companyId}` })),
      life,
      canChange: can(who.role, "feedback", "change"),
      canSettings: can(who.role, "settings", "change"),
    });
  }
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  let b: any;
  try {
    b = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (b?.action === "settings") {
    if (!can(who.role, "settings", "change")) return json({ error: "Only the owner can change Call us settings." }, 403);
    const next = readSettings({ ...(await readBlob(env, SETTINGS_KEY, readSettings)), ...b });
    await writeBlob(env, SETTINGS_KEY, next);
    await logAudit(env, who, "call us settings", { detail: next });
    return json({ ok: true, settings: next });
  }
  if (!can(who.role, "feedback", "change")) return json({ error: "Your role can look but not change." }, 403);
  const c = Number(b?.companyId);
  const id = str(b?.id, 30);
  if (!Number.isInteger(c) || !ID_RE.test(id)) return json({ error: "Not found." }, 404);
  const now = new Date().toISOString();
  if (b?.action === "done" || b?.action === "reopen") {
    const res = await updateBlob(env, reqKey(c, id), readRequest, (r) => {
      if (!r) return { error: "Not found." };
      if (b.action === "reopen") return { value: { ...r, status: "open" as const, doneAt: "", doneBy: "" } };
      return { value: { ...r, status: "done" as const, doneAt: now, doneBy: who.email, note: str(b?.note, 1000) } };
    });
    if (!res.ok) return json({ error: res.error }, res.error === "Not found." ? 404 : 400);
    await logAudit(env, who, `call request ${b.action}`, { companyId: c, detail: { id } });
    return json({ ok: true, request: res.value });
  }
  return json({ error: "Unknown action." }, 400);
}

/** Files on call requests older than KEEP_DAYS are deleted (daily, from the scheduled run). The request and its note stay. */
export async function purgeOldCallFiles(env: Env, nowMs = Date.now()): Promise<number> {
  if (!env.FILES) return 0;
  const cutoff = new Date(nowMs - KEEP_DAYS * 86400000).toISOString();
  let gone = 0;
  for (const row of await blobsWithPrefix(env, "callreq:", 5000)) {
    const r = readRequest(row.value);
    if (!r || r.filesGone || !r.files.length || r.createdAt > cutoff) continue;
    await env.FILES.delete(r.files.map((f) => fileKey(r.companyId, r.id, f.n, extOf(f.kind, f.mime)!)));
    await updateBlob(env, reqKey(r.companyId, r.id), readRequest, (cur) => (cur ? { value: { ...cur, files: [], filesGone: true } } : { error: "Not found." }));
    gone++;
  }
  return gone;
}
