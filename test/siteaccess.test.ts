import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sitesAccess } from "../src/adminroles.ts";

test("view as: only admin roles allowed on Sites may open or change a client's site", () => {
  assert.equal(sitesAccess("owner", "GET"), true);
  assert.equal(sitesAccess("owner", "POST"), true);
  assert.equal(sitesAccess("support", "POST"), true);
  assert.equal(sitesAccess("readonly", "GET"), true);
  assert.equal(sitesAccess("readonly", "POST"), false);
  assert.equal(sitesAccess("sales", "GET"), false);
  assert.equal(sitesAccess("billing", "GET"), false);
  assert.equal(sitesAccess(null, "GET"), false);
  assert.equal(sitesAccess(undefined, "POST"), false);
});

test("sign-up page sends ?src= (the Agent Flow Start buttons) and still falls back to utm_source", () => {
  const html = readFileSync(new URL("../public/start.html", import.meta.url), "utf8");
  assert.match(html, /src: Q\.get\('src'\) \|\| Q\.get\('utm_source'\) \|\| ''/);
});
