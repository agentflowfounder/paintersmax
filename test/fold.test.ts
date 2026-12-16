import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Rogelio 12/15/2026: "Apply rule globally to all pages": boxes start folded on every app and admin page.
const fold = readFileSync(new URL("../public/fold.js", import.meta.url), "utf8");

test("fold.js parses and keeps its safety rules", () => {
  new Function(fold);
  assert.match(fold, /cs\.length \+ ss\.length < 2/); // a page with one box stays open
  assert.match(fold, /groups\.shift\(\)/); // the first section (title and key numbers) stays open
  assert.match(fold, /addEventListener\('invalid'/); // a field with a problem opens its box
  assert.match(fold, /\[data-nofold\]/);
  assert.match(fold, /content:"\\\\25BE"/);
});

test("every app page (menu) and every admin page loads fold.js", () => {
  const nav = readFileSync(new URL("../public/nav.js", import.meta.url), "utf8");
  assert.match(nav, /'\/fold\.js'/);
  const pub = new URL("../public/", import.meta.url);
  for (const f of readdirSync(pub).filter((n) => /admin\.html$|^studio-pass\.html$/.test(n))) {
    assert.match(readFileSync(new URL(f, pub), "utf8"), /\/fold\.js/, f);
  }
});

test("forms and what-needs-you-now boxes never fold (Rogelio 12/15: keep forms alive, keep relative information present)", () => {
  assert.match(fold, /var FIELDS = 'form,input:not\(\[type=hidden\]\),select,textarea'/);
  assert.match(fold, /attention\|needs you\|today\|coming up\|leads\|sign-\?ups/);
  const js = readFileSync(new URL("../public/admincp.js", import.meta.url), "utf8");
  assert.match(js, /FOLD_KEEP = \{ 'Sign-ups this week': 1, 'Needs attention': 1, 'Clients': 1, 'Add a client': 1/);
});
