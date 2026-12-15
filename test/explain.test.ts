import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { SCREENS, itemKey, screenForPath, screenById } from "../src/explain-screens.ts";
import { EXPLAIN_ITEMS } from "../src/explain-items.ts";
import { buildScreen, cleanCounts, cleanText, knownKey, placeholder } from "../src/explain.ts";

test("item keys are stable, plain and short", () => {
  assert.equal(itemKey("button", "Create client and email sign-in link"), "button:create-client-and-email-sign-in-link");
  assert.equal(itemKey("field", "Teléfono (opcional)"), "field:telefono-opcional");
  assert.equal(itemKey("button", "  ...  "), "");
  assert.ok(itemKey("box", "x".repeat(200)).length <= "box:".length + 60);
});

test("every screen has a page file, a full link and things to explain", () => {
  const ids = new Set<string>();
  for (const sc of SCREENS) {
    assert.ok(!ids.has(sc.id), "duplicate screen " + sc.id);
    ids.add(sc.id);
    assert.ok(sc.title.en && sc.title.es && sc.summary.en && sc.summary.es, sc.id + " needs both languages");
    for (const f of sc.files) assert.ok(existsSync(new URL(`../public/${f}`, import.meta.url)), `${sc.id}: missing public/${f}`);
    assert.ok((EXPLAIN_ITEMS[sc.id] ?? []).length > 0, sc.id + " has nothing listed");
  }
});

test("the button list matches the pages (run tools/explain-scan.mjs after changing buttons)", () => {
  execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "tools/explain-scan.mjs", "--check"], { cwd: new URL("..", import.meta.url), stdio: "pipe" });
});

test("the button list never holds emails, links, phone numbers or code", () => {
  for (const [id, list] of Object.entries(EXPLAIN_ITEMS)) {
    for (const [, label] of list) {
      assert.doesNotMatch(label, /@|https?:|\$\{|\d{3}[-) ]\d{3}|[<>{}]/, `${id}: ${label}`);
    }
  }
});

test("page addresses find their screen", () => {
  assert.equal(screenForPath("/jobs")?.id, "jobs");
  assert.equal(screenForPath("/jobs/")?.id, "jobs");
  assert.equal(screenForPath("/analysis.html")?.id, "pulse");
  assert.equal(screenForPath("/admin")?.id, "admin");
  assert.equal(screenForPath("/explain"), null);
  assert.equal(screenById("admin")?.admin, true);
  assert.equal(screenById("jobs")?.admin, undefined);
});

test("placeholders read in one language at a time", () => {
  const en = placeholder("button", "Save", "Jobs", "en");
  const es = placeholder("button", "Guardar", "Trabajos", "es");
  assert.match(en, /“Save” button on the Jobs screen/);
  assert.match(es, /^Botón “Guardar”, en la pantalla Trabajos/);
  assert.doesNotMatch(es, /screen|button/);
});

test("an explainer page uses the owner's text when written, else the placeholder", () => {
  const sc = screenById("admin")!;
  const first = EXPLAIN_ITEMS.admin.find(([k]) => k === "button")!;
  const key = itemKey(first[0], first[1]);
  const text = cleanText({ summary: { en: "Run PaintersMax from here." }, items: { [key]: { en: "Real words.", es: "Palabras reales." } } });
  const en = buildScreen(sc, text, { [key]: 3 }, "en");
  assert.equal(en.summary, "Run PaintersMax from here.");
  assert.equal(en.link, "https://paintersmax.app/admin");
  const it = en.items.find((i) => i.key === key)!;
  assert.equal(it.text, "Real words.");
  assert.equal(it.written, true);
  assert.equal(it.opened, 3);
  assert.equal(en.written, 1);
  const es = buildScreen(sc, cleanText(null), {}, "es");
  assert.equal(es.summary, sc.summary.es);
  assert.ok(es.items.every((i) => !i.written && i.text.includes("pantalla Administración")));
  assert.ok(en.sections.some((s) => s.label === "Clients"), "admin tabs are listed as sections");
});

test("saved text and counts are cleaned", () => {
  const t = cleanText({ items: { "button:ok": { en: "x".repeat(5000) }, "bad key!": { en: "no" }, "link:empty": { en: "", es: "" } } });
  assert.deepEqual(Object.keys(t.items), ["button:ok"]);
  assert.equal(t.items["button:ok"].en.length, 1500);
  const c = cleanCounts({ jobs: { "button:save": 4, "button:neg": -1, "nope": 2 }, notascreen: { "button:x": 1 } });
  assert.deepEqual(c, { jobs: { "button:save": 4 } });
});

test("only built-in items can be counted or edited", () => {
  const [kind, label] = EXPLAIN_ITEMS.jobs[0];
  assert.equal(knownKey("jobs", itemKey(kind, label)), true);
  assert.equal(knownKey("jobs", "link:ana-perez"), false);
  assert.equal(knownKey("nope", itemKey(kind, label)), false);
});
