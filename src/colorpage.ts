import { escapeHtml as e } from "./settings.ts";
import { loadDoor, loadDraft, loadLive } from "./sitebuilder.ts";
import { configOf } from "../templates/configs.ts";
import { themeFor } from "./sitetemplates.ts";
import { tokenCss, type Lang } from "./sitetheme.ts";
import { blockState, visibleToVisitors } from "./siteblocks.ts";
import { colorStudio } from "../templates/_shared/blocks.ts";
import { sprite } from "../templates/_shared/icons.ts";
import { activePass, TEST_SITES } from "./studiopass.ts";
import type { ThemeRenderCtx } from "../templates/_shared/ctx.ts";
import type { Door, Page } from "./sitecore.ts";
import type { Env } from "./types.ts";

/**
 * <slug>.paintersmax.app/color-studio: the company's Color Studio on a page of its own, the way its plan shows it.
 * Works with or without a published website, so every painting company has it (Rogelio 12/14) and the
 * /studio-pass test links always land on the studio, not on the estimate form (Rogelio 12/15).
 * Free has no Color Studio: the page then exists only with a live test link, to show what a Free visitor gets.
 */
const TPL = "sunset-sand";

const PLAN_NAME: Record<Door, string> = { free: "Free", launch: "Local Pro", grow: "Contractor", signature: "Commercial" };

/** The short line at the top, shown only with a test link, so the owner knows which plan they are trying. */
export function passBanner(door: Door, lang: Lang): string {
  const es = lang === "es";
  const hd = visibleToVisitors(blockState("color_studio_ai", door, null));
  const studio = door !== "free" && visibleToVisitors(blockState("color_studio", door, null));
  const what = !studio
    ? (es ? "Este plan no incluye el Estudio de color. Sus visitantes no lo ven." : "This plan has no Color Studio. Visitors don't see it.")
    : hd
      ? (es ? "Incluye el mentor de color y fotos HD de su propio cuarto." : "Includes the color mentor and HD pictures of your own room.")
      : (es ? "Incluye el mentor de color y el cuarto de muestra. Las fotos HD empiezan en Contractor." : "Includes the color mentor and the sample room. HD pictures start at Contractor.");
  return `<div class="pm-pass-bar" role="note"><strong>${e(es ? "Enlace de prueba" : "Test link")}: ${e(PLAN_NAME[door])}</strong> ${e(what)}</div>`;
}

export async function serveColorStudioPage(env: Env, slug: string, url: URL): Promise<Response | null> {
  const co = await env.DB.prepare("SELECT id, slug, name, plan, settings, notify_email, created_at FROM companies WHERE slug = ?").bind(slug).first<any>();
  if (!co) return null;
  const { door } = await loadDoor(env, co.id, co.plan);
  const pass = TEST_SITES.includes(co.slug) ? await activePass(env, url.searchParams.get("pass") ?? "").catch(() => null) : null;
  // Free has no public website (D33), so no Color Studio either; its mentor limit is 0 (colormentor.ts).
  const studioOn = door !== "free" && visibleToVisitors(blockState("color_studio", door, null));
  if (!studioOn && !pass) return null;
  const live = await loadLive(env, co.id);
  const site = live?.site ?? (await loadDraft(env, co, "en")).site;
  const q = url.searchParams.get("lang");
  const uiLang: Lang = q === "es" || q === "en" ? q : site.lang;
  const cfg = configOf(TPL);
  if (!cfg) return null;
  const page: Page = { id: "color-studio", kind: "custom", slug: "color-studio", nav: "Color Studio", seoTitle: "", seoDesc: "", headline: "", intro: "", blocks: [] } as Page;
  const keep = new URLSearchParams();
  if (pass) keep.set("pass", url.searchParams.get("pass") ?? "");
  keep.set("lang", uiLang === "es" ? "en" : "es");
  const x = {
    company: { id: co.id, slug: co.slug, name: co.name },
    origin: url.origin, photoSrc: (id: string) => `/site-photo/${co.id}/${id}`, cityPages: [], insuredProof: null, founding: false, reviews: [],
    site, page, link: (p: string) => p, quoteHref: "/quote",
    cfg, theme: themeFor(site, TPL, cfg), uiLang, langHref: `/color-studio?${keep}`, door, balance: null, mapsKey: "",
    assetBase: `/templates/${cfg.id}/${cfg.version}/`, platformBase: "/templates/_platform/1.0.0/", leadEndpoint: "/api/lead",
  } as unknown as ThemeRenderCtx;
  const es = uiLang === "es";
  const body = studioOn
    ? colorStudio(x)
    : `<section><div class="wrap"><p>${e(es ? "Con el plan Free, el sitio de la empresa no muestra el Estudio de color. Los visitantes solo ven el formulario de presupuesto." : "On the Free plan the company's page shows no Color Studio. Visitors only see the estimate form.")}</p><a class="btn btn-dark" href="/quote">${e(es ? "Ver el formulario de presupuesto" : "See the estimate form")}</a></div></section>`;
  const title = `${es ? "Estudio de color" : "Color Studio"} | ${co.name}`;
  const html = `<!doctype html><html lang="${uiLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)}</title><meta name="robots" content="noindex">
<link rel="stylesheet" href="${e(x.assetBase)}site.css"><link rel="stylesheet" href="${e(x.platformBase)}blocks.css">
<style>${tokenCss(cfg, x.theme)}.pm-pass-bar{background:#fff4d6;color:#3b2f0b;padding:10px 16px;font:15px/1.4 Inter,system-ui,sans-serif;text-align:center}.pm-cp-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;max-width:1100px;margin:0 auto;font:600 17px/1.3 Inter,system-ui,sans-serif}.pm-cp-head a{font-weight:500;font-size:15px}</style>
</head><body>${sprite(["plus", "check", "arrow-left", "arrow-right", "sparkle", "palette", "camera", "mail", "close"])}
${pass ? passBanner(door, uiLang) : ""}
<header class="pm-cp-head"><span>${e(co.name)}</span><a href="${e(x.langHref)}">${e(es ? "English" : "Español")}</a></header>
<main>${body}</main>
<script>window.PM_SITE=${JSON.stringify({ lang: uiLang })}</script><script src="${e(x.assetBase)}site.js" defer></script><script src="${e(x.platformBase)}blocks.js" defer></script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
