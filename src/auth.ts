import { sendLeadEmail } from "./email.ts";
import type { Env } from "./types.ts";

const SESSION_COOKIE = "pm_session";
const LOGIN_MINUTES = 15;
const SESSION_DAYS = 14;
/** "Keep me signed in on this device" (Rogelio, 12/15/2026, D66): 90 days for painters. Admin logins always stay at 14. */
export const KEEP_DAYS = 90;
const MAX_LINKS_PER_HOUR = 5;

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const inFuture = (ms: number) => new Date(Date.now() + ms).toISOString();

/** True when the request carries a session cookie (valid or not); used to decide whether a write needs the same-origin check. */
export const hasSessionCookie = (request: Request): boolean => !!readCookie(request.headers.get("cookie"), SESSION_COOKIE);

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}

/**
 * The sign-in email, in the painter's language. The first one after a free sign-up is also the welcome email.
 * The Spanish subject keeps "enlace de acceso" so it leaves from the login@ address (email.ts ownerSender).
 */
export function loginEmail(link: string, o: { lang: "en" | "es"; welcome?: { company: string; credits: number } | null; company?: string; email?: string; when?: string }): { subject: string; text: string } {
  const w = o.welcome;
  // Who the link is for (Rogelio, 12/15/2026: with 4 accounts it was easy to tap the wrong one).
  const who = o.company ? o.company : "";
  if (o.lang === "es") {
    const intro = w ? `Bienvenido a PaintersMax. La cuenta de ${w.company} ya está abierta${w.credits > 0 ? ` con ${w.credits} créditos de IA de regalo` : ""}.\n\n` : "";
    return {
      subject: w ? "Bienvenido a PaintersMax: su enlace de acceso" : "Su enlace de acceso a PaintersMax",
      text: `${intro}${who ? `Cuenta: ${who}${o.email ? ` (${o.email})` : ""}${o.when ? `. Pedido el ${o.when}` : ""}.\n\n` : ""}Toque el enlace para entrar (funciona una vez y por ${LOGIN_MINUTES} minutos). Solo el enlace más reciente funciona:\n\n${link}\n\nSi usted no lo pidió, ignore este correo. Nadie puede entrar sin este enlace.\n\nPaintersMax`,
    };
  }
  const intro = w ? `Welcome to PaintersMax. The ${w.company} account is open${w.credits > 0 ? ` with ${w.credits} free AI credits` : ""}.\n\n` : "";
  return {
    subject: w ? "Welcome to PaintersMax: your sign-in link" : "Your PaintersMax sign-in link",
    text: `${intro}${who ? `Account: ${who}${o.email ? ` (${o.email})` : ""}${o.when ? `. Asked for on ${o.when}` : ""}.\n\n` : ""}Click to sign in (valid ${LOGIN_MINUTES} minutes, works once). Only the newest link works:\n\n${link}\n\nIf you didn't ask for this, ignore this email. Nobody can get in without this link.\n\nPaintersMax`,
  };
}

/** The language the painter chose (setup profile), English when unknown. */
async function userLang(env: Env, companyId: number): Promise<"en" | "es"> {
  const row = await env.DB.prepare("SELECT data FROM company_profiles WHERE company_id = ?").bind(companyId).first<{ data: string }>().catch(() => null);
  try {
    return JSON.parse(row?.data ?? "{}")?.language?.ui === "es" ? "es" : "en";
  } catch {
    return "en";
  }
}

/**
 * Step 1: user types their email. Always answers the same way so nobody can probe which emails exist.
 * `lang` wins when given (the sign-up form or the sign-in page language); otherwise the painter's saved language.
 */
export async function requestLoginLink(env: Env, origin: string, rawEmail: unknown, o: { lang?: unknown; welcome?: { company: string; credits: number } | null } = {}): Promise<string | undefined> {
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase().slice(0, 200) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return undefined;
  const user = await env.DB.prepare("SELECT u.id AS id, u.company_id AS companyId, c.name AS companyName FROM users u JOIN companies c ON c.id = u.company_id WHERE u.email = ?").bind(email).first<{ id: number; companyId: number; companyName: string }>();
  if (!user) return undefined;

  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM login_tokens WHERE user_id = ? AND created_at > datetime('now', '-1 hour')",
  )
    .bind(user.id)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_LINKS_PER_HOUR) return undefined;

  const token = randomToken();
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(token), user.id, inFuture(LOGIN_MINUTES * 60_000))
    .run();

  const lang = o.lang === "es" || o.lang === "en" ? o.lang : await userLang(env, user.companyId);
  const link = `${origin}/api/auth/verify?token=${token}${lang === "es" ? "&lang=es" : ""}`;
  // Only the newest link works: older unused links for this person stop working when a new one is asked for.
  await env.DB.prepare("UPDATE login_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL AND token_hash != ?").bind(user.id, await sha256Hex(token)).run().catch(() => null);
  const when = new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { timeZone: "America/Chicago", month: "2-digit", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date()) + " CT";
  const m = loginEmail(link, { lang, welcome: o.welcome ?? null, company: user.companyName, email, when });
  const result = await sendLeadEmail(env, email, m.subject, m.text);
  // Local development only: print the link when no email key is set.
  if (result === "skipped" && env.DEV_LOG_LINKS === "1") console.log("DEV LOGIN LINK:", link);
  // Branch previews only (PREVIEW_SIGNIN is set in the previews block, never on the live site): the test link is shown on screen.
  return env.PREVIEW_SIGNIN === "1" ? link : undefined;
}

/** Step 2: user clicks the link. Burns the token and starts a session. */
export async function verifyLoginLink(env: Env, token: string | null, keep = false): Promise<{ cookie: string } | null> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const hash = await sha256Hex(token);
  // Single UPDATE makes "use once" safe even if the link is clicked twice at the same moment.
  const used = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = datetime('now') WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id",
  )
    .bind(hash, new Date().toISOString())
    .first<{ user_id: number }>();
  if (!used) return null;

  return startSession(env, used.user_id, keep);
}

/** How long a new sign-in lasts: 90 days with "keep me signed in", except PaintersMax admin logins, which stay at 14. */
export async function sessionDays(env: Env, userId: number, keep: boolean): Promise<number> {
  if (!keep) return SESSION_DAYS;
  const row = await env.DB.prepare("SELECT c.slug AS slug FROM users u JOIN companies c ON c.id = u.company_id WHERE u.id = ?").bind(userId).first<{ slug: string }>();
  return row?.slug === "paintersmax-master" ? SESSION_DAYS : KEEP_DAYS;
}

/** Who a sign-in link is for, without using it up (the Sign in page shows this so the person can tell). */
export async function peekLoginLink(env: Env, token: string | null): Promise<{ email: string; company: string } | null> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await env.DB.prepare(
    "SELECT u.email AS email, c.name AS company FROM login_tokens t JOIN users u ON u.id = t.user_id JOIN companies c ON c.id = u.company_id WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ?",
  )
    .bind(await sha256Hex(token), new Date().toISOString())
    .first<{ email: string; company: string }>()
    .catch(() => null);
  return row ?? null;
}

/** Opens a signed-in session for a user and returns the cookie that carries it. */
export async function startSession(env: Env, userId: number, keep = false): Promise<{ cookie: string }> {
  const session = randomToken();
  const days = await sessionDays(env, userId, keep);
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(session), userId, inFuture(days * 86_400_000))
    .run();
  return {
    cookie: `${SESSION_COOKIE}=${session}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${days * 86400}`,
  };
}

export interface SessionUser {
  userId: number;
  companyId: number;
  email: string;
  companyName: string;
}

export async function getSessionUser(env: Env, request: Request): Promise<SessionUser | null> {
  const token = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await env.DB.prepare(
    `SELECT u.id AS userId, u.company_id AS companyId, u.email AS email, c.name AS companyName
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN companies c ON c.id = u.company_id
      WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256Hex(token), new Date().toISOString())
    .first<SessionUser>();
  return row ?? null;
}

/**
 * Stay signed in while you use it (Rogelio 12/15/2026). Each app visit (the menu asks /api/me) pushes the end date out
 * again, so a painter who opens the app at least once in 90 days (admins: 14) never has to sign in again.
 * Returns a fresh cookie, or null when nothing needs to change (at most one write a day per device).
 */
export async function refreshSession(env: Env, request: Request): Promise<string | null> {
  const token = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare("SELECT expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?").bind(hash, new Date().toISOString()).first<{ expires_at: string }>();
  if (!row) return null;
  const left = Date.parse(row.expires_at) - Date.now();
  const days = slideDays(left);
  if (left > (days - 1) * 86_400_000) return null;
  await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").bind(inFuture(days * 86_400_000), hash).run();
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${days * 86400}`;
}

/** A session with more than 14 days left was a "keep me signed in" one (90 days); otherwise it is a 14-day one. */
export const slideDays = (msLeft: number): number => (msLeft > SESSION_DAYS * 86_400_000 + 3_600_000 ? KEEP_DAYS : SESSION_DAYS);

export async function endSession(env: Env, request: Request): Promise<string> {
  const token = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

/**
 * The page a sign-in link opens. Opening the link does NOT use it up: the painter taps "Sign in" and that POST does.
 * Email safety scanners (Outlook Safe Links, company virus checkers) open every link in an email before the person
 * does; when a plain visit used the link, those scanners burned it and the painter saw "invalid or expired".
 * Scanners do not press buttons, so the link still works when the painter taps it.
 * One language at a time: the one in the link, else the browser's (see pickLang), with a small switch to the other.
 */
export function pickLang(requested: unknown, acceptLanguage: string | null): "en" | "es" {
  if (requested === "es" || requested === "en") return requested;
  // The browser's first choice decides. A browser that lists Spanish first gets Spanish; anything else gets English.
  const first = (acceptLanguage ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return /^es(-|;|$)/.test(first) ? "es" : "en";
}

const escHtml = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * One tap less (Rogelio 12/15/2026: "when the user logs in they stay logged in"). When the link is opened in the SAME
 * browser that asked for it (the sign-in page left a 20-minute mark and the email matches), the page signs in by itself.
 * An email scanner or another device has no such mark, so it still needs the Sign in tap and cannot use up the link.
 */
function autoGo(who: { email: string } | null | undefined, busy: string): string {
  if (!who) return "";
  const em = JSON.stringify(who.email.toLowerCase()).replace(/</g, "\\u003c");
  return `<script>(function(){try{var t=+localStorage.getItem('pm_link_at')||0,e=localStorage.getItem('pm_last_email');if(Date.now()-t<1200000&&e===${em}){localStorage.removeItem('pm_link_at');var f=document.querySelector('form'),b=f.querySelector('button');b.textContent=${JSON.stringify(busy)};b.disabled=true;f.submit();}}catch(x){}})();</script>`;
}

export function signInLinkPage(token: string | null, state: "ready" | "bad", lang: "en" | "es" = "en", who?: { email: string; company: string } | null): Response {
  const ok = state === "ready" && !!token && /^[0-9a-f]{64}$/.test(token);
  const es = lang === "es";
  const other = es ? "en" : "es";
  const switchHref = ok ? `/api/auth/verify?token=${token}&amp;lang=${other}` : `/login`;
  const switchTxt = es ? "English" : "Español";
  const body = ok
    ? es
      ? `<h1>Iniciar sesión en PaintersMax</h1>${who ? `<p class="who">Va a entrar como <b>${escHtml(who.email)}</b><br>${escHtml(who.company)}</p>` : ""}
<form method="post" action="/api/auth/verify"><input type="hidden" name="token" value="${token}"><input type="hidden" name="lang" value="${lang}"><label class="keep"><input type="checkbox" name="keep" value="1" checked> Mantener mi sesión abierta en este dispositivo (90 días)</label><button type="submit">Entrar</button></form>
<p class="small">Este enlace funciona una vez y por 15 minutos.</p>${autoGo(who, "Entrando…")}`
      : `<h1>Sign in to PaintersMax</h1>${who ? `<p class="who">You are signing in as <b>${escHtml(who.email)}</b><br>${escHtml(who.company)}</p>` : ""}
<form method="post" action="/api/auth/verify"><input type="hidden" name="token" value="${token}"><input type="hidden" name="lang" value="${lang}"><label class="keep"><input type="checkbox" name="keep" value="1" checked> Keep me signed in on this device (90 days)</label><button type="submit">Sign in</button></form>
<p class="small">This link works once and for 15 minutes.</p>${autoGo(who, "Signing you in…")}`
    : es
      ? `<h1>Este enlace de acceso ya no funciona</h1>
<p>Los enlaces funcionan una vez y por 15 minutos. Pida uno nuevo y use el correo más reciente.</p>
<p><a class="btn" href="/login">Pedir un enlace nuevo</a></p>`
      : `<h1>This sign-in link has expired</h1>
<p>Links work once and for 15 minutes. Ask for a new one and use the newest email.</p>
<p><a class="btn" href="/login">Get a new link</a></p>`;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${es ? "Entrar" : "Sign in"} · PaintersMax</title>
<style>body{margin:0;background:#F7F5F1;color:#0F1B2D;font:17px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
main{background:#fff;border-radius:14px;padding:28px 24px;max-width:420px;width:100%;box-shadow:0 2px 16px rgba(15,27,45,.08);text-align:center}
h1{font-size:24px;margin:0 0 8px}.who{margin:6px 0 0;font-size:16px}.keep{display:flex;gap:10px;align-items:center;justify-content:center;margin:16px 0 0;font-size:15px}.keep input{width:20px;height:20px}.small{font-size:14px;color:#5b6472}.sw{margin:18px 0 0;font-size:14px}.sw a{color:#5b6472}
button,.btn{display:inline-block;margin:18px 0 8px;background:#0F1B2D;color:#fff;border:0;border-radius:10px;padding:14px 28px;font-size:18px;font-weight:600;text-decoration:none;cursor:pointer;min-width:220px}</style></head>
<body><main>${body}<p class="sw"><a href="${switchHref}" lang="${other}">${switchTxt}</a></p></main></body></html>`;
  return new Response(html, { status: ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
