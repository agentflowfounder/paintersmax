import { adminActor, can, logAudit } from "./adminroles.ts";
import { readBlob, writeBlob } from "./kv.ts";
import { loadDoor } from "./sitebuilder.ts";
import type { Door } from "./sitetheme.ts";
import type { Env } from "./types.ts";

/**
 * Color Studio test pass (Rogelio 2026-12-14: "give me the link to share ... give it a limit, today top it to 10";
 * he owns every test account and wants to feel the Color Studio on each plan).
 * Master admin makes a pass that lasts a set number of hours. A site opened with ?pass=<code> lets each person make
 * up to PASS_HD HD pictures a day (instead of 3), with PASS_SITE_TOTAL per site per pass, so a shared link cannot run
 * away. The painter's credits, the 25-a-day site cap and the showcase limits still apply. Kept in app_settings.
 */
export const PASS_KEY = "studiopass";
export const PASS_HD = 10;
export const PASS_SITE_TOTAL = 40; // ⚠ Claude's number 2026-12-14
export const PASS_MAX_HOURS = 72;

/** The owner's test sites, one per plan (project notes 2026-12-13, Inferred: confirm in admin if a slug changes). */
export const TEST_SITES = ["arlington-painters", "east-texas-paintes-leo", "tyler-painters", "denton-painters-pro", "dfw-painters"];
export const DOOR_NAME: Record<Door, string> = { free: "Free", launch: "Local Pro", grow: "Contractor", signature: "Commercial" };

export interface Pass { code: string; by: string; created: string; expires: string; hd: number; total: number }

export const cleanPasses = (raw: unknown): Pass[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((p: any) => typeof p?.code === "string" && /^[a-z0-9]{10,24}$/.test(p.code) && typeof p?.expires === "string")
    .map((p: any) => ({ code: p.code, by: String(p.by ?? "").slice(0, 120), created: String(p.created ?? ""), expires: p.expires, hd: Math.min(Number(p.hd) > 0 ? Math.round(Number(p.hd)) : PASS_HD, 50), total: Math.min(Number(p.total) > 0 ? Math.round(Number(p.total)) : PASS_SITE_TOTAL, 200) }))
    .slice(0, 20);

export const isLive = (p: Pass, now = new Date()) => Date.parse(p.expires) > now.getTime();

/** The pass for this code, if it is still good. Codes are only letters and digits. */
export async function activePass(env: Env, code: unknown, now = new Date()): Promise<Pass | null> {
  if (typeof code !== "string" || !/^[a-z0-9]{10,24}$/.test(code)) return null;
  const p = (await readBlob(env, PASS_KEY, cleanPasses)).find((x) => x.code === code);
  return p && isLive(p, now) ? p : null;
}

export function newCode(): string {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/**
 * /api/admin/studio-pass (master admin, "sites")
 *  GET    live passes, and the test sites with their plan
 *  POST   {hours?: 24} makes a pass
 *  DELETE {code} stops a pass now
 */
export async function handleStudioPassAdmin(request: Request, env: Env): Promise<Response> {
  const who = await adminActor(env, request).catch(() => null);
  if (!who || !can(who.role, "sites", request.method === "GET" ? "see" : "change")) return json({ error: "Not found." }, 404);
  const now = new Date();
  const all = (await readBlob(env, PASS_KEY, cleanPasses)).filter((p) => isLive(p, now));
  if (request.method === "GET") {
    const sites: { slug: string; name: string; plan: string; url: string }[] = [];
    for (const slug of TEST_SITES) {
      const co = await env.DB.prepare("SELECT id, slug, name, plan FROM companies WHERE slug = ?").bind(slug).first<{ id: number; slug: string; name: string; plan: string }>();
      if (!co) continue;
      const { door } = await loadDoor(env, co.id, co.plan);
      sites.push({ slug, name: co.name, plan: DOOR_NAME[door], url: `https://${slug}.paintersmax.app/color-studio` });
    }
    return json({ passes: all, sites, perPerson: PASS_HD, perSite: PASS_SITE_TOTAL });
  }
  let b: any = {};
  try {
    b = await request.json();
  } catch {
    b = {};
  }
  if (request.method === "POST") {
    const hours = Math.min(Math.max(Math.round(Number(b?.hours) || 24), 1), PASS_MAX_HOURS);
    const p: Pass = { code: newCode(), by: who.email, created: now.toISOString(), expires: new Date(now.getTime() + hours * 3600_000).toISOString(), hd: PASS_HD, total: PASS_SITE_TOTAL };
    await writeBlob(env, PASS_KEY, [p, ...all].slice(0, 20));
    await logAudit(env, who, "color studio test pass", { detail: { hours, expires: p.expires } });
    return json({ pass: p });
  }
  if (request.method === "DELETE") {
    await writeBlob(env, PASS_KEY, all.filter((p) => p.code !== b?.code));
    await logAudit(env, who, "color studio test pass stopped", {});
    return json({ ok: true });
  }
  return json({ error: "Not found." }, 404);
}
