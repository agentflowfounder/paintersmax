import { escapeHtml as e } from "../../src/settings.ts";
import { blockCardText, blockState, visibleToVisitors, type BlockKey } from "../../src/siteblocks.ts";
import { colorById, FAMILIES, PALETTES, POPULAR, QUESTIONS, SURFACE_LABELS, type LibColor } from "../../src/colorlib.ts";
import type { Surface } from "../../src/colors.ts";
import type { ImageSlotDef, Lang } from "../../src/sitetheme.ts";
import type { ThemeRenderCtx } from "./ctx.ts";

/**
 * Platform blocks drawn the same way in every template. They take their look from the template's color tokens
 * (--c-*), fonts (--f-*) and radius (--r-*), and from /templates/_platform/<v>/blocks.css.
 */

export const tel = (p: string) => p.replace(/[^0-9+]/g, "");
export const ic = (name: string, cls = "") => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const t = (x: ThemeRenderCtx, key: string) => x.theme.texts[`${x.uiLang}:${key}`] ?? x.cfg.i18n[x.uiLang][key] ?? x.cfg.i18n.en[key] ?? key;

/** Whether a block shows, and the painter-only card when it does not. Visitors never see the card. */
export function gate(x: ThemeRenderCtx, key: BlockKey): { show: boolean; card: string } {
  const s = blockState(key, x.door, x.balance);
  if (visibleToVisitors(s)) return { show: true, card: "" };
  if (!x.preview) return { show: false, card: "" };
  const c = blockCardText(key, s, x.uiLang);
  if (!c) return { show: false, card: "" };
  return {
    show: false,
    card: `<section class="pm-gate-sec"><div class="wrap"><div class="pm-gate" data-state="${s.state}"><span class="pm-gate-tag">${e(x.uiLang === "es" ? "Solo usted ve esto" : "Only you see this")}</span><h3>${e(c.title)}</h3><p>${e(c.body)}</p>${c.action ? `<a class="btn btn-dark" href="${e(c.href)}" target="_top">${e(c.action)}</a>` : ""}</div></div></section>`,
  };
}

/** The crop centre the painter chose for a photo space, as an inline style (empty when centred). */
const focusStyle = (x: ThemeRenderCtx, slot: ImageSlotDef | undefined) => {
  const f = slot ? x.theme.focus?.[slot.slot] : undefined;
  return f ? ` style="object-position:${f.x}% ${f.y}%"` : "";
};

/** A photo from the site, or a labeled placeholder. Painters see the slot name, size and AI prompt; visitors see a soft color field. */
export function photo(x: ThemeRenderCtx, id: string | null | undefined, slot: ImageSlotDef | undefined, o: { cls?: string; eager?: boolean; sizes?: string } = {}): string {
  const p = id ? x.site.photos.find((q) => q.id === id) : undefined;
  if (p) {
    return `<img class="${o.cls ?? ""}" src="${e(x.photoSrc(p.id))}" alt="${e(p.alt || `${x.company.name} painting project`)}"${focusStyle(x, slot)}${p.w && p.h ? ` width="${p.w}" height="${p.h}"` : ""}${o.eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"${o.sizes ? ` sizes="${e(o.sizes)}"` : ""}>`;
  }
  const alt = slot ? slot.alt[x.uiLang] : "";
  const dflt = slot ? x.defaults?.[slot.slot] : undefined;
  if (dflt && slot) {
    return `<img class="${o.cls ?? ""}" src="${e(dflt)}" alt="${e(alt)}"${focusStyle(x, slot)} width="${slot.w}" height="${slot.h}"${o.eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" data-template-photo="${e(slot.slot)}">`;
  }
  if (!x.preview || !slot) return `<div class="pm-ph ${o.cls ?? ""}" role="img" aria-label="${e(alt || t(x, "photoSoon"))}"></div>`;
  const ai = x.cfg.imageProvider;
  return `<div class="pm-ph pm-ph-label ${o.cls ?? ""}" role="img" aria-label="${e(`Photo space ${slot.slot}: ${alt}`)}" data-slot="${e(slot.slot)}">`
    + `<span class="pm-ph-tag"><b>${e(slot.slot)}</b><i>${slot.w} × ${slot.h}</i><i>${e(slot.ratio)}</i><i>WebP</i></span>`
    + `<span class="pm-ph-alt">${e(alt)}</span>`
    + `<span class="pm-ph-ai"><button type="button" disabled title="${e(x.uiLang === "es" ? "Muy pronto: use créditos de IA para crear esta foto" : "Coming soon: use AI credits to make this photo")}" data-image-ai="${e(ai.endpoint)}">${ic("sparkle")} ${e(x.uiLang === "es" ? "Crear con IA" : "Create with AI")}</button><small>${e(x.uiLang === "es" ? "Suba su propia foto en el editor" : "Add your own photo in the editor")}</small></span></div>`;
}

export const slotDef = (x: ThemeRenderCtx, slot: string) => x.cfg.imageSlots.find((s) => s.slot === slot);

/** The first photo the painter put on a page (photos blocks), if any. */
export function pagePhoto(x: ThemeRenderCtx, pageId: string, n = 0): string | null {
  const pg = x.site.pages.find((p) => p.id === pageId);
  const ids = (pg?.blocks ?? []).flatMap((b) => (b.type === "photos" ? b.photos : []));
  return ids[n] ?? null;
}

export function sectionHead(eyebrow: string, title: string, sub = "", cls = "") {
  return `<div class="sec-head ${cls}"><span class="eyebrow">${e(eyebrow)}</span><h2>${e(title)}</h2>${sub ? `<p class="lead">${e(sub)}</p>` : ""}</div>`;
}

// ------------------------------------------------------------------ instant quote

/** On a service page the form opens with that page's own look and service (/q?page=<id>, Leo 12-13). */
export const quoteFor = (x: ThemeRenderCtx) => (x.page.kind === "service" ? `${x.quoteHref}${x.quoteHref.includes("?") ? "&" : "?"}page=${encodeURIComponent(x.page.id)}` : x.quoteHref);

export function instantQuote(x: ThemeRenderCtx): string {
  const g = gate(x, "instant_quote");
  if (!g.show) return g.card;
  return `<section class="band pm-iq" id="quote"><div class="wrap"><div class="split top"><div>${sectionHead(t(x, "iqEyebrow"), t(x, "iqTitle"), t(x, "iqText"))}</div>
<div><details class="pm-iq-box"><summary class="btn btn-dark">${e(t(x, "iqOpen"))} ${ic("arrow-up-right")}</summary>
<iframe title="${e(t(x, "iqTitle"))}" loading="lazy" data-src="${e(quoteFor(x))}" width="100%" height="760"></iframe></details>
${x.site.business.phone ? `<p class="pm-iq-call"><a href="tel:${e(tel(x.site.business.phone))}">${ic("phone")} ${e(x.site.business.phone)}</a></p>` : ""}</div></div></div></section>`;
}

// ------------------------------------------------------------------ Color Studio

/**
 * Color Studio (Rogelio 2026-12-14): the HD AI picture on the visitor's own photo comes first; the drawn sample room
 * is a folded "quick sketch" at the bottom. Painters whose door has no HD pictures get the compact grid and the
 * sample room. Colors come from src/colorlib.ts (our own names). Behavior lives in blocks.js.
 */
const ROOM_SVG = `<svg viewBox="0 0 640 420" role="img" aria-hidden="true">
<rect class="wall" x="0" y="0" width="640" height="300"/><rect class="wall2" x="460" y="0" width="180" height="300"/>
<rect x="0" y="300" width="640" height="120" fill="#b08a62"/><rect x="0" y="292" width="640" height="10" fill="#f4efe6"/>
<rect x="90" y="60" width="150" height="120" rx="4" fill="#f4efe6"/><rect x="100" y="70" width="130" height="100" fill="#cfdde6"/><path d="M165 70v100M100 120h130" stroke="#f4efe6" stroke-width="5"/>
<rect x="250" y="210" width="220" height="70" rx="18" fill="#efe9df"/><rect x="262" y="180" width="196" height="48" rx="16" fill="#e6dfd3"/><rect x="262" y="272" width="10" height="26" fill="#5b4636"/><rect x="448" y="272" width="10" height="26" fill="#5b4636"/>
<circle cx="540" cy="150" r="34" fill="#f4efe6" opacity=".9"/><rect x="532" y="186" width="16" height="104" fill="#5b4636"/><ellipse cx="540" cy="292" rx="40" ry="8" fill="#5b4636" opacity=".5"/>
<path d="M300 120h120v60H300z" fill="#f4efe6"/><path d="M308 128h104v44H308z" fill="#c8b59d"/></svg>`;

const DEFAULT_COLOR = "greige";

/** One small swatch. The name shows under the grid when picked (and as a tooltip), not under every chip. */
const swatch = (col: LibColor, L: Lang) => `<button type="button" class="pm-sw2" role="radio" aria-checked="${col.id === DEFAULT_COLOR}" tabindex="-1" data-id="${col.id}" data-hex="${col.hex}" data-name="${e(col[L])}" title="${e(col[L])}" aria-label="${e(col[L])}" style="--sw:${col.hex}"></button>`;

/** The color picker shared by both versions: popular row, ready-made sets (HD only), every family, exact color. */
function colorPicker(x: ThemeRenderCtx, hd: boolean): string {
  const L: Lang = x.uiLang;
  const def = colorById(DEFAULT_COLOR);
  const popular = `<div class="pm-cs-row" data-popular><span class="pm-cs-lbl">${e(t(x, "csPopular"))}</span><div class="pm-sw-grid">${POPULAR.walls.map((id) => swatch(colorById(id), L)).join("")}</div></div>`;
  const sets = hd
    ? `<div class="pm-cs-row"><span class="pm-cs-lbl">${e(t(x, "csSets"))}</span><div class="pm-sets">${PALETTES.map((p) => `<button type="button" class="pm-set" data-outside="${p.outside ? 1 : 0}"${p.outside ? " hidden" : ""} data-parts="${e(p.parts.map((q) => { const col = colorById(q.color); return `${q.surface}:${col.hex}:${col[L]}`; }).join("|"))}"><span class="dots">${p.parts.map((q) => `<i style="--sw:${colorById(q.color).hex}"></i>`).join("")}</span>${e(p[L])}</button>`).join("")}</div></div>`
    : "";
  const fams = `<div class="pm-cs-row"><span class="pm-cs-lbl">${e(t(x, "csAll"))}</span>${FAMILIES.map((f) => `<div class="pm-fam"><span>${e(f[L])}</span><div class="pm-sw-grid">${f.colors.map((col) => swatch(col, L)).join("")}</div></div>`).join("")}</div>`;
  const exact = `<div class="pm-cs-exact"><label>${e(t(x, "csExact"))}</label><div><input type="color" value="${def.hex.toLowerCase()}" aria-label="${e(t(x, "csPicked"))}" data-exact-hex><input type="text" maxlength="60" placeholder="${e(t(x, "csExactPh"))}" aria-label="${e(t(x, "csExactPh"))}" data-exact-name></div></div>`;
  const picked = `<p class="pm-cs-picked" aria-live="polite"><i data-cs-chip style="--sw:${def.hex}"></i><span>${e(t(x, "csPicked"))}: <b data-cs-name>${e(def[L])}</b></span><span data-cs-set></span></p>`;
  return `<div class="pm-cs-pick" role="radiogroup" aria-label="${e(t(x, "csStep3"))}">${popular}${sets}${fams}</div>${exact}${picked}`;
}

function surfaceChips(x: ThemeRenderCtx): string {
  const L: Lang = x.uiLang;
  const group = (outside: boolean) => (Object.keys(SURFACE_LABELS) as Surface[]).filter((k) => !!SURFACE_LABELS[k].outside === outside)
    .map((k) => `<button type="button" class="pm-chip" role="radio" aria-checked="${k === "walls"}" data-surface="${k}" data-outside="${outside ? 1 : 0}" data-popular="${POPULAR[k].map((id) => { const col = colorById(id); return `${id}:${col.hex}:${col[L]}`; }).join("|")}">${e(SURFACE_LABELS[k][L])}</button>`).join("");
  return `<div class="pm-chips" role="radiogroup" aria-label="${e(t(x, "csStep2"))}"><span class="pm-cs-lbl">${e(t(x, "csInside"))}</span>${group(false)}<span class="pm-cs-lbl">${e(t(x, "csOutside"))}</span>${group(true)}</div>`;
}

function sketch(x: ThemeRenderCtx, open: boolean): string {
  const def = colorById(DEFAULT_COLOR);
  const body = `<figure class="pm-room" style="--wall:${def.hex}" aria-label="${e(t(x, "csSketch"))}">${ROOM_SVG}<figcaption><span>${e(t(x, "csSketchNote"))}</span></figcaption></figure>`;
  return open ? body : `<details class="pm-cs-sketch"><summary>${e(t(x, "csSketch"))}</summary>${body}</details>`;
}

/** The color mentor (Rogelio 2026-12-14): 4 quick questions, 3 picks from our library, and a chat box. Behavior in blocks.js. */
function mentor(x: ThemeRenderCtx): string {
  const L: Lang = x.uiLang;
  const qs = (Object.keys(QUESTIONS) as (keyof typeof QUESTIONS)[]).map((k) => {
    const q = QUESTIONS[k];
    return `<div class="pm-mq" role="radiogroup" aria-label="${e(q[L])}" data-q="${k}"><span class="pm-cs-lbl">${e(q[L])}</span>${Object.entries(q.options).map(([v, lab]) => `<button type="button" class="pm-chip" role="radio" aria-checked="false" data-v="${v}">${e((lab as readonly string[])[L === "es" ? 1 : 0])}</button>`).join("")}</div>`;
  }).join("");
  return `<div class="pm-mentor" data-mentor data-thinking="${e(t(x, "mtThinking"))}" data-try="${e(t(x, "mtTry"))}" data-you="${e(t(x, "mtYou"))}" data-name="${e(t(x, "mtTitle"))}">
<div class="pm-mentor-head"><span class="pm-mentor-face" aria-hidden="true">${ic("palette")}</span><div><h3>${e(t(x, "mtTitle"))}</h3><p>${e(t(x, "mtIntro"))}</p></div></div>
<details class="pm-mentor-qs" open><summary>${e(t(x, "mtQuick"))}</summary>${qs}<button type="button" class="btn btn-dark" data-mentor-go>${ic("sparkle")} ${e(t(x, "mtGo"))}</button></details>
<div class="pm-mentor-log" data-mentor-log aria-live="polite"></div>
<form class="pm-mentor-ask" data-mentor-ask><input type="text" maxlength="500" placeholder="${e(t(x, "mtAskPh"))}" aria-label="${e(t(x, "mtAskPh"))}"><button type="submit" class="btn">${e(t(x, "mtAsk"))}</button></form>
<button type="button" class="pm-mentor-read" data-mentor-read hidden>${e(t(x, "mtRead"))}</button>
<p class="pm-cs-note">${e(t(x, "mtNote"))}</p></div>`;
}

/** Whether visitors on this site get HD pictures (the painter's door has them and the block is on). */
const hdOn = (x: ThemeRenderCtx) => visibleToVisitors(blockState("color_studio_ai", x.door, x.balance));

export function colorStudio(x: ThemeRenderCtx): string {
  const g = gate(x, "color_studio");
  if (!g.show) return g.card;
  const hd = hdOn(x);
  const send = e(t(x, "csSend").replace("{company}", x.company.name));
  const attrs = `class="pm-cs pm-cs2" id="color-studio" data-slug="${e(x.company.slug)}" data-lang="${x.uiLang}" data-quote="${e(quoteFor(x))}"${hd ? ' data-hd="1"' : ""}`;
  if (!hd) {
    return `<section ${attrs}><div class="wrap">${sectionHead(t(x, "csEyebrow"), t(x, "csTitle"), t(x, "csSketchText"))}
${mentor(x)}
<div class="split top"><div>${colorPicker(x, false)}</div><div>${sketch(x, true)}<p class="pm-cs-note">${e(t(x, "csNote"))}</p><a class="btn btn-dark" data-cs-send href="${e(quoteFor(x))}" target="_top">${send}</a></div></div></div></section>`;
  }
  return `<section ${attrs}><div class="wrap">${sectionHead(t(x, "csEyebrow"), t(x, "csTitle"), t(x, "csText"))}
<p class="pm-cs-calm">${e(t(x, "csCalm"))}</p>
${mentor(x)}
<ol class="pm-cs-steps">
<li><h3>${e(t(x, "csStep1"))}</h3>
<label class="pm-cs-drop"><input type="file" accept="image/jpeg,image/png,image/webp" data-cs-file>${ic("camera")}<span data-cs-upload>${e(t(x, "csUpload"))}</span><span data-cs-change hidden>${e(t(x, "csChange"))}</span></label>
<figure class="pm-cs-stage" data-cs-stage hidden><img data-cs-photo alt=""><img data-cs-result alt="${e(t(x, "csAiTag"))}" hidden><span class="pm-cs-tag" data-cs-tag hidden>${e(t(x, "csAiTag"))}</span></figure>
<button type="button" class="btn pm-cs-hold" data-cs-hold hidden>${e(t(x, "csHold"))}</button>
<p class="pm-cs-hint">${e(t(x, "csPhotoHint"))}</p></li>
<li><h3>${e(t(x, "csStep2"))}</h3>${surfaceChips(x)}</li>
<li><h3>${e(t(x, "csStep3"))}</h3>${colorPicker(x, true)}</li>
<li><h3>${e(t(x, "csStep4"))}</h3><button type="button" class="btn btn-dark pm-cs-go" data-cs-go>${ic("sparkle")} ${e(t(x, "csGo"))}</button>
<p class="pm-cs-msg" role="status" aria-live="polite" data-cs-msg data-need="${e(t(x, "csNeedPhoto"))}" data-working="${e(t(x, "csWorking"))}"></p>
<p class="pm-cs-note" data-cs-after hidden>${e(t(x, "csResultNote"))}</p></li>
</ol>
<div class="pm-cs-favs" data-cs-favs hidden><h3>${e(t(x, "csFavs"))}</h3><div class="pm-fav-grid" data-cs-favlist data-remove="${e(t(x, "csRemove"))}"></div><p>${e(t(x, "csFavsNote"))}</p><a class="btn btn-dark" data-cs-send href="${e(quoteFor(x))}" target="_top">${send}</a></div>
${sketch(x, false)}
<p class="pm-cs-note">${e(t(x, "csNote"))}</p></div></section>`;
}

/** The HD studio is drawn by colorStudio(); this block only shows on its own when the template has no Color Studio spot on the page. */
export function colorStudioAi(x: ThemeRenderCtx, studioOnPage = false): string {
  const g = gate(x, "color_studio_ai");
  if (!g.show) return g.card;
  return studioOnPage ? "" : colorStudio(x);
}

// ------------------------------------------------------------------ before and after

/** One draggable before and after slider. */
export function baFigure(x: ThemeRenderCtx, before: string | null, after: string | null, caption: string): string {
  return `<figure class="pm-ba reveal" style="--pos:50%"><div class="pm-ba-frame">
<div class="pm-ba-after">${photo(x, after, slotDef(x, "BA-AFTER"))}</div>
<div class="pm-ba-before">${photo(x, before, slotDef(x, "BA-BEFORE"))}</div>
<span class="pm-ba-line" aria-hidden="true"><span>${ic("arrow-left")}${ic("arrow-right")}</span></span>
<span class="pm-ba-tag b">${e(t(x, "before"))}</span><span class="pm-ba-tag a">${e(t(x, "after"))}</span>
<input type="range" min="0" max="100" value="50" aria-label="${e(`${t(x, "before")} / ${t(x, "after")}`)}"></div>${caption ? `<figcaption>${e(caption)}</figcaption>` : ""}</figure>`;
}

export function beforeAfter(x: ThemeRenderCtx): string {
  const g = gate(x, "gallery_ba");
  if (!g.show) return g.card;
  const pairs = x.theme.pairs;
  if (!pairs.length && !x.preview) return "";
  const one = (b: string | null, a: string | null, cap: string, _i: number) => baFigure(x, b, a, cap);
  const list = pairs.length ? pairs.slice(0, 6).map((p, i) => one(p.before, p.after, p.caption, i)) : [one(null, null, "", 0)];
  return `<section id="before-after"><div class="wrap">${sectionHead(t(x, "baEyebrow"), t(x, "baTitle"), t(x, "baHint"))}<div class="pm-ba-grid">${list.join("")}</div></div></section>`;
}

// ------------------------------------------------------------------ business info, cities, map

export function businessInfo(x: ThemeRenderCtx): string {
  const g = gate(x, "business_info");
  if (!g.show) return g.card;
  const b = x.site.business;
  const card = (icon: string, label: string, value: string, href = "") =>
    value ? `<${href ? `a href="${e(href)}"` : "div"} class="ccard"><span class="ic-box">${ic(icon)}</span><span><small>${e(label)}</small>${e(value)}</span></${href ? "a" : "div"}>` : "";
  const addr = [b.address, [b.city, b.state].filter(Boolean).join(", "), b.zip].filter(Boolean).join(" ");
  const social = (x.site as any).social as { kind: string; url: string }[] | undefined;
  return `<section id="business"><div class="wrap"><div class="split top"><div>${sectionHead(t(x, "contact"), t(x, "bizTitle"))}</div><div class="contact-cards">
${card("phone", t(x, "phone"), b.phone, b.phone ? `tel:${tel(b.phone)}` : "")}${card("mail", t(x, "email"), b.email, b.email ? `mailto:${b.email}` : "")}
${card("house", t(x, "address"), addr)}${card("clock", t(x, "hours"), b.hours)}${card("pin", t(x, "area"), b.serviceArea)}${card("shield", t(x, "license"), b.license)}
${social?.length ? `<div class="pm-social"><small>${e(t(x, "follow"))}</small>${social.map((s) => `<a href="${e(s.url)}" rel="noopener me" target="_blank">${e(s.kind[0].toUpperCase() + s.kind.slice(1))}</a>`).join("")}</div>` : ""}
</div></div></div></section>`;
}

/** Cities from the painter's published city pages, then the service area text. */
export function cityList(x: ThemeRenderCtx): { name: string; href: string }[] {
  const out = x.cityPages.map((c) => ({ name: `${c.name}, ${c.state}`, href: c.href }));
  for (const a of x.site.business.serviceArea.split(/[;\n]|,\s*(?=[A-Z][a-z])/).map((s) => s.trim()).filter((s) => s.length > 1)) {
    if (!out.some((o) => o.name.toLowerCase().startsWith(a.toLowerCase().split(",")[0]))) out.push({ name: a, href: "" });
  }
  return out.slice(0, 30);
}

export function cities(x: ThemeRenderCtx): string {
  const g = gate(x, "cities");
  if (!g.show) return g.card;
  const list = cityList(x);
  if (!list.length) return "";
  const mapLink = (n: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(n)}`;
  return `<section class="band pm-cities" id="cities"><div class="wrap">${sectionHead(t(x, "citiesEyebrow"), t(x, "citiesTitle"))}
<div class="pm-city-grid">${list.map((c) => `<a class="pm-city reveal" href="${e(c.href || mapLink(c.name))}"${c.href ? "" : ' target="_blank" rel="noopener"'}>${ic("pin")}<span>${e(c.name)}</span>${ic("arrow-up-right")}</a>`).join("")}</div></div></section>`;
}

export function mapQuery(x: ThemeRenderCtx): string {
  const b = x.site.business;
  return [b.address, b.city, b.state].filter(Boolean).join(", ") || cityList(x)[0]?.name || "";
}

export function map(x: ThemeRenderCtx, title: string): string {
  const g = gate(x, "maps");
  if (!g.show) return g.card;
  const q = mapQuery(x);
  if (!q) return "";
  const b = x.site.business;
  const pins = [[30, 38, ""], [52, 52, "main"], [68, 30, ""], [78, 66, ""], [20, 70, ""], [45, 24, ""], [62, 78, ""]] as const;
  const chips = cityList(x).slice(0, 12).map((c) => `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.name)}" target="_blank" rel="noopener" data-q="${e(c.name)}">${ic("pin")} ${e(c.name)}</a>`).join("");
  return `<section id="map"><div class="wrap"><div class="map-sec"><div class="reveal"><span class="eyebrow">${e(t(x, "citiesEyebrow"))}</span><h2>${e(title)}</h2>
${chips ? `<div class="city-chips">${chips}</div>` : ""}
<div class="addr">${b.address || b.city ? `<span>${ic("house")} ${e([b.address, [b.city, b.state].filter(Boolean).join(", ")].filter(Boolean).join(", "))}</span>` : ""}${b.phone ? `<a href="tel:${e(tel(b.phone))}">${ic("phone")} ${e(b.phone)}</a>` : ""}${b.hours ? `<span>${ic("clock")} ${e(b.hours)}</span>` : ""}</div>
<p style="margin-top:1.2rem"><a class="btn btn-dark" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}" target="_blank" rel="noopener">${e(t(x, "directions"))} ${ic("arrow-up-right")}</a></p></div>
<div class="map-box reveal d1" data-map data-query="${e(q)}"><div class="map-fallback" role="img" aria-label="${e(`${t(x, "mapNote")}: ${q}`)}"><div class="river"></div>${pins.map(([l, tp, c]) => `<span class="pin ${c}" style="left:${l}%;top:${tp}%">${ic("pin")}</span>`).join("")}</div>
<div class="map-note"><span>${e(q)}</span><a class="btn btn-dark" style="min-height:38px;padding:.6em 1.1em" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" target="_blank" rel="noopener">${e(t(x, "openMaps"))}</a></div></div>
</div></div></section>`;
}

// ------------------------------------------------------------------ forms (leads go to the painter's inbox)

export function leadForm(x: ThemeRenderCtx, source: string, o: { compact?: boolean; cls?: string } = {}): string {
  const f = (name: string, label: string, type = "text", ac = "", req = false) => `<label>${e(label)}<input name="${name}" type="${type}"${ac ? ` autocomplete="${ac}"` : ""}${req ? " required" : ""}></label>`;
  return `<form class="pm-form ${o.cls ?? ""}" data-lead data-source="${e(source)}" data-company="${e(x.company.slug)}" data-endpoint="${e(x.leadEndpoint)}"${x.preview ? " data-preview" : ""} novalidate>
<div class="row two">${f("first", t(x, "firstName"), "text", "given-name", true)}${f("last", t(x, "lastName"), "text", "family-name")}</div>
<div class="row two">${f("email", t(x, "emailField"), "email", "email", true)}${f("phone", t(x, "phoneField"), "tel", "tel")}</div>
${o.compact ? "" : `<div class="row two">${f("zip", t(x, "zip"), "text", "postal-code")}<span></span></div><label>${e(t(x, "details"))}<textarea name="details" rows="3" maxlength="1500"></textarea></label>`}
<input class="pm-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
<label class="consent"><input type="checkbox" name="consent" required> ${e(t(x, "consent"))}</label>
<button class="btn btn-dark" type="submit">${e(t(x, "submit"))} ${ic("arrow-up-right")}</button>
<p class="pm-form-msg" role="status" tabindex="-1" data-ok="${e(t(x, "sent"))}" data-err="${e(t(x, "formErr"))}"></p></form>`;
}

export function estimateRequest(x: ThemeRenderCtx): string {
  const g = gate(x, "estimate_request");
  if (!g.show) return g.card;
  return `<section class="band" id="estimate"><div class="wrap"><div class="split top"><div>${sectionHead(t(x, "erEyebrow"), t(x, "erTitle"))}</div>${leadForm(x, "website-estimate")}</div></div></section>`;
}

export function chatHelper(x: ThemeRenderCtx): string {
  const g = gate(x, "chat_helper");
  if (!g.show) return g.card;
  return `<section class="pm-chat-sec"><div class="wrap"><div class="pm-chat"><div><span class="eyebrow">${ic("quote")} ${e(t(x, "chatTitle"))}</span><p>${e(t(x, "chatText"))}</p></div>
<form class="pm-form pm-chat-form" data-lead data-source="website-question" data-company="${e(x.company.slug)}" data-endpoint="${e(x.leadEndpoint)}"${x.preview ? " data-preview" : ""} novalidate>
<label class="pm-sr" for="chat-q">${e(t(x, "chatPlaceholder"))}</label><textarea id="chat-q" name="details" rows="2" maxlength="1500" placeholder="${e(t(x, "chatPlaceholder"))}" required></textarea>
<div class="row two"><label>${e(t(x, "firstName"))}<input name="first" autocomplete="given-name" required></label><label>${e(t(x, "emailField"))}<input name="email" type="email" autocomplete="email" required></label></div>
<input class="pm-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><input type="hidden" name="consent" value="on">
<button class="btn btn-dark" type="submit">${e(t(x, "chatSend"))} ${ic("arrow-up-right")}</button><p class="pm-form-msg" role="status" tabindex="-1" data-ok="${e(t(x, "sent"))}" data-err="${e(t(x, "formErr"))}"></p></form></div></div></section>`;
}

export function reviewsBlock(x: ThemeRenderCtx, reviewsHtml: (heading: string) => string): string {
  const g = gate(x, "review_request");
  if (!g.show) return g.card;
  const list = x.reviews ?? [];
  const gbp = x.site.business.gbpUrl;
  if (!list.length && !gbp && !x.preview) return "";
  return `<section class="band pm-reviews" id="reviews"><div class="wrap">${sectionHead(t(x, "reviewsEyebrow"), t(x, "reviewsTitle"))}${list.length ? reviewsHtml("") : ""}
<p class="pm-rev-ask">${e(t(x, "reviewsAsk"))}</p>${gbp ? `<p><a class="btn btn-dark" href="${e(gbp)}" target="_blank" rel="noopener">${e(t(x, "reviewsGoogle"))} ${ic("arrow-up-right")}</a></p>` : ""}</div></section>`;
}

/** Gated-only blocks (not built yet): the painter sees a card, visitors see nothing. */
export const soonOnly = (x: ThemeRenderCtx, key: BlockKey) => {
  const g = gate(x, key);
  return g.show ? "" : g.card;
};
