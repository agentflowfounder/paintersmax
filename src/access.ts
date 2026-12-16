import { randomToken, requestLoginLink, sha256Hex, startSession } from "./auth.ts";
import { dbStore } from "./demo.ts";
import { sendLeadEmail } from "./email.ts";
import { adminActor, can, logAudit, type AdminActor } from "./adminroles.ts";
import { clientIp } from "./guard.ts";
import { blobsWithPrefix, readBlob, updateBlob, writeBlob } from "./kv.ts";
import type { Env } from "./types.ts";

/**
 * Locked-out help (D69, Build 3) and the demo claim code (D70, Build 4). Everything is stored in app_settings blobs (no migration).
 *
 * Locked out: a person asks "I can't get in" on a public page. A master admin CHECKS who they are (calls the phone on file).
 * A DIFFERENT person (God Mode or another master admin) APPROVES. Only then a sign-in link goes to the email on file, never to a new address.
 * Demo claim: the owner of a demo site gets a private link, then a 6-digit code by email (or read aloud by an admin on a call).
 * 5 wrong codes lock that claim link for 24 hours.
 */

const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const today = () => new Date().toISOString().slice(0, 10);
const okEmail = (v: unknown): string => (typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim().toLowerCase()) ? v.trim().toLowerCase().slice(0, 200) : "");

// ---------------------------------------------------------------- locked-out requests
export interface RecoveryReq {
  id: string;
  userId: number;
  email: string;
  company: string;
  note: string;
  at: string;
  status: "new" | "checked" | "approved" | "denied";
  checkedBy?: string;
  checkNote?: string;
  decidedBy?: string;
  log: { at: string; by: string; what: string }[];
}
const LIST = "recovery:list";
const cleanList = (raw: unknown): { items: RecoveryReq[] } => {
  const items = Array.isArray((raw as any)?.items) ? (raw as any).items : [];
  return { items: items.filter((r: any) => r && typeof r.id === "string" && typeof r.email === "string").slice(0, 100) };
};
const MASTER_NOTE = "Check by phone first. Never approve a request you checked yourself.";

/** Rules for each step (kept as plain functions so they are easy to test). */
export function recoveryStep(req: RecoveryReq, action: string, actor: { email: string; god: boolean; role: string }): string | null {
  if (action === "check") return req.status === "new" ? null : "This request was already checked.";
  if (action === "deny") return req.status === "new" || req.status === "checked" ? null : "This request is already closed.";
  if (action === "approve") {
    if (req.status !== "checked") return "Check the person first (call the phone on file), then approve.";
    if (req.checkedBy === actor.email) return "A second person has to approve. You did the check.";
    if (!(actor.god || actor.role === "owner")) return "Only God Mode or a master admin can approve.";
    return null;
  }
  return "Unknown action.";
}

export async function adminEmails(env: Env): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT u.email AS email FROM users u JOIN companies c ON c.id = u.company_id WHERE c.slug = 'paintersmax-master'").all<{ email: string }>();
  return (rows.results ?? []).map((r) => r.email);
}

async function recoveryRequest(request: Request, env: Env): Promise<Response> {
  let b: any = {};
  try {
    b = await request.json();
  } catch {}
  const email = okEmail(b?.email);
  const generic = json({ ok: true });
  if (!email) return json({ error: "Please type the email you signed up with." }, 400);
  const store = dbStore(env);
  if (!(await store.take(`recov:ip:${await sha256Hex(clientIp(request))}:${today()}`, 5))) return generic;
  const user = await env.DB.prepare("SELECT u.id AS id, c.name AS company FROM users u JOIN companies c ON c.id = u.company_id WHERE u.email = ?").bind(email).first<{ id: number; company: string }>();
  if (!user) return generic; // the same answer either way, so nobody can test which emails have accounts
  const req: RecoveryReq = { id: randomToken().slice(0, 12), userId: user.id, email, company: user.company, note: String(b?.note ?? "").slice(0, 500), at: new Date().toISOString(), status: "new", log: [{ at: new Date().toISOString(), by: "visitor", what: "asked for help" }] };
  const r = await updateBlob(env, LIST, cleanList, (cur) => {
    if (cur.items.some((x) => x.email === email && (x.status === "new" || x.status === "checked"))) return { error: "open" };
    return { value: { items: [req, ...cur.items].slice(0, 100) } };
  });
  if (r.ok) {
    const to = await adminEmails(env);
    for (const a of to) await sendLeadEmail(env, a, `Locked-out request: ${user.company}`, `${user.company} (${email}) asked for help getting in.\n\nOpen https://paintersmax.app/access-admin, call the phone on file, and mark it checked. A different person then approves.\n\n${MASTER_NOTE}`).catch(() => "skipped");
  }
  return generic;
}

// ---------------------------------------------------------------- demo claim
export interface Claim {
  companyId: number;
  email: string;
  phone: string;
  createdAt: string;
  expiresAt: string;
  codeHash: string;
  codeAt: number;
  sentAt: number;
  wrong: number;
  lockedUntil: number;
  tokenHash: string;
}
const cleanClaim = (raw: unknown): Claim | null => {
  const c = raw as any;
  if (!c || !Number.isInteger(c.companyId) || typeof c.email !== "string") return null;
  return { companyId: c.companyId, email: c.email, phone: String(c.phone ?? "").slice(0, 40), createdAt: String(c.createdAt ?? ""), expiresAt: String(c.expiresAt ?? ""), codeHash: String(c.codeHash ?? ""), codeAt: Number(c.codeAt) || 0, sentAt: Number(c.sentAt) || 0, wrong: Number(c.wrong) || 0, lockedUntil: Number(c.lockedUntil) || 0, tokenHash: String(c.tokenHash ?? "") };
};
const CLAIM_DAYS = 30;
export const CODE_MINUTES = 10;
export const MAX_WRONG = 5;
const maskEmail = (e: string) => e.replace(/^(.).*(@.*)$/, "$1•••$2");
const sixDigits = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
const codeHash = (companyId: number, code: string) => sha256Hex(`claim:${companyId}:${code}`);

async function claimByToken(env: Env, t: unknown): Promise<Claim | null> {
  if (typeof t !== "string" || !/^[0-9a-f]{64}$/.test(t)) return null;
  const idx = await readBlob(env, `claimtok:${await sha256Hex(t)}`, (r) => ({ companyId: Number.isInteger((r as any)?.companyId) ? (r as any).companyId : 0 }));
  if (!idx.companyId) return null;
  return readBlob(env, `claim:${idx.companyId}`, cleanClaim);
}

/** Pure check of a typed code against a claim. Returns the new state of the claim and what to tell the person. */
export function checkCode(c: Claim, typedHash: string, now: number): { next: Claim; result: "ok" | "wrong" | "locked" | "expired" | "no_code" } {
  if (Date.parse(c.expiresAt) < now) return { next: c, result: "expired" };
  if (c.lockedUntil > now) return { next: c, result: "locked" };
  if (!c.codeHash || now - c.codeAt > CODE_MINUTES * 60_000) return { next: c, result: "no_code" };
  if (typedHash === c.codeHash) return { next: { ...c, wrong: 0 }, result: "ok" };
  const wrong = c.wrong + 1;
  return { next: { ...c, wrong, lockedUntil: wrong >= MAX_WRONG ? now + 24 * 3_600_000 : c.lockedUntil }, result: wrong >= MAX_WRONG ? "locked" : "wrong" };
}

async function claimPublic(request: Request, env: Env, path: string): Promise<Response> {
  let b: any = {};
  try {
    b = await request.json();
  } catch {}
  const c = await claimByToken(env, b?.t);
  if (!c) return json({ error: "This claim link is not valid. Ask Agent Flow for a new one." }, 404);
  const company = await env.DB.prepare("SELECT name FROM companies WHERE id = ?").bind(c.companyId).first<{ name: string }>();
  const now = Date.now();
  if (Date.parse(c.expiresAt) < now) return json({ error: "This claim link has expired.", state: "expired" }, 410);
  if (path === "/api/claim/info") return json({ company: company?.name ?? "", email: maskEmail(c.email), locked: c.lockedUntil > now });
  if (path === "/api/claim/send") {
    if (c.lockedUntil > now) return json({ error: "Too many wrong codes. Try again tomorrow, or ask Agent Flow for help.", state: "locked" }, 429);
    if (now - c.sentAt < 60_000) return json({ error: "A code was just sent. Wait a minute before asking again." }, 429);
    if (!(await dbStore(env).take(`claim:send:${c.companyId}:${today()}`, 5))) return json({ error: "Too many codes today. Try again tomorrow." }, 429);
    const code = sixDigits();
    await writeBlob(env, `claim:${c.companyId}`, { ...c, codeHash: await codeHash(c.companyId, code), codeAt: now, sentAt: now });
    await sendLeadEmail(env, c.email, "Your PaintersMax claim code", `Your code to claim ${company?.name ?? "your site"} is ${code}.\n\nIt works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email and nothing happens.\n\nPaintersMax`);
    return json({ ok: true });
  }
  if (path === "/api/claim/verify") {
    const typed = String(b?.code ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(typed)) return json({ error: "Type the 6 digits." }, 400);
    const out = checkCode(c, await codeHash(c.companyId, typed), now);
    if (out.next !== c) await writeBlob(env, `claim:${c.companyId}`, out.next);
    if (out.result === "locked") return json({ error: "Too many wrong codes. This link is locked for 24 hours. Agent Flow can help sooner.", state: "locked" }, 429);
    if (out.result === "no_code") return json({ error: "That code expired. Ask for a new one." }, 400);
    if (out.result === "wrong") return json({ error: `That code is not right. ${MAX_WRONG - out.next.wrong} tries left.` }, 400);
    if (out.result !== "ok") return json({ error: "This claim link has expired." }, 410);
    // Right code: the business email becomes the owner login of this site.
    const has = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE company_id = ?").bind(c.companyId).first<{ n: number }>();
    const taken = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(c.email).first();
    if ((has?.n ?? 0) > 0 || taken) return json({ error: "This site is already claimed, or that email already has an account. Ask Agent Flow for help." }, 409);
    await env.DB.prepare("INSERT INTO users (company_id, email, role) VALUES (?, ?, 'owner')").bind(c.companyId, c.email).run();
    const u = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(c.email).first<{ id: number }>();
    if (!u) return json({ error: "Something went wrong." }, 500);
    await env.DB.prepare("DELETE FROM app_settings WHERE key IN (?, ?)").bind(`claim:${c.companyId}`, `claimtok:${c.tokenHash}`).run();
    const session = await startSession(env, u.id, true, request, "email");
    return json({ ok: true, next: "/dashboard" }, 200, { "set-cookie": session.cookie });
  }
  return json({ error: "Not found." }, 404);
}

// ---------------------------------------------------------------- admin
async function companyPhone(env: Env, companyId: number): Promise<string> {
  const r = await env.DB.prepare("SELECT data FROM company_profiles WHERE company_id = ?").bind(companyId).first<{ data: string }>().catch(() => null);
  try {
    return String(JSON.parse(r?.data ?? "{}")?.company?.phone ?? "");
  } catch {
    return "";
  }
}

async function adminAccess(request: Request, env: Env): Promise<Response> {
  const actor = await adminActor(env, request);
  if (!actor || !can(actor.role, "security", "see")) return json({ error: "Not found." }, 404);
  const canChange = can(actor.role, "security", "change");
  if (request.method === "GET") {
    const list = await readBlob(env, LIST, cleanList);
    const requests = [];
    for (const r of list.items) requests.push({ ...r, phone: await companyPhone(env, (await env.DB.prepare("SELECT company_id AS c FROM users WHERE id = ?").bind(r.userId).first<{ c: number }>())?.c ?? 0) });
    const claims = (await blobsWithPrefix(env, "claim:", 200)).map((x) => cleanClaim(x.value)).filter((c): c is Claim => !!c);
    const out = [];
    for (const c of claims) out.push({ companyId: c.companyId, company: (await env.DB.prepare("SELECT name FROM companies WHERE id = ?").bind(c.companyId).first<{ name: string }>())?.name ?? "", email: c.email, phone: c.phone, expiresAt: c.expiresAt, locked: c.lockedUntil > Date.now(), wrong: c.wrong });
    return json({ me: { email: actor.email, god: !!actor.god, role: actor.role, canChange }, requests, claims: out });
  }
  if (request.method !== "POST" || !canChange) return json({ error: "Not allowed." }, 403);
  let b: any = {};
  try {
    b = await request.json();
  } catch {}
  const action = String(b?.action ?? "");
  if (["check", "approve", "deny"].includes(action)) return recoveryAct(env, actor, request, action, String(b?.id ?? ""), String(b?.note ?? "").slice(0, 300));
  if (action === "claim_create") {
    const companyId = Number(b?.companyId);
    const email = okEmail(b?.email);
    if (!Number.isInteger(companyId) || !email) return json({ error: "Pick a site and type the business email." }, 400);
    const co = await env.DB.prepare("SELECT id FROM companies WHERE id = ?").bind(companyId).first();
    const users = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE company_id = ?").bind(companyId).first<{ n: number }>();
    if (!co || (users?.n ?? 0) > 0) return json({ error: "Only a site with no owner yet can be claimed." }, 400);
    if (await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first()) return json({ error: "That email already has an account." }, 400);
    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const claim: Claim = { companyId, email, phone: String(b?.phone ?? "").slice(0, 40), createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + CLAIM_DAYS * 86_400_000).toISOString(), codeHash: "", codeAt: 0, sentAt: 0, wrong: 0, lockedUntil: 0, tokenHash };
    await writeBlob(env, `claim:${companyId}`, claim);
    await writeBlob(env, `claimtok:${tokenHash}`, { companyId });
    await logAudit(env, actor, "claim_create", { companyId, detail: { email } });
    return json({ ok: true, link: `https://paintersmax.app/claim?c=${token}` });
  }
  if (action === "claim_code") {
    const companyId = Number(b?.companyId);
    const c = Number.isInteger(companyId) ? await readBlob(env, `claim:${companyId}`, cleanClaim) : null;
    if (!c) return json({ error: "No claim for that site." }, 404);
    const code = sixDigits();
    await writeBlob(env, `claim:${companyId}`, { ...c, codeHash: await codeHash(companyId, code), codeAt: Date.now(), wrong: 0, lockedUntil: 0 });
    await logAudit(env, actor, "claim_code_read_aloud", { companyId });
    return json({ ok: true, code, minutes: CODE_MINUTES });
  }
  return json({ error: "Unknown action." }, 400);
}

async function recoveryAct(env: Env, actor: AdminActor, request: Request, action: string, id: string, note: string): Promise<Response> {
  let mail: string | null = null;
  const r = await updateBlob(env, LIST, cleanList, (cur) => {
    const req = cur.items.find((x) => x.id === id);
    if (!req) return { error: "Request not found." };
    const block = recoveryStep(req, action, { email: actor.email, god: !!actor.god, role: actor.role });
    if (block) return { error: block };
    const at = new Date().toISOString();
    const upd: RecoveryReq = { ...req, log: [...req.log, { at, by: actor.email, what: action + (note ? `: ${note}` : "") }] };
    if (action === "check") { upd.status = "checked"; upd.checkedBy = actor.email; upd.checkNote = note; }
    if (action === "deny") { upd.status = "denied"; upd.decidedBy = actor.email; }
    if (action === "approve") { upd.status = "approved"; upd.decidedBy = actor.email; mail = req.email; }
    return { value: { items: cur.items.map((x) => (x.id === id ? upd : x)) } };
  });
  if (!r.ok) return json({ error: r.error }, 400);
  await logAudit(env, actor, `recovery_${action}`, { detail: { id } });
  // The link goes only to the email already on the account.
  if (mail) await requestLoginLink(env, new URL(request.url).origin, mail, {}).catch(() => undefined);
  return json({ ok: true });
}

export async function handleAccess(request: Request, env: Env): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path === "/api/recovery/request" && request.method === "POST") return recoveryRequest(request, env);
  if (path.startsWith("/api/claim/") && request.method === "POST") return claimPublic(request, env, path);
  if (path === "/api/admin/access") return adminAccess(request, env);
  return json({ error: "Not found." }, 404);
}
