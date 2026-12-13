import { dailyCap, hourlyCap } from "./usage.ts";
import type { Env } from "./types.ts";

/**
 * dfwpainters.pro, the marketing showcase (D36, D44, Rogelio 2026-12-13): it stays open to search and organic leads,
 * so its public forms and AI tools get tighter limits than a normal painter's site, to stop abuse and runaway AI cost.
 * These sit on top of the normal per-visitor caps in src/index.ts and the plan limits in src/usage.ts.
 * ⚠ Starting numbers set by Claude 2026-12-13; change them here if real visitors hit them (Leo watches the traffic
 * in Cloudflare Web Analytics, and every hit is counted in usage_counters under "showcase:").
 */
export const SHOWCASE_SLUGS = new Set(["dfw-painters"]);
export const isShowcase = (slug: string | null | undefined) => !!slug && SHOWCASE_SLUGS.has(slug);

export type ShowcaseAction = "quote" | "lead" | "note" | "ai" | "brief";
/** visitor: per visitor per day. burst: whole site per hour. day: whole site per day. */
export const SHOWCASE_LIMITS: Record<ShowcaseAction, { visitor: number; burst: number; day: number }> = {
  quote: { visitor: 3, burst: 20, day: 60 },
  lead: { visitor: 5, burst: 30, day: 100 },
  note: { visitor: 30, burst: 120, day: 400 },
  ai: { visitor: 15, burst: 60, day: 300 },
  brief: { visitor: 3, burst: 10, day: 40 },
};

/** True while this visitor and the whole showcase site are under every limit. Other sites always pass. */
export async function showcaseAllows(env: Env, company: { id: number; slug: string }, action: ShowcaseAction, visitor: string | undefined, now = new Date()): Promise<boolean> {
  if (!isShowcase(company.slug)) return true;
  const L = SHOWCASE_LIMITS[action];
  if (visitor && !(await dailyCap(env, company.id, `showcase:${action}:v:${visitor}`, L.visitor))) return false;
  if (!(await hourlyCap(env, company.id, `showcase:${action}:hour`, L.burst, now))) return false;
  return dailyCap(env, company.id, `showcase:${action}:day`, L.day);
}

export const SHOWCASE_BUSY = "This sample site has had a lot of requests today. Please try again tomorrow.";
