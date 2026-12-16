import { getSessionUser } from "./auth.ts";
import { todayLocal } from "./dates.ts";
import { SUPPORT_ADDRESS } from "./email.ts";
import { blobsWithPrefix, isDate, newId, readBlob, str, updateBlob, writeBlob } from "./kv.ts";
import { CAP_KEY, readCap, takeSlot, TEST_FLAG, useSlot } from "./mailcalm.ts";
import { allSubs, DOOR_LABELS, isDoor, loadDoor, loadSub, subState, type Door, type SubRow } from "./subscriptions.ts";
import type { Env } from "./types.ts";

/**
 * Broadcasts (Rogelio, 12/15/2026): one message from PaintersMax to a group of clients, as a notice on their Home screen,
 * an email, or both. Only master admins and God Mode see this area.
 *
 * Nothing leaves by accident:
 *  - A draft reaches nobody. "Send test to me" emails only the admin who clicks it.
 *  - Real emails stay blocked until God Mode switches broadcast emails on.
 *  - Sending needs the number of clients typed back as a confirmation.
 *  - Never emailed: clients marked "Do not contact", clients who unsubscribed, cancelled or refunded clients,
 *    and companies flagged "Test account" (unless the audience is "Test accounts only", made for trying a broadcast safely).
 *  - Calm emails (D65): a broadcast email uses that inbox's one non-urgent email of the day. An inbox that already had one
 *    today waits; "Continue sending" the next day reaches it.
 *  - Sending runs in small batches and records who was handled, so a second click never sends twice.
 *
 * One language per email: each client gets the email in the language saved on their account (Spanish when it was written).
 * Every email ends with the fixed footer below: who it is for, a one-click unsubscribe link and the PO box.
 *
 * Stored in app_settings: bc:<id> (the broadcast), bcs:<id> (who was handled), bcsettings (the email switch),
 * bcun:<companyId> (that client's unsubscribe token and whether they opted out). No database change.
 */

export const SITE = "https://paintersmax.app";
export const MAILING_ADDRESS = "PO BOX 1077, TYLER TX 75701";
const FROM = "PaintersMax <news@mail.paintersmax.app>";

export const FOOTER = {
  en: `You get this email because {business} has a PaintersMax account. To stop these announcement emails, open: {unsubscribe}\nYou will still get emails about your account, such as sign-in links and receipts.\n\nPaintersMax, ${MAILING_ADDRESS}, ${SUPPORT_ADDRESS}`,
  es: `Recibe este correo porque {business} tiene una cuenta de PaintersMax. Para dejar de recibir estos anuncios, abra: {unsubscribe}\nSeguirá recibiendo correos sobre su cuenta, como enlaces de acceso y recibos.\n\nPaintersMax, ${MAILING_ADDRESS}, ${SUPPORT_ADDRESS}`,
} as const;

export const WHO = ["all", "free", "paid", "due", "missed", "test"] as const;
export type Who = (typeof WHO)[number];
export const WHO_LABELS: Record<Who, string> = {
  all: "Everyone with an account",
  free: "Free accounts",
  paid: `Paid clients (${DOOR_LABELS.launch}, ${DOOR_LABELS.grow}, ${DOOR_LABELS.signature})`,
  due: "Renewal due in the next 60 days",
  missed: "Missed renewal",
  test: "Test accounts only (to try it safely)",
};

export interface Broadcast {
  id: string;
  title: string; // for the team only
  subject: string;
  subjectEs: string;
  body: string;
  bodyEs: string;
  who: Who;
  doors: Door[]; // empty = every plan
  email: boolean;
  banner: boolean;
  bannerUntil: string; // YYYY-MM-DD, the last day the Home notice shows
  status: "draft" | "sending" | "sent";
  createdBy: string;
  createdOn: string;
  sentBy: string;
  sentOn: string;
  audienceAtSend: number;
}

export interface Progress {
  claimed: number[]; // companies being or already handled
  emailed: number[];
  failed: number[];
}

export interface BroadcastSettings {
  emailsOn: boolean;
  setBy: string;
  setOn: string;
}

const MAX_BROADCASTS = 200;
export const BATCH = 20;
const GAP_MS = 600; // the email service allows about two a second
export const bcKey = (id: string) => `bc:${id}`;
const progressKey = (id: string) => `bcs:${id}`;
export const SETTINGS_KEY = "bcsettings";
const unKey = (c: number) => `bcun:${c}`;

export function readBroadcast(raw: unknown): Broadcast | null {
  const r = raw as any;
  const id = str(r?.id, 24);
  if (!/^[a-z0-9]{6,24}$/.test(id)) return null;
  return {
    id,
    title: str(r.title, 100),
    subject: str(r.subject, 120),
    subjectEs: str(r.subjectEs, 120),
    body: str(r.body, 4000),
    bodyEs: str(r.bodyEs, 4000),
    who: (WHO as readonly string[]).includes(r.who) ? r.who : "all",
    doors: Array.isArray(r.doors) ? [...new Set((r.doors as unknown[]).filter(isDoor))] : [],
    email: r.email === true,
    banner: r.banner === true,
    bannerUntil: isDate(r.bannerUntil) ? r.bannerUntil : "",
    status: r.status === "sent" || r.status === "sending" ? r.status : "draft",
    createdBy: str(r.createdBy, 200),
    createdOn: isDate(r.createdOn) ? r.createdOn : "",
    sentBy: str(r.sentBy, 200),
    sentOn: str(r.sentOn, 30),
    audienceAtSend: Number.isInteger(r.audienceAtSend) ? r.audienceAtSend : 0,
  };
}

const ids = (v: unknown): number[] => (Array.isArray(v) ? [...new Set((v as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0))] : []);
export const readProgress = (raw: unknown): Progress => ({ claimed: ids((raw as any)?.claimed), emailed: ids((raw as any)?.emailed), failed: ids((raw as any)?.failed) });
export const readSettings = (raw: unknown): BroadcastSettings => ({ emailsOn: (raw as any)?.emailsOn === true, setBy: str((raw as any)?.setBy, 200), setOn: str((raw as any)?.setOn, 30) });

export const loadSettings = (env: Env) => readBlob(env, SETTINGS_KEY, readSettings);
export const loadProgress = (env: Env, id: string) => readBlob(env, progressKey(id), readProgress);
export async function loadBroadcasts(env: Env): Promise<Broadcast[]> {
  const rows = await blobsWithPrefix(env, "bc:", 1000);
  return rows
    .map((r) => readBroadcast(r.value))
    .filter((b): b is Broadcast => !!b)
    .sort((a, b) => (a.createdOn < b.createdOn ? 1 : a.createdOn > b.createdOn ? -1 : a.id < b.id ? 1 : -1));
}

// ---------------------------------------------------------------- unsubscribe

export interface Unsub {
  token: string;
  optedOut: boolean;
  on: string;
}
const readUnsub = (raw: unknown): Unsub => ({
  token: /^[a-f0-9]{32}$/.test(str((raw as any)?.token, 40)) ? (raw as any).token : "",
  optedOut: (raw as any)?.optedOut === true,
  on: str((raw as any)?.on, 30),
});
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** A client's own unsubscribe token, made the first time it is needed and kept after that. */
export async function unsubToken(env: Env, companyId: number): Promise<string> {
  const r = await updateBlob(env, unKey(companyId), readUnsub, (cur) => (cur.token ? { value: cur } : { value: { ...cur, token: randomToken() } }));
  return r.ok ? r.value.token : "";
}
export const unsubLink = (companyId: number, token: string, lang: Lang = "en") => `${SITE}/unsubscribe?c=${companyId}&t=${token}${lang === "es" ? "&lang=es" : ""}`;
const unsubApi = (companyId: number, token: string) => `${SITE}/api/unsubscribe?c=${companyId}&t=${token}`;

async function optedOutIds(env: Env): Promise<Set<number>> {
  const out = new Set<number>();
  for (const r of await blobsWithPrefix(env, "bcun:", 10000)) if ((r.value as any)?.optedOut === true) out.add(Number(r.key.slice(5)));
  return out;
}

/** Looks up a link. Returns the business name for a valid link, so the page can say whose account it is. */
export async function unsubLookup(env: Env, c: unknown, t: unknown): Promise<{ name: string; optedOut: boolean } | null> {
  const id = Number(c);
  const token = str(t, 40);
  if (!Number.isInteger(id) || id < 1 || !/^[a-f0-9]{32}$/.test(token)) return null;
  const u = await readBlob(env, unKey(id), readUnsub);
  if (!u.token || u.token !== token) return null;
  const co = await env.DB.prepare("SELECT name FROM companies WHERE id = ?").bind(id).first<{ name: string }>();
  return co ? { name: co.name, optedOut: u.optedOut } : null;
}

/** Opts the client out (or back in) of broadcast emails. They still get account emails such as sign-in links and receipts. */
export async function unsubSet(env: Env, c: unknown, t: unknown, out: boolean): Promise<{ ok: true; name: string } | { ok: false }> {
  const found = await unsubLookup(env, c, t);
  if (!found) return { ok: false };
  await updateBlob(env, unKey(Number(c)), readUnsub, (cur) => ({ value: { ...cur, optedOut: out, on: new Date().toISOString() } }));
  return { ok: true, name: found.name };
}

// ---------------------------------------------------------------- who is in the audience

/** Whether one client (by plan, state and test flag) is in an audience. Cancelled and refunded clients never are. */
export function inAudience(b: Pick<Broadcast, "who" | "doors">, door: Door, state: string, isTest = false): boolean {
  if (state === "cancelled" || state === "refunded") return false;
  if (b.doors.length && !b.doors.includes(door)) return false;
  switch (b.who) {
    case "free": return door === "free";
    case "paid": return door !== "free";
    case "due": return state === "due_60" || state === "due_30";
    case "missed": return state === "missed";
    case "test": return isTest;
    default: return true;
  }
}

/** Company ids that carry an admin flag ("do_not_contact", "test_account"). One key-range read. */
async function flagged(env: Env): Promise<{ noContact: Set<number>; test: Set<number> }> {
  const noContact = new Set<number>();
  const test = new Set<number>();
  for (const r of await blobsWithPrefix(env, "admnote:", 10000)) {
    const flags = (r.value as any)?.flags;
    if (!Array.isArray(flags)) continue;
    const id = Number(r.key.slice(8));
    if (flags.includes("do_not_contact")) noContact.add(id);
    if (flags.includes(TEST_FLAG)) test.add(id);
  }
  return { noContact, test };
}

/** Pure: splits the clients in an audience into who gets the email and why the others are left out. */
export function pickRecipients(
  subs: SubRow[],
  b: Pick<Broadcast, "who" | "doors">,
  f: { noContact: Set<number>; test: Set<number>; unsub: Set<number> },
) {
  const inside = subs.filter((s) => s.slug !== "paintersmax-master" && inAudience(b, s.door, s.state, f.test.has(s.companyId)));
  // Test accounts never get a real broadcast email, except in the "Test accounts only" audience.
  const testOut = (s: SubRow) => b.who !== "test" && f.test.has(s.companyId);
  return {
    rows: inside.filter((s) => s.email && !f.noContact.has(s.companyId) && !f.unsub.has(s.companyId) && !testOut(s)),
    inside: inside.length,
    skipped: {
      noContact: inside.filter((s) => f.noContact.has(s.companyId)).length,
      unsubscribed: inside.filter((s) => f.unsub.has(s.companyId)).length,
      test: inside.filter(testOut).length,
      noEmail: inside.filter((s) => !s.email).length,
    },
  };
}

/** The clients a broadcast email would reach: one per company (the first login), with an email, never the PaintersMax company itself. */
export async function audienceRows(env: Env, b: Pick<Broadcast, "who" | "doors">, today: string) {
  const [subs, f, unsub] = await Promise.all([allSubs(env, today), flagged(env), optedOutIds(env)]);
  return pickRecipients(subs, b, { ...f, unsub });
}

// ---------------------------------------------------------------- drafts

export async function saveBroadcast(env: Env, b: any, by: string, today: string) {
  const id = str(b?.id, 24);
  const list = await loadBroadcasts(env);
  const cur = id ? list.find((x) => x.id === id) : undefined;
  if (id && !cur) return { ok: false as const, error: "Broadcast not found." };
  if (cur && cur.status !== "draft") return { ok: false as const, error: "A broadcast that was sent cannot be changed." };
  if (!cur && list.length >= MAX_BROADCASTS) return { ok: false as const, error: "Too many broadcasts. Delete old drafts." };
  const next = readBroadcast({
    ...(cur ?? { id: newId().slice(0, 12), createdBy: by, createdOn: today }),
    title: b.title, subject: b.subject, subjectEs: b.subjectEs, body: b.body, bodyEs: b.bodyEs, who: b.who, doors: b.doors,
    email: b.email === true, banner: b.banner === true, bannerUntil: b.bannerUntil,
  });
  const err = draftProblem(next, today);
  if (err || !next) return { ok: false as const, error: err || "Broadcast not found." };
  await writeBlob(env, bcKey(next.id), next);
  return { ok: true as const, broadcast: next };
}

/** Pure: what is missing from a draft before it can be saved ("" when it is fine). */
export function draftProblem(next: Broadcast | null, today: string): string {
  if (!next || !next.title) return "Give the broadcast a name for the team.";
  if (!next.email && !next.banner) return "Choose email, a Home screen notice, or both.";
  if (!next.subject || !next.body) return "Write the subject and the message in English.";
  if (!!next.subjectEs !== !!next.bodyEs) return "For Spanish, write both the subject and the message, or leave both empty.";
  if (next.banner && !next.bannerUntil) return "Choose the last day the Home screen notice shows.";
  if (next.banner && next.bannerUntil < today) return "The last day cannot be in the past.";
  return "";
}

export async function deleteBroadcast(env: Env, id: unknown) {
  const key = bcKey(str(id, 24));
  const cur = readBroadcast(await readBlob(env, key, (r) => r));
  if (!cur) return { ok: false as const, error: "Broadcast not found." };
  if (cur.status !== "draft") return { ok: false as const, error: "A broadcast that was sent is kept for the record." };
  await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(key).run();
  return { ok: true as const, broadcast: cur };
}

/** Turns real broadcast emails on or off. admincp.ts lets only God Mode call this. */
export async function saveSettings(env: Env, b: any, by: string, today: string) {
  const r = await updateBlob(env, SETTINGS_KEY, readSettings, () => ({ value: { emailsOn: b?.emailsOn === true, setBy: by, setOn: today } }));
  return r.ok ? { ok: true as const, settings: r.value } : { ok: false as const, error: r.error };
}

/** Ends the Home screen notice of a sent broadcast today (it stops showing from tomorrow). */
export async function endNotice(env: Env, id: unknown, today: string) {
  const r = await updateBlob(env, bcKey(str(id, 24)), (raw) => readBroadcast(raw), (cur) => {
    if (!cur) return { error: "Broadcast not found." };
    if (cur.status === "draft") return { error: "A draft is not showing to anyone yet." };
    if (!cur.banner) return { error: "This broadcast has no Home screen notice." };
    return { value: { ...cur, banner: false, bannerUntil: today } };
  });
  return r.ok && r.value ? { ok: true as const, broadcast: r.value } : { ok: false as const, error: r.ok ? "Broadcast not found." : r.error };
}

// ---------------------------------------------------------------- email text

export type Lang = "en" | "es";

/** The footer for one client: their business name and their own unsubscribe link. */
export const fillFooter = (lang: Lang, business: string, link: string) => FOOTER[lang].replaceAll("{business}", business).replaceAll("{unsubscribe}", link);

/** Which language a client gets: Spanish only when they chose Spanish and the Spanish text was written. One language per email. */
export const emailLang = (b: Pick<Broadcast, "subjectEs" | "bodyEs">, clientLang: Lang): Lang => (clientLang === "es" && b.subjectEs && b.bodyEs ? "es" : "en");

export function emailParts(b: Pick<Broadcast, "subject" | "subjectEs" | "body" | "bodyEs">, lang: Lang, footer: string): { subject: string; text: string } {
  const es = lang === "es";
  return { subject: es ? b.subjectEs : b.subject, text: `${es ? b.bodyEs : b.body}\n\n--\n${footer}` };
}

/** Sends one broadcast email through Resend, with the one-click unsubscribe headers mail apps look for. */
async function sendOne(env: Env, to: string, subject: string, text: string, listUnsub?: string): Promise<"sent" | "skipped"> {
  if (!env.RESEND_API_KEY || !to) return "skipped";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: FROM,
      reply_to: SUPPORT_ADDRESS,
      to: [to],
      subject,
      text,
      ...(listUnsub ? { headers: { "List-Unsubscribe": `<${listUnsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
    }),
  }).catch(() => null);
  if (r && !r.ok) console.error("Resend broadcast failed", r.status);
  return r?.ok ? "sent" : "skipped";
}

/** Sends the broadcast to the admin only, in English and (when written) in Spanish. Works before emails are switched on. */
export async function sendTest(env: Env, id: unknown, to: string) {
  const bc = readBroadcast(await readBlob(env, bcKey(str(id, 24)), (r) => r));
  if (!bc) return { ok: false as const, error: "Broadcast not found." };
  if (!bc.email) return { ok: false as const, error: "This broadcast is a Home screen notice only. Turn on email to test the email." };
  const langs: Lang[] = bc.subjectEs && bc.bodyEs ? ["en", "es"] : ["en"];
  for (const lang of langs) {
    const p = emailParts(bc, lang, fillFooter(lang, "Your Business Name", `${SITE}/unsubscribe (test: each client gets their own link)`));
    const res = await sendOne(env, to, `[TEST] ${p.subject}`, p.text);
    if (res !== "sent") return { ok: false as const, error: "The test email was not sent (the email service is not set up here)." };
  }
  return { ok: true as const, count: langs.length };
}

// ---------------------------------------------------------------- sending

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Each company's saved app language (Settings > language), for one-language emails. */
async function companyLangs(env: Env): Promise<Map<number, Lang>> {
  const out = new Map<number, Lang>();
  const rows = await env.DB.prepare("SELECT company_id, data FROM company_profiles").all<{ company_id: number; data: string }>().catch(() => null);
  for (const r of rows?.results ?? []) {
    try {
      if (JSON.parse(r.data)?.language?.ui === "es") out.set(r.company_id, "es");
    } catch {
      /* a broken profile reads as English */
    }
  }
  return out;
}

/** Pure: which waiting clients can be emailed now (one non-urgent email per inbox per day, D65) and how many wait for tomorrow. */
export function nextBatch(waiting: SubRow[], cap: ReturnType<typeof readCap>, today: string, size = BATCH) {
  let c = cap;
  const now: SubRow[] = [];
  let tomorrow = 0;
  for (const r of waiting) {
    const t = takeSlot(c, r.email, today);
    if (!t.allowed) tomorrow++;
    else if (now.length < size) {
      now.push(r);
      c = t.next;
    }
  }
  return { now, tomorrow };
}

export type SendResult =
  | { ok: true; broadcast: Broadcast; remaining: number; sentNow: number; waitingTomorrow: number }
  | { ok: false; error: string };

/**
 * Sends the next batch. The first call needs `confirm` equal to the number of clients the email reaches (0 for a notice only);
 * it fixes the audience count and starts the Home screen notice. Later calls carry on until nobody is left.
 */
export async function sendBatch(env: Env, b: any, by: string, today: string): Promise<SendResult> {
  const id = str(b?.id, 24);
  const bc = readBroadcast(await readBlob(env, bcKey(id), (r) => r));
  if (!bc) return { ok: false, error: "Broadcast not found." };
  if (bc.status === "sent") return { ok: false, error: "This broadcast was already sent." };
  if (bc.email && !(await loadSettings(env)).emailsOn) return { ok: false, error: "Broadcast emails are switched off. Only God Mode can switch them on." };
  if (bc.banner && bc.bannerUntil < today) return { ok: false, error: "The last day of the Home screen notice is in the past. Change it first." };
  const { rows } = bc.email ? await audienceRows(env, bc, today) : { rows: [] as SubRow[] };
  if (bc.status === "draft") {
    if (bc.email && !rows.length) return { ok: false, error: "Nobody in this group can get the email." };
    if (Number(b?.confirm) !== rows.length) return { ok: false, error: `Type ${rows.length}, the number of clients this email reaches, to confirm.` };
    await writeBlob(env, bcKey(id), { ...bc, status: bc.email ? "sending" : "sent", sentBy: by, sentOn: new Date().toISOString(), audienceAtSend: rows.length });
    if (!bc.email) {
      const done = readBroadcast(await readBlob(env, bcKey(id), (r) => r)) ?? bc;
      return { ok: true, broadcast: done, remaining: 0, sentNow: 0, waitingTomorrow: 0 };
    }
  }
  const cur = readBroadcast(await readBlob(env, bcKey(id), (r) => r)) ?? bc;
  const langs = await companyLangs(env);
  let mine: SubRow[] = [];
  let waitingTomorrow = 0;
  // Claim the next batch before sending, so two clicks at once cannot email anyone twice.
  const cap = await readBlob(env, CAP_KEY, readCap);
  const claim = await updateBlob(env, progressKey(id), readProgress, (p) => {
    const pick = nextBatch(rows.filter((r) => !p.claimed.includes(r.companyId)), cap, today);
    mine = pick.now;
    waitingTomorrow = pick.tomorrow;
    return { value: { ...p, claimed: [...p.claimed, ...mine.map((r) => r.companyId)] } };
  });
  if (!claim.ok) return { ok: false, error: claim.error };
  const sent: number[] = [];
  const failed: number[] = [];
  for (const r of mine) {
    const token = await unsubToken(env, r.companyId);
    if (!token) {
      failed.push(r.companyId); // never send an email that has no working unsubscribe link
      continue;
    }
    const lang = emailLang(cur, langs.get(r.companyId) ?? "en");
    const p = emailParts(cur, lang, fillFooter(lang, r.name, unsubLink(r.companyId, token, lang)));
    const res = await sendOne(env, r.email, p.subject, p.text, unsubApi(r.companyId, token));
    if (res === "sent") {
      sent.push(r.companyId);
      await useSlot(env, r.email, today);
    } else failed.push(r.companyId);
    await sleep(GAP_MS);
  }
  const p = await updateBlob(env, progressKey(id), readProgress, (pr) => ({
    value: { ...pr, emailed: [...new Set([...pr.emailed, ...sent])], failed: [...new Set([...pr.failed, ...failed])] },
  }));
  const claimed = p.ok ? p.value.claimed : [];
  const remaining = rows.filter((r) => !claimed.includes(r.companyId)).length;
  if (remaining === 0) await writeBlob(env, bcKey(id), { ...cur, status: "sent" });
  const done = readBroadcast(await readBlob(env, bcKey(id), (r) => r)) ?? cur;
  return { ok: true, broadcast: done, remaining, sentNow: sent.length, waitingTomorrow };
}

export async function progressView(env: Env, id: string) {
  const p = await loadProgress(env, id);
  return { emailed: p.emailed.length, failed: p.failed.length };
}

// ---------------------------------------------------------------- the Home screen notice

/** Notices a signed-in company sees today: sent broadcasts whose notice has not ended and whose audience includes the company. */
export async function bannersFor(env: Env, companyId: number, plan: unknown, today: string) {
  const live = (await loadBroadcasts(env)).filter((b) => b.banner && b.status !== "draft" && b.bannerUntil >= today);
  if (!live.length) return [];
  const door = await loadDoor(env, companyId, plan);
  const state = subState(door, await loadSub(env, companyId), today).state;
  const isTest = live.some((b) => b.who === "test") ? (await flagged(env)).test.has(companyId) : false;
  return live
    .filter((b) => inAudience(b, door, state, isTest))
    .slice(0, 3)
    .map((b) => ({ id: b.id, subject: b.subject, subjectEs: b.subjectEs, body: b.body, bodyEs: b.bodyEs }));
}

// ---------------------------------------------------------------- client-facing routes

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/**
 * GET  /api/broadcasts                   (signed in) the Home screen notices for this client
 * GET  /api/unsubscribe?c=<id>&t=<token> (public) whose account the link is for, and whether it is already unsubscribed
 * POST /api/unsubscribe {c, t, undo?}    (public) unsubscribes (or, with undo, subscribes again). A link opened by a mail scanner
 *                                        only does a GET, so it never unsubscribes anyone by itself.
 * POST /api/unsubscribe?c=&t=            (mail apps' one-click unsubscribe button, form body "List-Unsubscribe=One-Click")
 */
export async function handleBroadcastsApi(request: Request, env: Env, pathname: string): Promise<Response> {
  if (pathname === "/api/broadcasts") {
    const user = await getSessionUser(env, request);
    if (!user) return json({ error: "Not signed in." }, 401);
    const co = await env.DB.prepare("SELECT plan FROM companies WHERE id = ?").bind(user.companyId).first<{ plan: string }>();
    return json({ banners: await bannersFor(env, user.companyId, co?.plan, todayLocal()) });
  }
  const u = new URL(request.url);
  if (request.method === "GET") {
    const f = await unsubLookup(env, u.searchParams.get("c"), u.searchParams.get("t"));
    return f ? json(f) : json({ error: "This link is not valid." }, 404);
  }
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  if (u.searchParams.get("c") && u.searchParams.get("t")) {
    const r = await unsubSet(env, u.searchParams.get("c"), u.searchParams.get("t"), true);
    return r.ok ? json({ ok: true }) : json({ error: "This link is not valid." }, 404);
  }
  let b: any;
  try {
    b = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const r = await unsubSet(env, b?.c, b?.t, b?.undo !== true);
  return r.ok ? json({ ok: true, name: r.name, optedOut: b?.undo !== true }) : json({ error: "This link is not valid." }, 404);
}
