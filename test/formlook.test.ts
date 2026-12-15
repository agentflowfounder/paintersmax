import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPageForm, cleanSite, DOOR_LIMITS } from "../src/sitecore.ts";
import { keepPageForms } from "../src/sitebuilder.ts";
import { renderQuotePage } from "../src/settings.ts";
import { quoteFor } from "../templates/_shared/blocks.ts";
import { readFileSync } from "node:fs";

const photos = [{ id: "aaaaaaaaaaaa1111", alt: "Porch", w: 10, h: 10, bytes: 1, at: "" }];

test("a service page keeps a valid form look; bad values are dropped", () => {
  const ids = new Set(["aaaaaaaaaaaa1111"]);
  assert.deepEqual(cleanPageForm({ bg: "aaaaaaaaaaaa1111", yt: "https://youtu.be/dQw4w9WgXcQ", job: "exterior" }, ids), { bg: "aaaaaaaaaaaa1111", yt: "dQw4w9WgXcQ", job: "exterior" });
  assert.equal(cleanPageForm({ bg: "notmine00000000", yt: "nope", job: "roofing" }, ids), undefined);
  assert.equal(cleanPageForm(undefined, ids), undefined);
});

test("only service pages carry a form look", () => {
  const r = cleanSite({ photos, pages: [
    { kind: "home", nav: "Home", blocks: [], form: { job: "interior" } },
    { kind: "service", nav: "Cabinets", blocks: [], form: { bg: "aaaaaaaaaaaa1111", job: "interior" } },
  ] }, DOOR_LIMITS.launch, "launch");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.site.pages.find((p) => p.kind === "home")?.form, undefined);
  assert.deepEqual(r.site.pages.find((p) => p.kind === "service")?.form, { bg: "aaaaaaaaaaaa1111", yt: "", job: "interior" });
});

test("a Free painter's save cannot change a form look set by Agent Flow", () => {
  const cur: any = { pages: [{ id: "s1", kind: "service", form: { bg: "aaaaaaaaaaaa1111", yt: "", job: "both" } }, { id: "s2", kind: "service" }] };
  const merged: any = { pages: [{ id: "s1", kind: "service", form: { bg: "", yt: "dQw4w9WgXcQ", job: "" } }, { id: "s2", kind: "service", form: { job: "interior" } }] };
  keepPageForms(merged, cur);
  assert.deepEqual(merged.pages[0].form, { bg: "aaaaaaaaaaaa1111", yt: "", job: "both" });
  assert.equal(merged.pages[1].form, undefined);
});

test("the quote page draws the page's video background, picked service and Sample photo note", () => {
  const tpl = readFileSync(new URL("../public/q-template.html", import.meta.url), "utf8");
  const html = renderQuotePage(tpl, { slug: "rivera", name: "Rivera" }, { formBg: "/site-photo/1/aaaaaaaaaaaa1111" }, null, "", { bgVideo: "dQw4w9WgXcQ", job: "exterior", sample: true });
  assert.match(html, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?autoplay=1&amp;mute=1/);
  assert.match(html, /const START='exterior'/);
  assert.match(html, /Sample photo/);
  const plain = renderQuotePage(tpl, { slug: "rivera", name: "Rivera" }, {}, null, "", { bgVideo: "bad\"id", job: "roofing", sample: true });
  assert.doesNotMatch(plain, /class="bgv"/);
  assert.match(plain, /const START=''/);
  assert.doesNotMatch(plain, /Sample photo<\/p>/);
  assert.doesNotMatch(plain, /\{\{[A-Z]+\}\}/);
});

test("a themed service page asks the form for its own look", () => {
  const x: any = { page: { kind: "service", id: "s1" }, quoteHref: "/quote" };
  assert.equal(quoteFor(x), "/quote?page=s1");
  assert.equal(quoteFor({ ...x, quoteHref: "/q/rivera?lang=es" }), "/q/rivera?lang=es&page=s1");
  assert.equal(quoteFor({ ...x, page: { kind: "home", id: "h" } }), "/quote");
});

test("blocked estimates show a clear screen with the painter's phone and email", () => {
  const tpl = readFileSync(new URL("../public/q-template.html", import.meta.url), "utf8");
  const html = renderQuotePage(tpl, { slug: "rivera", name: "Rivera" }, {}, null, "", { phone: "(903) 555-0100", email: "hi@rivera.com" });
  assert.match(html, /href="tel:9035550100">Call \(903\) 555-0100</);
  assert.match(html, /href="mailto:hi@rivera.com"/);
  for (const code of ["duplicate", "visitor", "company", "paused"]) assert.match(tpl, new RegExp(`\\n\\s*${code}:\\[`));
  const bad = renderQuotePage(tpl, { slug: "rivera", name: "Rivera" }, {}, null, "", { phone: "12", email: "x\"@y" });
  assert.doesNotMatch(bad, /tel:|mailto:x/);
});

test("portal tells the customer how many photos they can still add, and locks at the limit", async () => {
  const { renderPortal } = await import("../src/portal.ts");
  const base: any = { es: false, company: "T", phone: "", email: "", customer: "R", title: "x", stage: "lead", docs: [], signed: {}, pendingSign: [], proofUrl: null, token: "abc" };
  assert.match(renderPortal({ ...base, photos: [1, 2, 3] }), /You can add 9 more photos \(up to 12 per project\)/);
  const full = renderPortal({ ...base, photos: Array.from({ length: 12 }, (_, i) => i + 1) });
  assert.match(full, /id="ph"[^>]* disabled/);
  assert.match(full, /the most for one project/);
});
