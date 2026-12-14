import { readBlob, updateBlob, writeBlob } from "./kv.ts";
import type { Env } from "./types.ts";
import { dailyCap } from "./usage.ts";

/**
 * Safeguards for the AI estimate form (Rogelio approved 2026-12-13, plan https://claude.ai/artifact/P2CP365vuNdxMED7bZLy6y).
 * They protect three things: PaintersMax's AI bill, the painter's inbox and the customer's trust.
 *   - 2 estimates per visitor (network address + browser) per day, per company
 *   - 1 estimate per email and job type every 24 hours (a repeat updates nothing and sends no email)
 *   - company caps per day, week and month (real-world capacity), and admin can pause one company's form
 *   - up to 6 photos (validate.ts)
 *   - Cloudflare Turnstile bot check when its keys are set (D49)
 * ⚠ The numbers are starting points. Admin changes them per company without a code change (quoteform:<companyId>).
 */

export interface Caps { day: number; week: number; month: number }
export const QUOTE_LIMITS = { visitorPerDay: 2, emailJobHours: 24, photos: 6 };
export const DEFAULT_CAPS: Caps = { day: 20, week: 80, month: 250 };

export interface FormRec { paused: boolean; caps: Caps; note?: string }
const n = (v: unknown, d: number) => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) && x >= 1 && x <= 10000 ? x : d;
};
export const cleanFormRec = (raw: unknown): FormRec => {
  const r: any = raw && typeof raw === "object" ? raw : {};
  const c: any = r.caps && typeof r.caps === "object" ? r.caps : {};
  return { paused: r.paused === true, caps: { day: n(c.day, DEFAULT_CAPS.day), week: n(c.week, DEFAULT_CAPS.week), month: n(c.month, DEFAULT_CAPS.month) }, ...(typeof r.note === "string" && r.note.trim() ? { note: r.note.trim().slice(0, 120) } : {}) };
};
export const formKey = (companyId: number) => `quoteform:${companyId}`;
export const readFormRec = (env: Env, companyId: number) => readBlob(env, formKey(companyId), cleanFormRec);
export const writeFormRec = (env: Env, companyId: number, rec: FormRec) => writeBlob(env, formKey(companyId), rec);

export type Block = { status: number; error: string; code: "paused" | "visitor" | "duplicate" | "company" | "bot" };

/** Plain words for the customer. A full company never says "we are full": it asks them to call, so no lead feels lost. */
export const BLOCK_TEXT: Record<Block["code"], string> = {
  paused: "Online estimates are paused for this company right now. Please call or email them directly.",
  visitor: "You have sent the most estimates allowed for today. Please call or email us and we will help you directly.",
  duplicate: "We already have your request for this project. We will be in touch soon. You can reply to your confirmation email to add details.",
  company: "We are getting a lot of requests right now. Please call or email us and we will help you directly.",
  bot: "Please confirm you are a person and try again.",
};
const block = (code: Block["code"], status = 429): Block => ({ status, error: BLOCK_TEXT[code], code });

/** Counts this company's estimates in the last day, week and month (quotes table, indexed by company and date). */
export async function companyCounts(env: Env, companyId: number): Promise<Caps> {
  const r = await env.DB.prepare(
    `SELECT SUM(created_at > datetime('now','-1 day')) AS day, SUM(created_at > datetime('now','-7 days')) AS week, COUNT(*) AS month
       FROM quotes WHERE company_id = ? AND created_at > datetime('now','-30 days')`,
  )
    .bind(companyId)
    .first<{ day: number | null; week: number | null; month: number | null }>();
  return { day: r?.day ?? 0, week: r?.week ?? 0, month: r?.month ?? 0 };
}

export function overCaps(count: Caps, caps: Caps): boolean {
  return count.day >= caps.day || count.week >= caps.week || count.month >= caps.month;
}

/** Every check before an estimate is made. The visitor counter is only spent when the other checks pass. */
export async function checkQuote(env: Env, company: { id: number }, o: { email: string; jobType: string; visitor: string }): Promise<Block | null> {
  const rec = await readFormRec(env, company.id);
  if (rec.paused) return block("paused", 503);
  const dup = await env.DB.prepare(
    `SELECT 1 AS hit FROM quotes q JOIN leads l ON l.id = q.lead_id
      WHERE q.company_id = ? AND lower(l.email) = ? AND q.job_type = ? AND q.created_at > datetime('now', ?) LIMIT 1`,
  )
    .bind(company.id, o.email.toLowerCase(), o.jobType, `-${QUOTE_LIMITS.emailJobHours} hours`)
    .first<{ hit: number }>();
  if (dup) return block("duplicate", 409);
  if (overCaps(await companyCounts(env, company.id), rec.caps)) return block("company");
  if (!(await dailyCap(env, company.id, `quote:v2:${o.visitor}`, QUOTE_LIMITS.visitorPerDay))) return block("visitor");
  return null;
}

// ------------------------------------------------------------------ bot check (Cloudflare Turnstile, D49)

/** True when the token passes, or when Turnstile is not set up yet (the caps above still apply). */
export async function turnstileOk(env: Env, token: unknown, ip: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const fd = new FormData();
  fd.append("secret", env.TURNSTILE_SECRET);
  fd.append("response", token);
  if (ip) fd.append("remoteip", ip);
  const r = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: fd }).catch(() => null);
  const j: any = r?.ok ? await r.json().catch(() => null) : null;
  return j?.success === true;
}

// ------------------------------------------------------------------ the guided questions

/** The answers the guided form sends, kept short and plain. Keys and values are text only. */
export function cleanAnswers(raw: unknown): [string, string][] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 16)) {
    const key = String(k).replace(/[^\w ]+/g, "").trim().slice(0, 40);
    const val = (Array.isArray(v) ? v.map(String).join(", ") : String(v ?? "")).replace(/\s+/g, " ").trim().slice(0, 120);
    if (key && val) out.push([key, val]);
  }
  return out;
}

/** Sizes far outside the usual range for the job type: the painter is told to confirm the size on site. */
const SIZE_FLAG: Record<string, number> = { interior: 6000, exterior: 8000, both: 10000, commercial: 100000, multifamily: 300000 };
export const sizeFlag = (jobType: string, sqft: number) => (sqft > (SIZE_FLAG[jobType] ?? Infinity) ? `Size check: ${sqft.toLocaleString("en-US")} sq ft is large for ${jobType.replace(/_/g, " ")} work. Confirm the size on site.` : "");

// ------------------------------------------------------------------ admin "aware" log (no customer names, emails or photos)

export interface Activity { at: string; company: string; jobType: string; photos: number; ai: boolean; result: "sent" | Block["code"] }
export const LOG_KEY = "quoteform:log";
export const LOG_MAX = 1000;
const cleanLog = (raw: unknown): Activity[] => (Array.isArray(raw) ? (raw as Activity[]).filter((a) => a && typeof a.at === "string").slice(-LOG_MAX) : []);
export const readActivity = (env: Env) => readBlob(env, LOG_KEY, cleanLog);
export async function logActivity(env: Env, a: Omit<Activity, "at">, now = new Date()): Promise<void> {
  await updateBlob(env, LOG_KEY, cleanLog, (cur) => ({ value: [...cur, { at: now.toISOString(), ...a }].slice(-LOG_MAX) })).catch(() => undefined);
}
