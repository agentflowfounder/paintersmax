import test from "node:test";
import assert from "node:assert/strict";
import { passBanner, serveColorStudioPage } from "../src/colorpage.ts";

/** A tiny database: one company on a plan, an optional live test link, no published site. */
function envFor(slug: string, plan: string, pass?: string) {
  const passes = pass ? [{ code: pass, by: "owner", created: "2026-12-15T00:00:00Z", expires: "2099-01-01T00:00:00Z", hd: 10, total: 40 }] : [];
  const first = async (sql: string, args: unknown[]) => {
    if (sql.includes("FROM companies")) return args[0] === slug ? { id: 7, slug, name: "Test Painters", plan, settings: "{}", notify_email: null, created_at: "2026-12-01" } : null;
    if (sql.includes("app_settings") && args[0] === "studiopass") return { value: JSON.stringify(passes) };
    return null;
  };
  const stmt = (sql: string) => ({ bind: (...args: unknown[]) => ({ first: () => first(sql, args), all: async () => ({ results: [] }) }), first: () => first(sql, []), all: async () => ({ results: [] }) });
  return { DB: { prepare: stmt } } as any;
}

const get = (env: any, slug: string, q = "") => serveColorStudioPage(env, slug, new URL(`https://${slug}.paintersmax.app/color-studio${q}`));

test("color studio page: every paid plan has it, even with no published website", async () => {
  const lp = await (await get(envFor("tyler-painters", "starter"), "tyler-painters"))!.text();
  assert.match(lp, /id="color-studio"/);
  assert.match(lp, /data-hd="1"/);
  assert.doesNotMatch(lp, /Test link/);
  const ct = await (await get(envFor("tyler-painters", "basic"), "tyler-painters"))!.text();
  assert.match(ct, /data-hd="1"/);
  assert.match(ct, /name="robots" content="noindex"/);
});

test("color studio page: Free has it too, with the smallest limits; test links only count on test companies", async () => {
  const html = await (await get(envFor("arlington-painters", "free"), "arlington-painters"))!.text();
  assert.match(html, /id="color-studio"/);
  assert.match(html, /data-hd="1"/);
  assert.doesNotMatch(html, /Test link/);
  const t = await (await get(envFor("arlington-painters", "free", "abcdefghjkmn"), "arlington-painters", "?pass=abcdefghjkmn"))!.text();
  assert.match(t, /Test link: Free/);
  const other = await (await get(envFor("someone-else", "free", "abcdefghjkmn"), "someone-else", "?pass=abcdefghjkmn"))!.text();
  assert.doesNotMatch(other, /Test link/);
  assert.equal(await get(envFor("tyler-painters", "free"), "nobody"), null);
});

test("color studio page: the test link banner names the plan and its limits", async () => {
  const html = await (await get(envFor("denton-painters-pro", "pro", "abcdefghjkmn"), "denton-painters-pro", "?pass=abcdefghjkmn&lang=es"))!.text();
  assert.match(html, /Enlace de prueba: Commercial/);
  assert.match(html, /lang="es"/);
  assert.match(passBanner("launch", "en"), /Each visitor: 3 HD pictures and 20 mentor messages a day\. This company: 10 HD pictures and 150/);
  assert.match(passBanner("free", "en"), /This company: 3 HD pictures and 30 mentor/);
});
