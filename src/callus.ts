import { getSessionUser } from "./auth.ts";
import { adminActor, can, logAudit } from "./adminroles.ts";
import { sendLeadEmail } from "./email.ts";
import { blobsWithPrefix, newId, readBlob, str, updateBlob, writeBlob } from "./kv.ts";
import { loadDoor } from "./sitebuilder.ts";
import type { Env } from "./types.ts";

/**
 * Call us: paid painting companies ask for a phone call from Rogelio (plan 12/14/2026, HL1-HL4).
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
}
export const DEFAULT_SETTINGS: CallSettings = { on: true, days: "Monday to Saturday", hours: "7 AM to 5 PM Central", promise: "within 1 business day", maxOpen: 3, notifyEmail: "" };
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
}
export const reqKey = (c: number, id: string) => `callreq:${c}:${id}`;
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

export const isPaid = (door: string) => door === "launch" || door === "grow" || door === "signature";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function companyRequests(env: Env, c: number): Promise<CallRequest[]> {
  const rows = await blobsWithPrefix(env, `callreq:${c}:`, 200);
  return rows.map((r) => readRequest(r.value)).filter((x): x is CallRequest => !!x).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

const forClient = (r: CallRequest) => ({ id: r.id, topic: r.topic, question: r.question, phone: showPhone(r.phone), bestTime: r.bestTime, status: r.status, createdAt: r.createdAt, doneAt: r.doneAt });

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
 *  POST {action:"request", topic, question, phone, bestTime, lang}   asks for a call (paid plans)
 *  POST {action:"cancel", id}  takes back an open request
 *  POST {action:"lifehelp", line}  counts a tap on a Life help line, with nothing that says who tapped
 */
export async function handleCallUs(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Not signed in." }, 401);
  const co = await env.DB.prepare("SELECT id, plan FROM companies WHERE id = ?").bind(user.companyId).first<{ id: number; plan: string }>();
  if (!co) return json({ error: "Not found." }, 404);
  const { door } = await loadDoor(env, co.id, co.plan);
  const paid = isPaid(door);
  const settings = await readBlob(env, SETTINGS_KEY, readSettings);
  if (request.method === "GET") {
    // The business phone from Estimating Setup fills the form, so the painter only checks it.
    const prof = await env.DB.prepare("SELECT json_extract(data, '$.company.phone') AS phone FROM company_profiles WHERE company_id = ?").bind(co.id).first<{ phone: string | null }>().catch(() => null);
    const phone = showPhone(cleanPhone(prof?.phone));
    const list = paid ? await companyRequests(env, co.id) : [];
    return json({
      paid,
      on: settings.on,
      days: settings.days,
      hours: settings.hours,
      promise: settings.promise,
      maxOpen: settings.maxOpen,
      topics: TOPICS.map((id) => ({ id, label: TOPIC_LABELS[id] })),
      bestTimes: BEST_TIMES.map((id) => ({ id, label: BEST_TIME_LABELS[id] })),
      lifeLines: LIFE_LINES,
      phone,
      requests: list.slice(0, 20).map(forClient),
    });
  }
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  let b: any;
  try {
    b = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const now = new Date().toISOString();
  if (b?.action === "lifehelp") {
    const line = LIFE_LINES.find((l) => l.id === b?.line)?.id;
    if (line) await countLifeTap(env, line, now.slice(0, 7)).catch(() => {});
    return json({ ok: true });
  }
  if (b?.action === "request") {
    if (!paid) return json({ error: "Calls with Rogelio come with Local Pro, Contractor and Commercial.", reason: "not_in_plan" }, 403);
    if (!settings.on) return json({ error: "Call requests are paused right now. Please use Feedback, and we will write back." }, 503);
    const i = cleanNewRequest(b);
    if ("error" in i) return json({ error: i.error }, 400);
    const open = (await companyRequests(env, co.id)).filter((r) => r.status === "open");
    if (open.length >= settings.maxOpen) return json({ error: `You already have ${open.length} call requests waiting. Rogelio will call you ${settings.promise}.` }, 429);
    const r: CallRequest = { id: newId(), companyId: co.id, ...i, status: "open", by: user.email, createdAt: now, doneAt: "", doneBy: "", note: "" };
    await writeBlob(env, reqKey(co.id, r.id), r);
    const body = [
      `${user.companyName} asked for a call.`,
      ``,
      `About: ${TOPIC_LABELS[r.topic]}`,
      `Best time: ${BEST_TIME_LABELS[r.bestTime]}`,
      `Phone: ${showPhone(r.phone)}`,
      `Language: ${r.lang === "es" ? "Spanish" : "English"}`,
      `Signed in as: ${user.email}`,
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
      requests: list.slice(0, 300).map((r) => ({ ...r, phoneShown: showPhone(r.phone), topicLabel: TOPIC_LABELS[r.topic], bestTimeLabel: BEST_TIME_LABELS[r.bestTime], companyName: names.get(r.companyId) ?? `#${r.companyId}` })),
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
