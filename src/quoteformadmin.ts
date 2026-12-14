import { adminActor, can, logAudit } from "./adminroles.ts";
import { cleanFormRec, companyCounts, DEFAULT_CAPS, formKey, QUOTE_LIMITS, readActivity, readFormRec, writeFormRec } from "./quoteguard.ts";
import { blobsWithPrefix } from "./kv.ts";
import type { Env } from "./types.ts";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

/**
 * GET  /api/admin/quote-forms  the "aware" activity log (no customer names, emails or photos) and each company's form state.
 * POST {companyId, paused?, caps?: {day, week, month}, note?}  pause a company's estimate form or change its caps.
 * Master admin watches here; leads themselves go only to the painter (PR #55).
 */
export async function handleQuoteFormAdmin(request: Request, env: Env): Promise<Response> {
  const who = await adminActor(env, request).catch(() => null);
  if (!who || !can(who.role, "clients", request.method === "GET" ? "see" : "change")) return json({ error: "Not found." }, 404);
  if (request.method === "POST") {
    let b: any;
    try {
      b = await request.json();
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }
    const id = Number(b?.companyId);
    const co = Number.isInteger(id) ? await env.DB.prepare("SELECT id, slug FROM companies WHERE id = ?").bind(id).first<{ id: number; slug: string }>() : null;
    if (!co) return json({ error: "Client not found." }, 404);
    const cur = await readFormRec(env, co.id);
    const next = cleanFormRec({ ...cur, ...(typeof b.paused === "boolean" ? { paused: b.paused } : {}), ...(b.caps ? { caps: { ...cur.caps, ...b.caps } } : {}), ...(typeof b.note === "string" ? { note: b.note } : {}) });
    await writeFormRec(env, co.id, next);
    await logAudit(env, who, "estimate form", { companyId: co.id, detail: next });
    return json({ ok: true, form: next });
  }
  const log = await readActivity(env);
  const slugs = Array.from(new Set(log.map((a) => a.company)));
  const recs = await blobsWithPrefix(env, "quoteform:", 2000).catch(() => []);
  const ids = recs.map((r) => Number(r.key.slice("quoteform:".length))).filter((n) => Number.isInteger(n));
  const rows = (
    await env.DB.prepare(
      `SELECT id, slug, name FROM companies WHERE slug IN (${slugs.map(() => "?").join(",") || "''"}) OR id IN (${ids.map(() => "?").join(",") || "0"}) LIMIT 300`,
    )
      .bind(...slugs, ...ids)
      .all<{ id: number; slug: string; name: string }>()
  ).results ?? [];
  const companies = await Promise.all(rows.map(async (c) => ({ ...c, form: await readFormRec(env, c.id), counts: await companyCounts(env, c.id) })));
  return json({ limits: QUOTE_LIMITS, defaultCaps: DEFAULT_CAPS, log: log.slice().reverse(), companies, key: formKey(0).replace("0", "<id>") });
}
