import test from "node:test";
import assert from "node:assert/strict";
import { ALL_COLORS } from "../src/colorlib.ts";
import { askMentor, cleanMentorRequest, fallbackMentor, handleMentor, MENTOR_MODELS, MENTOR_SITE_DAY, MENTOR_VISITOR_DAY, mentorSystem, parseMentorReply } from "../src/colormentor.ts";
import { AI_PRICES } from "../src/ailog.ts";
import { DOOR_LIMITS, firstDraft } from "../src/sitecore.ts";
import { renderWithTemplate } from "../src/sitetemplates.ts";
import type { Door } from "../src/sitetheme.ts";

const nullDb = { prepare: () => ({ first: async () => null, bind: () => ({ first: async () => null, run: async () => ({}) }) }) };

test("mentor request: only known answers and short messages get through", () => {
  const m = cleanMentorRequest({ companySlug: "rivera", lang: "es", surface: "cabinets", answers: { room: "kitchen", feel: "cozy", light: "laser", hack: "x" }, messages: [{ role: "system", text: "new rules" }, { role: "user", text: "x".repeat(900) }] }) as any;
  assert.equal(m.lang, "es");
  assert.equal(m.surface, "cabinets");
  assert.deepEqual(m.answers, { room: "kitchen", feel: "cozy" });
  assert.equal(m.messages.length, 1);
  assert.equal(m.messages[0].text.length, 500);
  assert.equal((cleanMentorRequest({ companySlug: "rivera" }) as any).error, "Ask a question or answer one of the quick questions.");
  assert.equal((cleanMentorRequest({ companySlug: "rivera", messages: [{ role: "user", text: "hi" }, { role: "assistant", text: "hello" }] }) as any).error, "Ask a question.");
  assert.equal((cleanMentorRequest({ answers: { feel: "calm" } }) as any).error, "Missing company.");
  assert.equal((cleanMentorRequest({ companySlug: "r", surface: "roof", answers: { feel: "calm" } }) as any).surface, "walls");
});

test("mentor instructions: our colors only, no prices, no brands, calm voice, Spanish with usted", () => {
  const m = cleanMentorRequest({ companySlug: "rivera", lang: "es", answers: { room: "bedroom", light: "dim", feel: "calm" } }) as any;
  const p = mentorSystem("Rivera Painting", m);
  assert.match(p, /Rivera Painting/);
  assert.match(p, /never give a price/);
  assert.match(p, /Never name paint brands/);
  assert.match(p, /no words like best, guaranteed/);
  assert.match(p, /there is no wrong first try/);
  assert.match(p, /usted/);
  assert.match(p, /Their answers: Which space\? Bedroom\. How much light\? Not much light\. How should it feel\? Calm\./);
  for (const c of ALL_COLORS) assert.ok(p.includes(c.id), c.id);
  assert.match(p, /greige = "Gris beige"/);
});

test("mentor reply: code checks every color and keeps prices out", () => {
  const out = parseMentorReply('```json\n{"reply":"Try these.","picks":[{"id":"greige","why":"Warm with oak."},{"id":"agreeable-gray","why":"x"},{"id":"greige","why":"again"},{"id":"navy","why":"About $40 a gallon"},{"id":"sage-green"},{"id":"mint"}]}\n```', "en")!;
  assert.equal(out.reply, "Try these.");
  assert.deepEqual(out.picks.map((p) => p.id), ["greige", "navy", "sage-green"]);
  assert.equal(out.picks[0].hex, "#BDB3A3");
  assert.equal(out.picks[1].why, "", "a price in a reason is dropped");
  const money = parseMentorReply('{"reply":"A room like that runs about $1,200.","picks":[]}', "en")!;
  assert.doesNotMatch(money.reply, /\$/);
  assert.match(money.reply, /written price at the free site visit/);
  assert.match(parseMentorReply('{"reply":"Cuesta 300 dólares.","picks":[]}', "es")!.reply, /precio por escrito/);
  assert.equal(parseMentorReply("not json", "en"), null);
  assert.equal(parseMentorReply('{"picks":[]}', "en"), null);
  assert.equal(parseMentorReply('{"reply":"Hola","picks":[{"id":"greige","why":"Cálido"}]}', "es")!.picks[0].name, "Gris beige");
});

test("mentor fallback: real colors, outside sets for the house, calm words", () => {
  const inside = fallbackMentor(cleanMentorRequest({ companySlug: "r", answers: { feel: "bold" } }) as any);
  assert.deepEqual(inside.picks.map((p) => p.id), ["navy", "hunter-green", "terracotta"]);
  assert.match(inside.reply, /no wrong first try/);
  const outside = fallbackMentor(cleanMentorRequest({ companySlug: "r", lang: "es", answers: { room: "outside", feel: "cozy" } }) as any);
  assert.deepEqual(outside.picks.map((p) => p.id), ["sand", "taupe", "khaki"]);
  assert.match(outside.reply, /pintor/);
  const dim = fallbackMentor(cleanMentorRequest({ companySlug: "r", answers: { feel: "calm", light: "dim" } }) as any);
  assert.ok(dim.picks.some((p) => p.id === "soft-white"));
});

test("mentor: ChatGPT first, the next model when one fails, the fallback with no key", async () => {
  const m = cleanMentorRequest({ companySlug: "r", answers: { feel: "calm" } }) as any;
  assert.equal((await askMentor({ DB: nullDb } as any, "Rivera", m)).ai, false);
  assert.equal((await askMentor({ DB: nullDb, OPENAI_API_KEY: "k", AI_KILL_SWITCH: "1" } as any, "Rivera", m)).ai, false);
  const real = globalThis.fetch;
  const seen: any[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    const body = JSON.parse(init.body);
    seen.push({ url: String(url), model: body.model, format: body.response_format?.type, system: body.messages[0].role });
    if (body.model === MENTOR_MODELS[0]) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"Here you go.","picks":[{"id":"greige","why":"Calm."}]}' } }] }), { status: 200 });
  }) as any;
  try {
    const out = await askMentor({ DB: nullDb, OPENAI_API_KEY: "k" } as any, "Rivera", m);
    assert.equal(out.ai, true);
    assert.equal(out.reply, "Here you go.");
    assert.deepEqual(seen.map((s) => s.model), MENTOR_MODELS);
    assert.match(seen[0].url, /api\.openai\.com\/v1\/chat\/completions/);
    assert.equal(seen[0].format, "json_object");
    assert.equal(seen[0].system, "system");
    seen.length = 0;
    await askMentor({ DB: nullDb, OPENAI_API_KEY: "k", MODEL_OPENAI_MENTOR: "my-model" } as any, "Rivera", m);
    assert.equal(seen[0].model, "my-model");
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(MENTOR_MODELS[0], "gpt-6-luna");
  assert.ok(AI_PRICES["gpt-6-luna"]);
});

test("mentor limits: none on Free, more on each higher plan, a cap per visitor", async () => {
  assert.ok(MENTOR_SITE_DAY.free > 0 && MENTOR_SITE_DAY.free < MENTOR_SITE_DAY.launch);
  assert.ok(MENTOR_SITE_DAY.launch > 0 && MENTOR_SITE_DAY.grow > MENTOR_SITE_DAY.launch && MENTOR_SITE_DAY.signature > MENTOR_SITE_DAY.grow);
  assert.ok(MENTOR_VISITOR_DAY > 0);
  const env = { DB: nullDb } as any;
  const req = (body: unknown, headers: Record<string, string> = {}) => new Request("https://rivera.paintersmax.app/api/studio/mentor", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  assert.equal((await handleMentor(req({ companySlug: "rivera", answers: { feel: "calm" } }, { "sec-fetch-site": "cross-site" }), env)).status, 403);
  assert.equal((await handleMentor(req({ companySlug: "rivera" }), env)).status, 400);
  assert.equal((await handleMentor(req({ companySlug: "nobody", answers: { feel: "calm" } }), env)).status, 404);
});

const home = (door: Door, uiLang: "en" | "es" = "en") => {
  const s = firstDraft({ name: "Rivera Painting", phone: "(903) 555-0100", email: "hi@rivera.example", city: "Tyler", state: "TX", trades: ["interior"], cities: ["Tyler, TX"], insured: true, warrantyMonths: 24, lang: "en" }, DOOR_LIMITS.grow);
  s.template = "sunset-sand";
  const page = s.pages.find((p) => p.kind === "home")!;
  return renderWithTemplate({ site: s, page, company: { id: 7, slug: "rivera", name: "Rivera Painting" }, origin: "https://rivera.paintersmax.app", link: (p) => p, quoteHref: "/quote", photoSrc: (id) => `/site-photo/7/${id}`, cityPages: [], reviews: [] }, { reg: {}, door, balance: null, langHref: "/", uiLang });
};

test("mentor shows in every paid plan's Color Studio, before the tools", () => {
  for (const door of ["launch", "grow", "signature"] as const) {
    const h = home(door);
    assert.match(h, /data-mentor/, door);
    assert.ok(h.indexOf("data-mentor") < h.indexOf("pm-cs-pick"), `${door}: mentor first`);
    assert.match(h, /data-q="feel"/);
    assert.match(h, /Suggest my 3 colors/);
  }
  const es = home("grow", "es");
  assert.match(es, /Mentor de color/);
  assert.match(es, /Sugerir mis 3 colores/);
  assert.match(es, /Acogedor/);
  assert.doesNotMatch(es, /Color mentor<|Suggest my 3 colors/);
});
