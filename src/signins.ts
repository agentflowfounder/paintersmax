import { sendLeadEmail } from "./email.ts";
import { readBlob, updateBlob } from "./kv.ts";
import type { Env } from "./types.ts";

/**
 * Build 1 of the security tiers (D68 and D78, Rogelio 12/16/2026).
 * Sign-in history and devices live in app_settings (one blob per login, no database change):
 *   signins:<userId> = { entries: [{ id, at, h, device, city, method, ua }] } (newest first)
 * `h` is the first 12 characters of the session's stored hash, so a device can be signed out without keeping anything secret.
 */

/** How long "keep me signed in" lasts, by plan (D68). Admin logins are handled in auth.ts (14 days). */
export const PLAN_DAYS: Record<string, number> = { free: 30, starter: 90, basic: 90, pro: 30 };
export const planDays = (plan: string): number => PLAN_DAYS[plan] ?? 30;

/** What each plan shows under "Recent sign-ins" (D68): none, last 10, last 90 days, last 12 months. */
export const HISTORY_RULE: Record<string, { count: number; days: number }> = {
  free: { count: 0, days: 0 },
  starter: { count: 10, days: 3650 },
  basic: { count: 200, days: 90 },
  pro: { count: 200, days: 365 },
};
export const planName = (plan: string): string => ({ free: "Free", starter: "Local Pro", basic: "Contractor", pro: "Commercial" } as Record<string, string>)[plan] ?? "Free";
/** The "New sign-in" email goes to every paid plan (D68). */
export const sendsNewSignInEmail = (plan: string): boolean => plan !== "free";

export interface SignIn {
  id: string;
  at: string; // ISO time
  h: string; // first 12 characters of the session hash
  device: string; // "iPhone, Safari"
  city: string;
  method: "email" | "google" | "passkey";
}
interface Blob {
  entries: SignIn[];
}
const MAX_ENTRIES = 300;
const cleanBlob = (raw: unknown): Blob => {
  const list = Array.isArray((raw as any)?.entries) ? (raw as any).entries : [];
  return {
    entries: list
      .filter((e: any) => e && typeof e.at === "string" && typeof e.h === "string")
      .map((e: any) => ({ id: String(e.id ?? e.h).slice(0, 24), at: e.at, h: e.h.slice(0, 12), device: String(e.device ?? "").slice(0, 60), city: String(e.city ?? "").slice(0, 60), method: e.method === "google" ? "google" : e.method === "passkey" ? "passkey" : "email" }))
      .slice(0, MAX_ENTRIES),
  };
};

/** "iPhone, Safari" from a User-Agent. Only a coarse label is kept, never the raw text. */
export function deviceLabel(ua: string | null | undefined): string {
  const u = String(ua ?? "");
  const os = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? (/Mobile/.test(u) ? "Android phone" : "Android tablet") : /Windows/.test(u) ? "Windows" : /Mac OS X|Macintosh/.test(u) ? "Mac" : /CrOS/.test(u) ? "Chromebook" : /Linux/.test(u) ? "Linux" : "Device";
  const br = /Edg\//.test(u) ? "Edge" : /OPR\/|Opera/.test(u) ? "Opera" : /Firefox|FxiOS/.test(u) ? "Firefox" : /CriOS|Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "";
  return br ? `${os}, ${br}` : os;
}

export function cityLabel(request?: Request): string {
  const cf = (request as any)?.cf;
  const city = String(cf?.city ?? request?.headers.get("cf-ipcity") ?? "").slice(0, 40);
  const region = String(cf?.regionCode ?? request?.headers.get("cf-region-code") ?? "").slice(0, 8);
  return city ? (region ? `${city}, ${region}` : city) : "";
}

/** Saves one sign-in. Returns true when this device and place were not seen before for this login. */
export async function recordSignIn(env: Env, userId: number, sessionHash: string, request: Request | undefined, method: "email" | "google" | "passkey"): Promise<{ isNew: boolean; entry: SignIn }> {
  const entry: SignIn = {
    id: sessionHash.slice(0, 12),
    at: new Date().toISOString(),
    h: sessionHash.slice(0, 12),
    device: deviceLabel(request?.headers.get("user-agent")),
    city: cityLabel(request),
    method,
  };
  let isNew = false;
  await updateBlob(env, `signins:${userId}`, cleanBlob, (cur) => {
    isNew = cur.entries.length > 0 && !cur.entries.some((e) => e.device === entry.device && (e.city === entry.city || !entry.city || !e.city));
    return { value: { entries: [entry, ...cur.entries].slice(0, MAX_ENTRIES) } };
  });
  return { isNew, entry };
}

export function newSignInEmail(o: { lang: "en" | "es"; company: string; email: string; device: string; city: string; when: string }): { subject: string; text: string } {
  const place = o.city ? ` (${o.city})` : "";
  if (o.lang === "es") {
    return {
      subject: "Nuevo acceso a su cuenta de PaintersMax",
      text: `Cuenta: ${o.company} (${o.email}).\n\nAlguien entró desde un dispositivo nuevo: ${o.device}${place}, el ${o.when}.\n\nSi fue usted, no tiene que hacer nada.\n\nSi no fue usted, entre a https://paintersmax.app/your-signin y toque "Cerrar sesión en todos los dispositivos". Luego escríbanos a support@paintersmax.app.\n\nPaintersMax`,
    };
  }
  return {
    subject: "New sign-in to your PaintersMax account",
    text: `Account: ${o.company} (${o.email}).\n\nSomeone signed in from a new device: ${o.device}${place}, on ${o.when}.\n\nIf that was you, you don't need to do anything.\n\nIf it wasn't you, open https://paintersmax.app/your-signin and tap "Sign out all devices". Then write to support@paintersmax.app.\n\nPaintersMax`,
  };
}

/** The "New sign-in" email, for paid plans, only when the device or place is new. Never blocks the sign-in. */
export async function notifyNewSignIn(env: Env, user: { email: string; companyName: string }, plan: string, rec: { isNew: boolean; entry: SignIn }, lang: "en" | "es"): Promise<void> {
  if (!rec.isNew || !sendsNewSignInEmail(plan)) return;
  const when = new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { timeZone: "America/Chicago", month: "2-digit", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(rec.entry.at)) + " CT";
  const m = newSignInEmail({ lang, company: user.companyName, email: user.email, device: rec.entry.device, city: rec.entry.city, when });
  await sendLeadEmail(env, user.email, m.subject, m.text).catch(() => "skipped");
}

export interface SignInView {
  plan: string;
  planName: string;
  days: number;
  historyMode: "none" | "last10" | "days90" | "months12";
  devices: (SignIn & { current: boolean })[];
  history: SignIn[];
  methods: string[];
}

/** What the "Your sign-in" page shows. `currentHash` is the stored hash of this browser's session. */
export async function signInView(env: Env, userId: number, plan: string, currentHash: string | null): Promise<SignInView> {
  const blob = await readBlob(env, `signins:${userId}`, cleanBlob);
  const live = await env.DB.prepare("SELECT token_hash FROM sessions WHERE user_id = ? AND expires_at > ?").bind(userId, new Date().toISOString()).all<{ token_hash: string }>();
  const liveSet = new Set((live.results ?? []).map((r) => r.token_hash.slice(0, 12)));
  const devices = blob.entries.filter((e) => liveSet.has(e.h)).map((e) => ({ ...e, current: !!currentHash && currentHash.startsWith(e.h) }));
  const rule = HISTORY_RULE[plan] ?? HISTORY_RULE.free;
  const since = Date.now() - rule.days * 86_400_000;
  const history = rule.count ? blob.entries.filter((e) => Date.parse(e.at) >= since).slice(0, rule.count) : [];
  const historyMode = plan === "free" ? "none" : plan === "starter" ? "last10" : plan === "basic" ? "days90" : "months12";
  const methods = plan === "free" ? ["email"] : ["email", "google"];
  return { plan, planName: planName(plan), days: planDays(plan), historyMode, devices, history, methods };
}

/** Signs out every device of this login (including this one). */
export async function signOutAll(env: Env, userId: number): Promise<number> {
  const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
  return r.meta.changes ?? 0;
}

/** Signs out one device by its 12-character id. Only this login's own sessions can match. */
export async function signOutDevice(env: Env, userId: number, id: string): Promise<boolean> {
  if (!/^[0-9a-f]{12}$/.test(id)) return false;
  const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND substr(token_hash, 1, 12) = ?").bind(userId, id).run();
  return (r.meta.changes ?? 0) > 0;
}
