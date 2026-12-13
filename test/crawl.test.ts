import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanAiTrain, closedRobots, isMarketingHost, isOpenSite, isPreviewHost, marketingRobots, NOINDEX, publishedRobots, TRAINING_BOTS, withNoindex } from "../src/crawl.ts";
import { canPublish, DOOR_LIMITS, firstDraft, type Site } from "../src/sitecore.ts";
import { renderWithTemplate } from "../src/sitetemplates.ts";
import { findSamplePhotos, sampleBlockers } from "../src/samplephotos.ts";
import { isShowcase, SHOWCASE_LIMITS } from "../src/showcase.ts";

test("D33: Free has no public website; every paid door may publish", () => {
  assert.equal(canPublish("free"), false);
  for (const d of ["launch", "grow", "signature"] as const) assert.equal(canPublish(d), true);
});

test("D36: the marketing site is open to search and AI, with AI training allowed", () => {
  const r = marketingRobots();
  assert.match(r, /^User-agent: \*$/m);
  assert.match(r, /Content-Signal: search=yes, ai-input=yes, ai-train=yes/);
  assert.match(r, /^Allow: \/$/m);
  for (const p of ["/api/", "/admin", "/q/", "/portal/"]) assert.ok(r.includes(`Disallow: ${p}\n`), p);
  assert.ok(r.includes("Sitemap: https://paintersmax.app/sitemap.xml"));
  assert.ok(!TRAINING_BOTS.some((b) => r.includes(b)), "no bot is blocked on marketing pages");
  assert.ok(isMarketingHost("paintersmax.app") && isMarketingHost("www.paintersmax.app"));
  assert.ok(!isMarketingHost("rivera.paintersmax.app"));
});

test("D36: drafts, demos and preview builds are closed", () => {
  const r = closedRobots();
  assert.match(r, /^Disallow: \/$/m);
  assert.match(r, /ai-train=no/);
  assert.ok(isPreviewHost("pr-54-paintersmax-site.agentflowfounder.workers.dev"));
  assert.ok(!isPreviewHost("paintersmax.app"));
  const base = { exists: true, slug: "rivera", live: true, door: "launch" as const, aiTrain: true };
  assert.equal(isOpenSite(base), true);
  assert.equal(isOpenSite({ ...base, live: false }), false, "never published (draft)");
  assert.equal(isOpenSite({ ...base, door: "free" }), false, "Free has no public site (D33)");
  assert.equal(isOpenSite({ ...base, slug: "demo-local-pro" }), false, "tier demo sites");
  assert.equal(isOpenSite({ ...base, exists: false }), false);
});

test("D36: a closed answer carries the noindex header, a redirect is left alone", () => {
  assert.equal(withNoindex(new Response("hi")).headers.get("x-robots-tag"), NOINDEX);
  assert.equal(withNoindex(new Response(null, { status: 302, headers: { location: "https://paintersmax.app/login" } })).headers.get("x-robots-tag"), null);
});

test("D41: AI training is on by default; off blocks only the training crawlers", () => {
  assert.equal(cleanAiTrain(null).on, true);
  assert.equal(cleanAiTrain({}).on, true);
  assert.equal(cleanAiTrain({ on: false }).on, false);
  const on = publishedRobots("https://rivera.paintersmax.app/", true);
  assert.match(on, /ai-train=yes/);
  assert.ok(!on.includes("GPTBot"));
  assert.ok(on.includes("Sitemap: https://rivera.paintersmax.app/sitemap.xml"));
  const off = publishedRobots("https://rivera.paintersmax.app", false);
  assert.match(off, /search=yes, ai-input=yes, ai-train=no/);
  for (const b of TRAINING_BOTS) assert.ok(off.includes(`User-agent: ${b}\n`), b);
  // Search and AI-answer crawlers keep the open group.
  for (const b of ["Googlebot", "Bingbot", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"]) assert.ok(!off.includes(b), b);
  assert.match(off, /^User-agent: \*\n.*\nAllow: \//m);
});

const site = (): Site => firstDraft({ name: "Rivera Painting", phone: "(903) 555-0100", email: "hi@rivera.example", city: "Tyler", state: "TX", trades: ["interior"], cities: ["Tyler, TX"], insured: true, warrantyMonths: 24, lang: "en" }, DOOR_LIMITS.launch);
const drawAll = (s: Site, reg: any) =>
  s.pages.map((page) => renderWithTemplate({ site: s, page, company: { id: 7, slug: "rivera", name: "Rivera Painting" }, origin: "https://rivera.paintersmax.app", link: (p) => p, quoteHref: "/quote", photoSrc: (id) => `/site-photo/7/${id}`, cityPages: [], reviews: [] }, { reg, door: "launch", balance: null, langHref: "/" }));

test("D37: a template's stock photo blocks publishing until the painter's own photo replaces it", () => {
  const s = site();
  s.template = "sunset-sand";
  const reg = { "sunset-sand": { slotImages: { "HOME-HERO": "site-templates/sunset-sand/abc123.webp" } } };
  const hits = findSamplePhotos(drawAll(s, reg), s, 7);
  assert.deepEqual(hits.slots, ["HOME-HERO"]);
  assert.equal(sampleBlockers(hits).length, 2);
  // The painter's own photo in that space: no sample left.
  s.photos.push({ id: "aaaabbbbccccdddd", alt: "Living room", w: 1920, h: 1200, bytes: 1000, at: "2026-12-13" });
  s.themes["sunset-sand"] = { ...(s.themes["sunset-sand"] ?? {}), slots: { "HOME-HERO": "aaaabbbbccccdddd" } } as any;
  const after = findSamplePhotos(drawAll(s, reg), s, 7);
  assert.deepEqual(after, { slots: [], ai: [] });
  assert.deepEqual(sampleBlockers(after), []);
  // No stock photos set at all: nothing to block.
  assert.deepEqual(findSamplePhotos(drawAll(site(), {}), site(), 7), { slots: [], ai: [] });
});

test("D37: a picture made with the AI tool blocks publishing while it is on the site", () => {
  const html = ['<img src="/site-photo/7/aiaiaiaiaiaiaiai" alt="x">'];
  const s = { photos: [{ id: "aiaiaiaiaiaiaiai", alt: "", w: 1, h: 1, bytes: 1, at: "", ai: true }, { id: "ownownownownown1", alt: "", w: 1, h: 1, bytes: 1, at: "" }] };
  assert.deepEqual(findSamplePhotos(html, s, 7).ai, ["aiaiaiaiaiaiaiai"]);
  assert.match(sampleBlockers({ slots: [], ai: ["x"] })[0], /made with AI/);
  // Saved but not used on any page: no block.
  assert.deepEqual(findSamplePhotos(['<img src="/site-photo/7/ownownownownown1">'], s, 7).ai, []);
});

test("D44: dfwpainters.pro has tighter limits on its forms and AI tools", () => {
  assert.ok(isShowcase("dfw-painters"));
  assert.ok(!isShowcase("rivera") && !isShowcase(null));
  for (const [k, l] of Object.entries(SHOWCASE_LIMITS)) {
    assert.ok(l.visitor > 0 && l.burst >= l.visitor && l.day >= l.burst, k);
  }
  // Tighter than a normal site's per-visitor caps (quote 10, lead 20 a day).
  assert.ok(SHOWCASE_LIMITS.quote.visitor < 10 && SHOWCASE_LIMITS.lead.visitor < 20);
});
