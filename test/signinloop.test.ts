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
