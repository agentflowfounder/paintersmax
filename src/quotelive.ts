import { readBlob, updateBlob } from "./kv.ts";
import { clientIp } from "./guard.ts";
import { hourlyCap } from "./usage.ts";
import type { Env } from "./types.ts";

/**
 * Live view of the estimate form (Leo 12-15: "if the user is active, show that he is looking at the same screen we see,
 * give a report and keep account of all records").
 *
 * The form tells us each step a visitor reaches. We keep NO name, email, phone, address or photo here: only a random
 * session id, the company, the step, the service picked, phone or computer, and how it ended (sent, blocked, left).
 * Stored in one app_settings blob (no migration), newest 1,000 sessions.
 */

export const LIVE_KEY = "quoteform:live";
export const LIVE_MAX = 1000;
/** A visitor counts as "on the form now" when their last step was this recent. */
export const LIVE_WINDOW_MS = 5 * 60 * 1000;

export const STEPS = ["", "Picking a service", "Answering questions", "Adding photos", "Contact details", "Saw their estimate"] as const;
export type End = "" | "sent" | "paused" | "visitor" | "duplicate" | "company" | "bot";

export interface LiveSession {
  id: string; // random, made by the visitor's browser, unrelated to who they are
  company: string; // slug
  step: number; // highest step reached, 1-5
  now: number; // step on screen at the last ping
  svc: string; // job type picked
  device: "phone" | "computer";
  start: string; // ISO
  seen: string; // ISO, last ping
  end: End;
  page?: string; // service page id when opened from a service page
}

const JOBS = new Set(["interior", "exterior", "both", "commercial", "multifamily"]);
const ENDS = new Set<End>(["sent", "paused", "visitor", "duplicate", "company", "bot"]);

export const cleanLive = (raw: unknown): LiveSession[] =>
  Array.isArray(raw) ? (raw as LiveSession[]).filter((s) => s && typeof s.id === "string" && typeof s.company === "string").slice(-LIVE_MAX) : [];

export const readLive = (env: Env) => readBlob(env, LIVE_KEY, cleanLive);

/** What one ping may carry; anything else is dropped. */
export function cleanPing(b: any): { id: string; company: string; step: number; svc: string; end: End; device: "phone" | "computer"; page: string } | null {
  const id = typeof b?.sid === "string" && /^[a-f0-9]{16,32}$/.test(b.sid) ? b.sid : "";
  const company = typeof b?.companySlug === "string" && /^[a-z0-9-]{2,60}$/.test(b.companySlug) ? b.companySlug : "";
  const step = Math.round(Number(b?.step));
  if (!id || !company || !(step >= 1 && step <= 5)) return null;
  return {
    id,
    company,
    step,
    svc: JOBS.has(b?.svc) ? b.svc : "",
    end: ENDS.has(b?.end) ? b.end : "",
    device: b?.device === "phone" ? "phone" : "computer",
    page: typeof b?.page === "string" && /^[a-z0-9_-]{1,40}$/i.test(b.page) ? b.page : "",
  };
}

/** Folds one ping into the list: a new session, or an update to the visitor's own session (never another company's). */
export function applyPing(list: LiveSession[], p: NonNullable<ReturnType<typeof cleanPing>>, now = new Date()): LiveSession[] {
  const at = now.toISOString();
  const i = list.findIndex((s) => s.id === p.id && s.company === p.company);
  if (i < 0) {
    const s: LiveSession = { id: p.id, company: p.company, step: p.step, now: p.step, svc: p.svc, device: p.device, start: at, seen: at, end: p.end, ...(p.page ? { page: p.page } : {}) };
    return [...list, s].slice(-LIVE_MAX);
  }
  const cur = list[i]!;
  const next: LiveSession = { ...cur, step: Math.max(cur.step, p.step), now: p.step, svc: p.svc || cur.svc, seen: at, end: p.end || (cur.end === "sent" ? "sent" : cur.end) };
  // A new try after a block starts over: the visitor went back to step 1 for a different project.
  if (cur.end && cur.end !== "sent" && p.step < 5 && !p.end) next.end = "";
  return list.map((s, k) => (k === i ? next : s));
}

/** POST /api/quote/progress  {companySlug, sid, step, svc?, end?, device?, page?}. Public, rate limited, no personal data. */
export async function handleQuoteProgress(request: Request, env: Env): Promise<Response> {
  const ok = (status = 204) => new Response(null, { status, headers: { "cache-control": "no-store" } });
  let b: unknown;
  try {
    b = await request.json();
  } catch {
    return ok(400);
  }
  const p = cleanPing(b);
  if (!p) return ok(400);
  const co = await env.DB.prepare("SELECT id FROM companies WHERE slug = ?").bind(p.company).first<{ id: number }>();
  if (!co) return ok(404);
  // 120 pings an hour per address is far more than a real visitor needs (about 6 per estimate). The address is hashed, never stored.
  const ipHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`qlive|${clientIp(request) || "unknown"}`)))).slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
  if (!(await hourlyCap(env, co.id, `qlive:${ipHash}`, 120).catch(() => true))) return ok(429);
  await updateBlob(env, LIVE_KEY, cleanLive, (cur) => ({ value: applyPing(cur, p) })).catch(() => undefined);
  return ok();
}

/** Who is on a form right now, and how sessions ended, for the admin page. */
export function liveSummary(list: LiveSession[], now = Date.now()) {
  const active = list.filter((s) => !s.end && now - Date.parse(s.seen) < LIVE_WINDOW_MS);
  return { active, sessions: list.slice().reverse() };
}
