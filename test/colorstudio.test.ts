import test from "node:test";
import assert from "node:assert/strict";
import { ALL_COLORS, colorById, FAMILIES, PALETTES, POPULAR, SURFACE_LABELS } from "../src/colorlib.ts";
import { cleanColorRequest, repaintPrompt, SURFACES } from "../src/colors.ts";
import { handleStudioHd, HD_TEXT } from "../src/colorstudio.ts";
import { VISITOR_DAILY } from "../src/usage.ts";
import { canPublish, DOOR_LIMITS, firstDraft } from "../src/sitecore.ts";
import { renderWithTemplate } from "../src/sitetemplates.ts";
import type { Door } from "../src/sitetheme.ts";

const img = "data:image/jpeg;base64,AAAA";

// Well-known paint brand color names. Our library must use its own plain names (src/colorlib.ts).
const BRAND_NAMES = ["agreeable gray", "alabaster", "accessible beige", "repose gray", "sea salt", "naval", "iron ore", "tricorn black", "pure white", "chantilly lace", "edgecomb gray", "revere pewter", "palladian blue", "kendall charcoal", "hale navy", "white dove", "simply white", "swiss coffee", "evergreen fog", "mindful gray", "urbane bronze", "classic gray", "pale oak", "greek villa", "snowbound", "extra white", "dover white", "shoji white"];

test("color library: plenty of colors, our own names, valid and unique", () => {
  assert.ok(ALL_COLORS.length >= 60, `only ${ALL_COLORS.length} colors`);
  assert.equal(new Set(ALL_COLORS.map((c) => c.id)).size, ALL_COLORS.length);
  assert.equal(new Set(ALL_COLORS.map((c) => c.hex)).size, ALL_COLORS.length);
  for (const c of ALL_COLORS) {
    assert.match(c.hex, /^#[0-9A-F]{6}$/);
    assert.ok(c.es && c.en);
    assert.doesNotMatch(c.en, /\d|sherwin|benjamin|behr|valspar|ppg/i);
    assert.ok(!BRAND_NAMES.includes(c.en.toLowerCase()), `${c.en} is a brand color name`);
  }
  assert.ok(FAMILIES.length >= 6);
});

test("color library: popular rows and color sets point at real colors and real surfaces", () => {
  for (const k of Object.keys(SURFACES)) {
    assert.ok(SURFACE_LABELS[k as keyof typeof SURFACES], k);
    assert.ok(POPULAR[k as keyof typeof SURFACES].length >= 6, k);
    for (const id of POPULAR[k as keyof typeof SURFACES]) colorById(id);
  }
  for (const p of PALETTES) {
    assert.ok(p.parts.length >= 2 && p.parts.length <= 3, p.id);
    assert.equal(new Set(p.parts.map((q) => q.surface)).size, p.parts.length, p.id);
    for (const q of p.parts) {
      colorById(q.color);
      assert.equal(!!SURFACE_LABELS[q.surface].outside, p.outside, `${p.id} mixes inside and outside`);
    }
  }
  assert.ok(PALETTES.some((p) => p.outside) && PALETTES.some((p) => !p.outside));
});

test("a color set paints up to 3 parts in one picture", () => {
  const r = cleanColorRequest({ image: img, hex: "#bdb3a3", surface: "walls", extra: [{ surface: "trim", hex: "#efe7d8" }, { surface: "walls", hex: "#000000" }, { surface: "roof", hex: "#000000" }, { surface: "doors", hex: "#6f879a" }, { surface: "ceiling", hex: "#ffffff" }] }) as any;
  // The first two entries are read; a repeat of the main part is dropped.
  assert.deepEqual(r.extra, [{ surface: "trim", hex: "#EFE7D8" }]);
  const r2 = cleanColorRequest({ image: img, hex: "#bdb3a3", surface: "walls", extra: [{ surface: "trim", hex: "#efe7d8" }, { surface: "doors", hex: "#6f879a" }] }) as any;
  assert.equal(r2.extra.length, 2);
  assert.equal((cleanColorRequest({ image: img, hex: "#bdb3a3", surface: "walls" }) as any).extra, undefined);
  const p = repaintPrompt(r2.hex, r2.surface, r2.extra);
  assert.match(p, /Repaint the interior walls in this photo with the paint color #BDB3A3/);
  assert.match(p, /Also repaint the trim, baseboards and door and window casings with the paint color #EFE7D8/);
  assert.match(p, /Also repaint the doors with the paint color #6F879A/);
  assert.match(p, /Change only those surfaces/);
  assert.match(repaintPrompt("#BDB3A3", "walls"), /Change only that surface\./);
});

test("visitors get 3 HD pictures a day per site", () => {
  assert.equal(VISITOR_DAILY.color_repaint, 3);
  for (const L of ["en", "es"] as const) for (const v of Object.values(HD_TEXT[L])) assert.doesNotMatch(v, /credit|crédito|plan/i);
});

test("the HD endpoint refuses other sites, bad requests and unknown companies before any AI call", async () => {
  const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } } as any;
  const req = (body: unknown, headers: Record<string, string> = {}) => new Request("https://rivera.paintersmax.app/api/studio/hd", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  assert.equal((await handleStudioHd(new Request("https://rivera.paintersmax.app/api/studio/hd"), env)).status, 404);
  assert.equal((await handleStudioHd(req({ companySlug: "rivera", image: img, hex: "#BDB3A3", surface: "walls" }, { "sec-fetch-site": "cross-site" }), env)).status, 403);
  assert.equal((await handleStudioHd(req({ companySlug: "rivera", image: img, hex: "blue", surface: "walls" }), env)).status, 400);
  assert.equal((await handleStudioHd(req({ companySlug: "nobody", image: img, hex: "#BDB3A3", surface: "walls" }, { "sec-fetch-site": "same-origin" }), env)).status, 404);
});

const site = () => {
  const s = firstDraft({ name: "Rivera Painting", phone: "(903) 555-0100", email: "hi@rivera.example", city: "Tyler", state: "TX", trades: ["interior"], cities: ["Tyler, TX"], insured: true, warrantyMonths: 24, lang: "en" }, DOOR_LIMITS.grow);
  s.template = "sunset-sand";
  return s;
};
const home = (door: Door, uiLang: "en" | "es" = "en", balance: number | null = null) => {
  const s = site();
  const page = s.pages.find((p) => p.kind === "home")!;
  return renderWithTemplate({ site: s, page, company: { id: 7, slug: "rivera", name: "Rivera Painting" }, origin: "https://rivera.paintersmax.app", link: (p) => p, quoteHref: "/quote", photoSrc: (id) => `/site-photo/7/${id}`, cityPages: [], reviews: [] }, { reg: {}, door, balance, langHref: "/", uiLang });
};

test("Color Studio: the HD picture on your own photo comes first, the quick sketch last", () => {
  assert.ok(canPublish("grow"));
  const h = home("grow");
  assert.equal(h.split('id="color-studio"').length - 1, 1, "one studio per page");
  assert.match(h, /data-hd="1"/);
  const upload = h.indexOf("data-cs-file"), go = h.indexOf("data-cs-go"), sketch = h.indexOf('class="pm-cs-sketch"');
  assert.ok(upload > 0 && go > upload && sketch > go, "photo, then HD button, then the folded sketch");
  assert.match(h, /<details class="pm-cs-sketch"><summary>No photo handy\? Try a quick sketch<\/summary>/);
  assert.match(h, /Picking a color is the hard part/);
  assert.match(h, /data-surface="cabinets"/);
  assert.match(h, /data-surface="front_door"/);
  assert.match(h, /class="pm-set"/);
  assert.ok((h.match(/class="pm-sw2"/g) ?? []).length >= ALL_COLORS.length, "every color is in the grid");
  assert.match(h, /Send my favorite colors to Rivera Painting/);
  assert.doesNotMatch(h, /Sherwin|Benjamin Moore|Behr|Valspar/);
});

test("Color Studio: every door has HD; with no credits left it falls back to the compact grid and the sample room", () => {
  for (const d of ["free", "launch", "grow", "signature"] as Door[]) assert.match(home(d), /data-hd="1"/, d);
  const h = home("launch", "en", 0);
  assert.doesNotMatch(h, /data-hd="1"/);
  assert.doesNotMatch(h, /data-cs-file/);
  assert.doesNotMatch(h, /<details class="pm-cs-sketch">/);
  assert.match(h, /class="pm-room"/);
  assert.match(h, /class="pm-sw2"/);
});

test("Color Studio: Spanish screen is all Spanish", () => {
  const h = home("grow", "es");
  assert.match(h, /Escoger el color es lo más difícil/);
  assert.match(h, /Hacer mi foto HD/);
  assert.match(h, /data-name="Gris beige"/);
  assert.doesNotMatch(h, /Make my HD picture|Picking a color/);
});
