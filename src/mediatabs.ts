import { dayKey } from "./usage.ts";
import type { Env } from "./types.ts";

/**
 * Media tabs (Rogelio 12/15/2026: "only paid members can add gif, images or video to their account, we keep tabs on that").
 * Every picture, GIF or video a company adds is counted per day, and so is every time the Free plan is turned away.
 * Counters live in usage_counters ("media:<kind>:<ok|blocked>" per company per day), so there is no database change.
 * Nothing the painter or customer uploaded is stored here, only counts.
 */

export const MEDIA_KINDS = ["profile_image", "job_photo", "studio_file"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const MEDIA_LABEL: Record<MediaKind, string> = { profile_image: "Profile and header pictures", job_photo: "Job photos and files", studio_file: "Media Studio pictures, GIFs, videos, sound" };
/** Kinds the Free plan may NOT add. Job photos stay open on Free: they are the records every plan keeps. */
export const PAID_ONLY: MediaKind[] = ["profile_image", "studio_file"];

/** Counts one upload or one refusal. Never throws: a logging problem must not break an upload. */
export async function recordMedia(env: Env, companyId: number, kind: MediaKind, outcome: "ok" | "blocked"): Promise<void> {
  try {
    await env.DB.prepare("INSERT INTO usage_counters (company_id, feature, period, count) VALUES (?, ?, ?, 1) ON CONFLICT(company_id, feature, period) DO UPDATE SET count = count + 1")
      .bind(companyId, `media:${kind}:${outcome}`, dayKey()).run();
  } catch { /* ignore */ }
}

export async function mediaReport(env: Env, days: number) {
  const n = Math.min(90, Math.max(1, Math.round(days) || 30));
  const from = new Date(Date.now() - (n - 1) * 86400000).toISOString().slice(0, 10);
  const rows = (await env.DB.prepare(
    "SELECT u.company_id AS id, c.name AS name, c.slug AS slug, c.plan AS plan, u.feature AS feature, u.period AS period, u.count AS n FROM usage_counters u JOIN companies c ON c.id = u.company_id WHERE u.feature LIKE 'media:%' AND u.period >= ? AND length(u.period) = 10",
  ).bind(from).all<{ id: number; name: string; slug: string; plan: string; feature: string; period: string; n: number }>()).results ?? [];
  const by = new Map<number, { id: number; name: string; slug: string; plan: string; ok: Record<string, number>; blocked: Record<string, number>; last: string }>();
  const daily = new Map<string, { ok: number; blocked: number }>();
  for (const r of rows) {
    const [, kind, outcome] = r.feature.split(":");
    if (!kind || (outcome !== "ok" && outcome !== "blocked")) continue;
    const co = by.get(r.id) ?? { id: r.id, name: r.name, slug: r.slug, plan: r.plan, ok: {}, blocked: {}, last: "" };
    co[outcome][kind] = (co[outcome][kind] ?? 0) + r.n;
    if (r.period > co.last) co.last = r.period;
    by.set(r.id, co);
    const d = daily.get(r.period) ?? { ok: 0, blocked: 0 };
    d[outcome] += r.n;
    daily.set(r.period, d);
  }
  const companies = [...by.values()].map((c) => ({ ...c, total: Object.values(c.ok).reduce((a, b) => a + b, 0), blockedTotal: Object.values(c.blocked).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.blockedTotal + b.total - (a.blockedTotal + a.total));
  return {
    days: n, from,
    kinds: MEDIA_KINDS.map((k) => ({ key: k, label: MEDIA_LABEL[k], paidOnly: PAID_ONLY.includes(k) })),
    totals: { ok: companies.reduce((a, c) => a + c.total, 0), blocked: companies.reduce((a, c) => a + c.blockedTotal, 0) },
    daily: [...daily.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, v]) => ({ day, ...v })),
    companies,
  };
}
