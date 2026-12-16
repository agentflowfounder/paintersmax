import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Rogelio 12/15/2026: "it feels like a loop to sign in". After signing in he was sent back to the sales home page,
// which still says "Sign in". These checks keep the three fixes in place.
const login = readFileSync(new URL("../public/login.html", import.meta.url), "utf8");
const dash = readFileSync(new URL("../public/dashboard.html", import.meta.url), "utf8");
const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
const nav = readFileSync(new URL("../public/nav.js", import.meta.url), "utf8");

// The same rule the sign-in page uses to decide which pages are worth coming back to.
function keepsNext(nx: string): boolean {
  const m = login.match(/if\(nx&&(.+?)\)localStorage\.setItem\('pm_next'/);
  assert.ok(m, "the sign-in page still saves pm_next");
  return new Function("nx", `return !!(nx&&${m![1]});`)(nx) as boolean;
}

test("signing in from the home page or a sales page does not send you back there", () => {
  for (const p of ["/", "/?lang=es", "/features", "/pricing", "/instant-quote", "/terms", "/es", "/security"]) assert.equal(keepsNext(p), false, p);
  for (const p of ["/jobs", "/app", "/credits", "/admin", "/calendar"]) assert.equal(keepsNext(p), true, p);
});

test("Home never bounces back to the sales home page", () => {
  assert.match(dash, /!\/\^\\\/\(\\\?\|#\|\$\)\/\.test\(nx\.p\)/);
});

test("an already signed-in window skips the sign-in form", () => {
  assert.match(login, /location\.replace\(gx&&gx\.p&&Date\.now\(\)-gx\.t<3600000\?gx\.p:'\/dashboard'\)/);
  assert.match(login, /stay=1/);
});

test("paintersmax.app opens the app when signed in, and /?site=1 still shows the sales page", () => {
  assert.match(index, /pathname === "\/" && request\.method === "GET" && hasSessionCookie\(request\) && !new URL\(request\.url\)\.searchParams\.has\("site"\)/);
  assert.match(index, /location: "\/dashboard"/);
});

test("app pages offer a home-screen icon that opens the app", () => {
  const mf = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
  assert.match(mf.start_url, /^\/dashboard/);
  assert.equal(mf.display, "standalone");
  assert.match(nav, /manifest\.webmanifest/);
  assert.match(nav, /apple-touch-icon\.png/);
});

import { signInLinkPage } from "../src/auth.ts";

test("opening the link in the same browser signs in by itself; a scanner still needs the tap", async () => {
  const t = "b".repeat(64);
  const html = await signInLinkPage(t, "ready", "en", { email: "T@x.com", company: "Tyler" }).text();
  assert.match(html, /pm_link_at/);
  assert.match(html, /e==="t@x\.com"/);
  assert.match(html, /<button type="submit">Sign in<\/button>/);
  const noWho = await signInLinkPage(t, "ready", "en", null).text();
  assert.doesNotMatch(noWho, /pm_link_at/);
  const evil = await signInLinkPage(t, "ready", "en", { email: "a</script><b>@x.com", company: "x" }).text();
  assert.doesNotMatch(evil, /e==="a<\/script>/);
  assert.match(login, /localStorage\.setItem\('pm_link_at'/);
});

test("the sign-in page sends a signed-in browser to Home from the server too", () => {
  assert.match(index, /pathname === "\/login" && request\.method === "GET" && hasSessionCookie\(request\)/);
  assert.doesNotMatch(index, /refreshSession/);
});
