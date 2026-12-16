import { readLive } from "./quotelive.ts";
import { listAudit } from "./adminroles.ts";
import type { Env } from "./types.ts";

/**
 * "What happened on the platform" (Rogelio 12/15/2026: "RECORD WHAT HAPPENED ON OUR PLATFORM. KEEP TABS.
 * GIVE REPORTS OF WHAT YOU SEE AND WHAT HAPPENS.").
 *
 * One page in master admin that puts every record the app already keeps on one line per day: sign-ups, sign-ins,
 * leads, jobs, estimates, files, AI calls, media added or turned away, estimate-form visits, feedback and admin
 * actions. It only reads what is already stored, so there is no migration and nothing new is collected.
 * No customer names, emails, phones or photos appear here: counts, company names and admin actions only.
 */

export interface DayRow {
  day: string;
  signups: number; signins: number; leads: number; jobs: number; estimates: number;
  files: number; aiCalls: number; mediaOk: number; mediaBlocked: number;
  formVisits: number; formSent: number; feedback: number; adminActions: number;
}
const BLANK = (day: string): DayRow => ({ day, signups: 0, signins: 0, leads: 0, jobs: 0, estimates: 0, files: 0, aiCalls: 0, mediaOk: 0, mediaBlocked: 0, formVisits: 0, formSent: 0, feedback: 0, adminActions: 0 });

const dayList = (days: number, today: string): string[] => {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(end - i * 86400000).toISOString().slice(0, 10));
};

/** Counts rows per day from one table's created_at. Every table below stores created_at as text starting YYYY-MM-DD. */
async function perDay(env: Env, sql: string, from: string): Promise<Map<string, number>> {
  const r = await env.DB.prepare(sql).bind(from).all<{ day: string; n: number }>();
  return new Map((r.results ?? []).map((x) => [x.day, x.n]));
}

export async function platformReport(env: Env, days: number, today: string) {
  const n = Math.min(30, Math.max(1, Math.round(days) || 7));
  const list = dayList(n, today);
  const from = list[list.length - 1];
  const rows = new Map(list.map((d) => [d, BLANK(d)]));

  const [signups, signins, leads, jobs, estimates, files] = await Promise.all([
    perDay(env, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM companies WHERE substr(created_at,1,10) >= ? GROUP BY day", from),
    perDay(env, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM sessions WHERE substr(created_at,1,10) >= ? GROUP BY day", from),
    perDay(env, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM leads WHERE substr(created_at,1,10) >= ? GROUP BY day", from),
    perDay(env, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM jobs WHERE substr(created_at,1,10) >= ? GROUP BY day", from),
    perDay(env, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM quotes WHERE substr(created_at,1,10) >= ? GROUP BY day", from),
    perDay(env, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM job_files WHERE substr(created_at,1,10) >= ? GROUP BY day", from),
  ]);
  for (const d of list) {
    const r = rows.get(d)!;
    r.signups = signups.get(d) ?? 0; r.signins = signins.get(d) ?? 0; r.leads = leads.get(d) ?? 0;
    r.jobs = jobs.get(d) ?? 0; r.estimates = estimates.get(d) ?? 0; r.files = files.get(d) ?? 0;
  }

  // Daily counters: AI calls, media added or turned away, feedback sent.
  const counters = (await env.DB.prepare(
    "SELECT period AS day, feature, SUM(count) AS n FROM usage_counters WHERE period >= ? AND length(period) = 10 AND (feature LIKE 'ailog:%' OR feature LIKE 'media:%' OR feature = 'feedback:sent') GROUP BY day, feature",
  ).bind(from).all<{ day: string; feature: string; n: number }>()).results ?? [];
  for (const c of counters) {
    const r = rows.get(c.day);
    if (!r) continue;
    if (c.feature.startsWith("ailog:") && c.feature.endsWith(":n")) r.aiCalls += c.n;
    else if (c.feature.startsWith("media:") && c.feature.endsWith(":ok")) r.mediaOk += c.n;
    else if (c.feature.startsWith("media:") && c.feature.endsWith(":blocked")) r.mediaBlocked += c.n;
    else if (c.feature === "feedback:sent") r.feedback += c.n;
  }

  // Estimate-form visits (the live list keeps no personal details).
  for (const s of await readLive(env)) {
    const r = rows.get(String(s.start).slice(0, 10));
    if (!r) continue;
    r.formVisits += 1;
    if (s.end === "sent") r.formSent += 1;
  }

  // Admin actions, newest first, and the count per day.
  const audit = await listAudit(env, { limit: 300 });
  const recent = audit.filter((a) => String(a.at ?? "").slice(0, 10) >= from);
  for (const a of recent) {
    const r = rows.get(String(a.at).slice(0, 10));
    if (r) r.adminActions += 1;
  }

  // Which companies did something in the window (counts only).
  const active = (await env.DB.prepare(
    `SELECT c.name AS name, c.slug AS slug, c.plan AS plan,
       (SELECT COUNT(*) FROM leads l WHERE l.company_id = c.id AND substr(l.created_at,1,10) >= ?1) AS leads,
       (SELECT COUNT(*) FROM jobs j WHERE j.company_id = c.id AND substr(j.created_at,1,10) >= ?1) AS jobs,
       (SELECT COUNT(*) FROM quotes q WHERE q.company_id = c.id AND substr(q.created_at,1,10) >= ?1) AS estimates,
       (SELECT COUNT(*) FROM job_files f WHERE f.company_id = c.id AND substr(f.created_at,1,10) >= ?1) AS files
     FROM companies c ORDER BY c.name LIMIT 500`,
  ).bind(from).all<{ name: string; slug: string; plan: string; leads: number; jobs: number; estimates: number; files: number }>()).results ?? [];
  const companies = active.map((c) => ({ ...c, total: c.leads + c.jobs + c.estimates + c.files }))
    .filter((c) => c.total > 0).sort((a, b) => b.total - a.total).slice(0, 50);

  const totals = list.reduce((t, d) => {
    const r = rows.get(d)!;
    for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += r[k] as number;
    return t;
  }, { signups: 0, signins: 0, leads: 0, jobs: 0, estimates: 0, files: 0, aiCalls: 0, mediaOk: 0, mediaBlocked: 0, formVisits: 0, formSent: 0, feedback: 0, adminActions: 0 });

  return {
    today, days: n, from,
    rows: list.map((d) => rows.get(d)!),
    totals,
    headlines: headlines(rows.get(list[0])!, totals, n),
    companies,
    audit: recent.slice(0, 25).map((a) => ({ at: a.at, by: a.by, action: a.action, companyId: a.companyId ?? null })),
  };
}

/** Plain sentences about today, so the page reads like a report and not only a table. */
export function headlines(t: DayRow, totals: { leads: number; signups: number; mediaBlocked: number; aiCalls: number }, days: number): string[] {
  const out: string[] = [];
  const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  out.push(t.signins ? `${s(t.signins, "sign-in", "sign-ins")} today.` : "Nobody has signed in today yet.");
  if (t.signups) out.push(`${s(t.signups, "new company", "new companies")} signed up today.`);
  out.push(t.leads ? `${s(t.leads, "new lead", "new leads")} came in today.` : "No new leads today.");
  if (t.estimates) out.push(`${s(t.estimates, "estimate was", "estimates were")} made today.`);
  if (t.formVisits) out.push(`${s(t.formVisits, "visitor", "visitors")} opened an estimate form today, ${t.formSent} sent it.`);
  if (t.aiCalls) out.push(`${s(t.aiCalls, "AI call", "AI calls")} today. Check Admin > Health > AI health for the cost.`);
  if (t.mediaOk || t.mediaBlocked) out.push(`${s(t.mediaOk, "picture, GIF or video was", "pictures, GIFs or videos were")} added today, and ${t.mediaBlocked} were turned away on the Free plan.`);
  if (t.feedback) out.push(`${s(t.feedback, "person", "people")} sent feedback today.`);
  if (t.adminActions) out.push(`${s(t.adminActions, "admin change", "admin changes")} today. The full list is in Admin > Settings > Team and audit log.`);
  out.push(`Over ${days} days: ${totals.leads} leads, ${totals.signups} sign-ups, ${totals.aiCalls} AI calls, ${totals.mediaBlocked} media uploads turned away.`);
  return out;
}
