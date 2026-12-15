import { getSessionUser } from "./auth.ts";
import { adminActor, can } from "./adminroles.ts";
import { readBlob, str, updateBlob } from "./kv.ts";
import { EXPLAIN_ITEMS } from "./explain-items.ts";
import { GROUPS, ITEM_KINDS, SCREENS, itemKey, screenById, type ItemKind, type Screen } from "./explain-screens.ts";
import type { Env } from "./types.ts";

/**
 * Explainer pages: every screen, and every button, link, box, choice list, picture and section on it, has a plain
 * explanation at https://paintersmax.app/explain/<screen>. "What is this?" mode (public/explain.js) points at them.
 * Today the text is a placeholder written by code. The owner rewrites any of it from the explainer page (admin only);
 * the new text is kept in app_settings (explain_text:<screen>), so no database change is needed.
 * We count how often each explanation is opened (explain_stats) so the most-asked ones get written first.
 * Only items from the built-in list are counted, so no customer names or other typed-in data is ever stored.
 */

export type Lang = "en" | "es";
const MAX_TEXT = 1500;
const MAX_COUNT_KEYS = 600;

const KIND_NAME: Record<ItemKind, { en: string; es: string }> = {
  button: { en: "button", es: "botón" },
  link: { en: "link", es: "enlace" },
  choice: { en: "choice", es: "opción" },
  box: { en: "box to fill in", es: "casilla para escribir" },
  check: { en: "check box", es: "casilla para marcar" },
  picture: { en: "picture", es: "imagen" },
  section: { en: "section", es: "sección" },
  column: { en: "column", es: "columna" },
  field: { en: "field", es: "campo" },
};
export const kindName = (k: ItemKind, lang: Lang) => KIND_NAME[k]?.[lang] ?? KIND_NAME.button[lang];

/** The placeholder shown until someone writes the real explanation. */
export function placeholder(kind: ItemKind, label: string, screenTitle: string, lang: Lang): string {
  if (lang === "es") {
    return `${cap(kindName(kind, "es"))} “${label}”, en la pantalla ${screenTitle}. Pronto tendrá aquí una explicación completa: qué es, para qué sirve, cuándo usarlo y qué pasa después.`;
  }
  return `The “${label}” ${kindName(kind, "en")} on the ${screenTitle} screen. A full explanation is coming here: what it is, what it is for, when to use it and what happens next.`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface ScreenText {
  summary: { en: string; es: string };
  items: Record<string, { en: string; es: string }>;
  updatedAt: string;
  updatedBy: string;
}
export const textKey = (id: string) => `explain_text:${id}`;

export function cleanText(raw: unknown): ScreenText {
  const r = (raw ?? {}) as any;
  const pair = (p: any) => ({ en: str(p?.en, MAX_TEXT), es: str(p?.es, MAX_TEXT) });
  const items: ScreenText["items"] = {};
  if (r.items && typeof r.items === "object") {
    for (const [k, v] of Object.entries(r.items).slice(0, 1000)) {
      if (!/^[a-z]+:[a-z0-9-]{1,60}$/.test(k)) continue;
      const p = pair(v);
      if (p.en || p.es) items[k] = p;
    }
  }
  return { summary: pair(r.summary), items, updatedAt: str(r.updatedAt, 30), updatedBy: str(r.updatedBy, 200) };
}

export type Counts = Record<string, Record<string, number>>;
export function cleanCounts(raw: unknown): Counts {
  const out: Counts = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, m] of Object.entries(raw as Record<string, unknown>)) {
    if (!screenById(id) || !m || typeof m !== "object") continue;
    const inner: Record<string, number> = {};
    for (const [k, n] of Object.entries(m as Record<string, unknown>).slice(0, MAX_COUNT_KEYS)) {
      if (/^[a-z]+:[a-z0-9-]{1,60}$/.test(k) && Number.isInteger(n) && (n as number) > 0) inner[k] = Math.min(n as number, 1e9);
    }
    out[id] = inner;
  }
  return out;
}

export interface Item {
  key: string;
  kind: ItemKind;
  label: string;
  text: string;
  written: boolean;
  opened: number;
}

/** Everything the explainer page for one screen shows, in one language. */
export function buildScreen(sc: Screen, text: ScreenText, counts: Record<string, number>, lang: Lang) {
  const title = sc.title[lang];
  const items: Item[] = (EXPLAIN_ITEMS[sc.id] ?? []).map(([kind, label]) => {
    const key = itemKey(kind, label);
    const own = text.items[key]?.[lang] || "";
    return { key, kind, label, text: own || placeholder(kind, label, title, lang), written: !!own, opened: counts[key] ?? 0 };
  });
  return {
    id: sc.id,
    group: sc.group,
    title,
    link: `https://paintersmax.app${sc.paths[0]}`,
    summary: text.summary[lang] || sc.summary[lang],
    sections: items.filter((i) => i.kind === "section"),
    items: items.filter((i) => i.kind !== "section"),
    written: items.filter((i) => i.written).length,
    total: items.length,
  };
}

export const knownKey = (id: string, key: string) => (EXPLAIN_ITEMS[id] ?? []).some(([k, l]) => itemKey(k, l) === key);

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function handleExplain(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Please sign in." }, 401);
  const actor = await adminActor(env, request).catch(() => null);
  const canSee = (sc: Screen) => !sc.admin || !!actor;
  const canEdit = !!actor && can(actor.role, "content", "change");
  const url = new URL(request.url);

  if (request.method === "GET") {
    const lang: Lang = url.searchParams.get("lang") === "es" ? "es" : "en";
    const id = url.searchParams.get("screen");
    if (!id) {
      const screens = SCREENS.filter(canSee).map((sc) => ({ id: sc.id, group: sc.group, title: sc.title[lang], summary: sc.summary[lang], paths: sc.paths, count: (EXPLAIN_ITEMS[sc.id] ?? []).length }));
      return json({ groups: GROUPS.map((g) => ({ id: g.id, name: g[lang] })), screens, canEdit });
    }
    const sc = screenById(id);
    if (!sc || !canSee(sc)) return json({ error: "Not found." }, 404);
    const [text, counts] = await Promise.all([readBlob(env, textKey(sc.id), cleanText), actor ? readBlob(env, "explain_stats", cleanCounts) : Promise.resolve({} as Counts)]);
    const out = buildScreen(sc, text, counts[sc.id] ?? {}, lang);
    // The other language's own text, so the owner can edit both from one screen.
    return json({ ...out, canEdit, own: canEdit ? text : undefined, kinds: Object.fromEntries(ITEM_KINDS.map((k) => [k, kindName(k, lang)])) });
  }

  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const b = (await request.json().catch(() => null)) as any;
  const sc = screenById(str(b?.screen, 40));
  if (!sc || !canSee(sc)) return json({ error: "Not found." }, 404);

  if (b?.action === "opened") {
    const key = str(b?.key, 80);
    if (!knownKey(sc.id, key)) return json({ ok: true }); // typed-in data and unknown things are never stored
    await updateBlob(env, "explain_stats", cleanCounts, (cur) => {
      const m = (cur[sc.id] ??= {});
      if (!(key in m) && Object.keys(m).length >= MAX_COUNT_KEYS) return { value: cur };
      m[key] = (m[key] ?? 0) + 1;
      return { value: cur };
    });
    return json({ ok: true });
  }

  if (b?.action === "save") {
    if (!canEdit) return json({ error: "Only the PaintersMax owner can change explanations." }, 403);
    const key = str(b?.key, 80);
    if (key !== "summary" && !knownKey(sc.id, key)) return json({ error: "That item is not on this screen." }, 400);
    const en = str(b?.en, MAX_TEXT), es = str(b?.es, MAX_TEXT);
    const r = await updateBlob(env, textKey(sc.id), cleanText, (cur) => {
      if (key === "summary") cur.summary = { en, es };
      else if (en || es) cur.items[key] = { en, es };
      else delete cur.items[key];
      cur.updatedAt = new Date().toISOString();
      cur.updatedBy = actor!.email;
      return { value: cur };
    });
    return r.ok ? json({ ok: true }) : json({ error: r.error }, 409);
  }
  return json({ error: "Unknown action." }, 400);
}
