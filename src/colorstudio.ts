import type { Door } from "./sitecore.ts";
import { cleanColorRequest, repaint } from "./colors.ts";
import { visitorKey } from "./guard.ts";
import { showcaseAllows, SHOWCASE_BUSY } from "./showcase.ts";
import { activePass } from "./studiopass.ts";
import { blockState } from "./siteblocks.ts";
import { loadDoor } from "./sitebuilder.ts";
import { consume, dailyCap, refund } from "./usage.ts";
import type { Env } from "./types.ts";

/**
 * Color Studio HD picture for website visitors (Rogelio 2026-12-14: "HD room change needs to be the first option").
 * A visitor sends one photo, what to paint and a color; the AI repaints only that part (src/colors.ts repaint).
 * The photo and the picture are never stored. Each picture is paid from the painter's color_repaint allowance or
 * AI credits, and a failed one costs nothing.
 *
 * Limits, checked in this order:
 *  - the painter's door must include "Color Studio on their own photo" (src/siteblocks.ts)
 *  - the showcase site's tighter AI limits (src/showcase.ts)
 *  - per visitor per day: VISITOR_DAILY.color_repaint in src/usage.ts (3, ⚠ Claude's number, Rogelio to confirm)
 *  - per company per day: HD_COMPANY_DAY below, so one busy day cannot drain a painter's credits
 *  - the painter's monthly allowance, then AI credits
 */
/** HD pictures per company per day, by plan. Every plan has HD (Rogelio 12/15: "everyone uses it, we keep limits"). ⚠ Free/Local Pro/Commercial numbers are Claude's; Contractor 25 approved 12/14. */
export const HD_COMPANY_DAY: Record<Door, number> = { free: 3, launch: 10, grow: 25, signature: 50 };

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** Words the visitor sees for each stop. They never mention credits or plans: that is the painter's business. */
export const HD_TEXT = {
  en: {
    visitor_limit: "You have made today's HD pictures. Save your favorites and send them to us: we will bring real samples to your home.",
    busy: "HD pictures are resting for today. Try the quick sketch below, or send us your favorite colors.",
    failed: "The picture could not be made this time, and it did not count. Please try again in a moment.",
  },
  es: {
    visitor_limit: "Ya hizo las fotos HD de hoy. Guarde sus favoritos y envíenoslos: le llevamos muestras reales a su casa.",
    busy: "Las fotos HD descansan por hoy. Pruebe la vista rápida de abajo o envíenos sus colores favoritos.",
    failed: "No se pudo hacer la foto esta vez y no contó. Intente de nuevo en un momento.",
  },
};

/** POST /api/studio/hd {companySlug, image, hex, surface, extra?, visitor?, lang?, pass?} -> {image} */
export async function handleStudioHd(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  // A page on another site cannot spend this painter's credits through a visitor's browser.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return json({ error: "Forbidden." }, 403);
  let b: any;
  try {
    b = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  const T = HD_TEXT[b?.lang === "es" ? "es" : "en"];
  const i = cleanColorRequest(b);
  if ("error" in i) return json({ error: i.error }, 400);
  const slug = typeof b?.companySlug === "string" ? b.companySlug.slice(0, 60) : "";
  const co = await env.DB.prepare("SELECT id, slug, plan, created_at AS createdAt FROM companies WHERE slug = ?").bind(slug).first<{ id: number; slug: string; plan: string; createdAt: string }>();
  if (!co) return json({ error: "Not found." }, 404);
  const { door } = await loadDoor(env, co.id, co.plan);
  if (blockState("color_studio_ai", door, null).state !== "on") return json({ error: T.busy, reason: "not_in_plan" }, 403);
  const visitor = await visitorKey(request, b?.visitor);
  if (!(await showcaseAllows(env, co, "ai", visitor))) return json({ error: SHOWCASE_BUSY, reason: "busy" }, 429);
  // An owner's test pass (src/studiopass.ts) swaps the 3-a-day visitor cap for the pass's own caps.
  const pass = await activePass(env, b?.pass);
  if (pass) {
    if (!(await dailyCap(env, co.id, `color_repaint:pass:${pass.code}:v:${visitor}`, pass.hd))) return json({ error: T.visitor_limit, reason: "visitor_limit" }, 429);
    if (!(await dailyCap(env, co.id, `color_repaint:pass:${pass.code}`, pass.total))) return json({ error: T.visitor_limit, reason: "visitor_limit" }, 429);
  }
  const u = await consume(env, co, "color_repaint", pass ? undefined : visitor);
  if (!u.allowed) return json({ error: u.reason === "visitor_limit" ? T.visitor_limit : T.busy, reason: u.reason }, 429);
  if (!(await dailyCap(env, co.id, "color_repaint:site:day", HD_COMPANY_DAY[door]))) {
    await refund(env, co, "color_repaint", pass ? undefined : visitor);
    return json({ error: T.busy, reason: "company_day" }, 429);
  }
  const out = await repaint(env, i);
  if (!out.ok) {
    await refund(env, co, "color_repaint", pass ? undefined : visitor);
    return json({ error: T.failed, reason: "failed" }, 502);
  }
  return json({ image: `data:${out.mime};base64,${out.data}` });
}
