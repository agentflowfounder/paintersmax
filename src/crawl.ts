import { readBlob, writeBlob } from "./kv.ts";
import { doorFor, readDoorRecord, type Door } from "./sitecore.ts";
import { isDemoSlug } from "./tierdemos.ts";
import type { Env } from "./types.ts";
import { normalizePlan } from "./usage.ts";

/**
 * One crawler rule for every address the Worker answers (D36, Rogelio 2026-12-13), plus the painter's AI-training switch (D41).
 *
 *   paintersmax.app (marketing)    open to search and AI crawlers, AI training allowed.
 *   preview builds (*.workers.dev) closed: Disallow everything and noindex.
 *   a painter's address            open only when the site is published on a paid door and is not a tier demo.
 *                                  Drafts, Free accounts (D33: no public site), demos and unknown slugs are closed.
 *   a published painter site       open to search and AI answers; AI training follows the painter's switch (default on).
 *
 * Cloudflare's zone-wide "Block AI bots" and Managed robots.txt stay off, so this file is the only rule.
 * Content-Signal is Cloudflare's Content Signals Policy line (search, ai-input, ai-train).
 */

/** Crawlers that collect pages to train AI models. They are blocked only when a painter turns AI training off. Search and AI-answer bots are not on this list. */
export const TRAINING_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bytespider",
  "meta-externalagent",
  "cohere-training-data-crawler",
];

const MARKETING_HOSTS = new Set(["paintersmax.app", "www.paintersmax.app"]);
export const isMarketingHost = (host: string) => MARKETING_HOSTS.has(host.toLowerCase());
/** Preview builds and local runs: never indexed. */
export const isPreviewHost = (host: string) => {
  const h = host.toLowerCase();
  return h.endsWith(".workers.dev") || h === "localhost" || h === "127.0.0.1";
};

/** The marketing site: the app pages stay out of search, everything else is open, AI training allowed (Leo, 2026-12-13). */
export function marketingRobots(): string {
  return [
    "User-agent: *",
    "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
    "Allow: /",
    ...["/api/", "/admin", "/dashboard", "/jobs", "/app", "/sign/", "/coi/", "/q/", "/portal/", "/rates/", "/cal/"].map((p) => `Disallow: ${p}`),
    "",
    "Sitemap: https://paintersmax.app/sitemap.xml",
    "",
  ].join("\n");
}

/** Drafts, demos, Free accounts and preview builds. */
export function closedRobots(): string {
  return "User-agent: *\nContent-Signal: search=no, ai-input=no, ai-train=no\nDisallow: /\n";
}

/** A published painter site. With AI training off, ai-train=no and the training crawlers get their own Disallow group. */
export function publishedRobots(origin: string, aiTrain: boolean): string {
  const base = origin.replace(/\/$/, "");
  const lines = ["User-agent: *", `Content-Signal: search=yes, ai-input=yes, ai-train=${aiTrain ? "yes" : "no"}`, "Allow: /", "Disallow: /api/", ""];
  if (!aiTrain) lines.push(...TRAINING_BOTS.map((b) => `User-agent: ${b}`), "Disallow: /", "");
  lines.push(`Sitemap: ${base}/sitemap.xml`, "");
  return lines.join("\n");
}

export const robotsResponse = (body: string) =>
  new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });

/** The header every closed answer carries, so a page found through a link is still kept out of search and AI. */
export const NOINDEX = "noindex, nofollow, noarchive";

export function withNoindex(res: Response): Response {
  if (res.status === 101 || res.status >= 300 && res.status < 400) return res;
  const out = new Response(res.body, res);
  out.headers.set("x-robots-tag", NOINDEX);
  return out;
}

// ------------------------------------------------------------------ the painter's AI-training switch (D41)

export const aiTrainKey = (companyId: number) => `aitrain:${companyId}`;
export interface AiTrainRec { on: boolean; by?: string; at?: string }
/** Default on (Leo, 2026-12-13). Only an explicit false turns it off. */
export const cleanAiTrain = (raw: unknown): AiTrainRec => {
  const r = raw && typeof raw === "object" ? (raw as any) : {};
  return { on: r.on !== false, ...(typeof r.by === "string" ? { by: r.by.slice(0, 200) } : {}), ...(typeof r.at === "string" ? { at: r.at.slice(0, 30) } : {}) };
};
export const readAiTrain = (env: Env, companyId: number) => readBlob(env, aiTrainKey(companyId), cleanAiTrain);
export const writeAiTrain = (env: Env, companyId: number, on: boolean, by: string) => writeBlob(env, aiTrainKey(companyId), { on, by, at: new Date().toISOString() });

// ------------------------------------------------------------------ what a painter's address is allowed to show

export interface TenantFacts { exists: boolean; slug: string; live: boolean; door: Door; aiTrain: boolean }

/** Open only for a real, published, paid site that is not a tier demo. */
export const isOpenSite = (f: TenantFacts) => f.exists && f.live && f.door !== "free" && !isDemoSlug(f.slug);

/** Everything the crawler rule needs about one painter's address, in one query. */
export async function tenantFacts(env: Env, slug: string): Promise<TenantFacts> {
  const r = await env.DB.prepare(
    `SELECT c.id, c.plan,
            EXISTS (SELECT 1 FROM app_settings WHERE key = 'sitelive:' || c.id) AS live,
            (SELECT value FROM app_settings WHERE key = 'sitedoor:' || c.id) AS door,
            (SELECT value FROM app_settings WHERE key = 'aitrain:' || c.id) AS aitrain
       FROM companies c WHERE c.slug = ?`,
  )
    .bind(slug)
    .first<{ id: number; plan: string; live: number; door: string | null; aitrain: string | null }>();
  if (!r) return { exists: false, slug, live: false, door: "free", aiTrain: true };
  let ai: unknown = null;
  try {
    ai = r.aitrain ? JSON.parse(r.aitrain) : null;
  } catch {
    /* a broken row counts as the default */
  }
  return { exists: true, slug, live: !!r.live, door: doorFor(normalizePlan(r.plan), readDoorRecord(r.door)), aiTrain: cleanAiTrain(ai).on };
}
