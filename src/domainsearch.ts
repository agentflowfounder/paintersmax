import type { Env } from "./types.ts";

/**
 * Domain name search for the admin (D42, approved 2026-12-13). Agent Flow staff look up names to suggest to a painter
 * with their demo. It only searches and checks: it never buys. Buying waits for Leo's go (D42).
 *
 * Uses the Cloudflare Registrar API (beta):
 *  - GET  /accounts/{id}/registrar/domain-search  ideas from a keyword (cached, can be a little stale)
 *  - POST /accounts/{id}/registrar/domain-check   live answer from the registry, up to 20 names
 * Secrets (Cloudflare only, never in the repo): CF_REGISTRAR_TOKEN (permission "Registrar Domains Read") and
 * CF_ACCOUNT_ID. The prices shown are Cloudflare's cost to us (at cost, no markup), not a price for the client.
 */

export const CHECK_MAX = 20;
const API = "https://api.cloudflare.com/client/v4";

export interface DomainResult {
  name: string;
  available: boolean;
  premium: boolean;
  /** Cloudflare's yearly cost to us, in cents. null when Cloudflare gave no price. */
  costCents: number | null;
  renewCents: number | null;
  /** Plain words for why a name is not available. Empty when it is available. */
  why: string;
  /** "live" = checked with the registry just now; "search" = from search data that can be a few hours old. */
  source: "live" | "search";
  /** true for names we made from the business name and city; false for Cloudflare's own ideas. */
  ours: boolean;
}

export type LookupResult =
  | { ok: true; configured: true; results: DomainResult[]; note: string }
  | { ok: true; configured: false; results: []; note: string }
  | { ok: false; error: string };

const REASONS: Record<string, string> = {
  domain_unavailable: "Taken",
  extension_not_supported_via_api: "Cloudflare can't sell this ending through the app yet",
  extension_not_supported: "Cloudflare doesn't sell this ending",
  extension_disallows_registration: "This ending can't be registered",
};
export const reasonText = (r: unknown) => (typeof r === "string" && REASONS[r]) || "Not available";

/** A full domain name we can safely send to Cloudflare, or "" if it is not one. */
export function cleanDomain(raw: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  if (s.length < 4 || s.length > 253 || !s.includes(".")) return "";
  const labels = s.split(".");
  if (!labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return "";
  if (!/^[a-z]{2,24}$/.test(labels[labels.length - 1])) return "";
  return s;
}

/** Names typed in the "check exact names" box: split on commas, spaces or new lines, cleaned, no repeats, at most 20. */
export function parseNames(raw: unknown): string[] {
  const out: string[] = [];
  for (const part of String(raw ?? "").split(/[\s,;]+/)) {
    const d = cleanDomain(part);
    if (d && !out.includes(d)) out.push(d);
  }
  return out.slice(0, CHECK_MAX);
}

const DROP = new Set(["llc", "inc", "co", "company", "corp", "ltd", "the", "pllc", "dba"]);
/** Words of a business or city name, lowercased, letters and digits only. "&" becomes "and". */
export function words(raw: unknown): string[] {
  return String(raw ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w && !DROP.has(w))
    .slice(0, 6);
}

/**
 * Our own name ideas for a painting company, made by code from the business name and city.
 * .com first (what customers type), then .pro (Leo's sample site uses it). At most 20.
 */
export function nameIdeas(business: unknown, city: unknown, state: unknown = "tx"): string[] {
  const b = words(business).join("");
  const c = words(city).join("");
  const st = words(state).join("").slice(0, 2);
  const paints = /paint/.test(b);
  const bases: string[] = [];
  const add = (x: string) => { if (x.length >= 3 && x.length <= 55 && !bases.includes(x)) bases.push(x); };
  if (b) {
    add(b);
    if (!paints) add(`${b}painting`);
    if (st) add(`${b}${st}`);
    if (c && !b.includes(c)) add(`${b}${c}`);
  }
  if (c) {
    add(`${c}painters`);
    add(`${c}painting`);
    if (st) add(`${c}painters${st}`);
  }
  const names: string[] = [];
  for (const ext of ["com", "pro"]) for (const x of bases) names.push(`${x}.${ext}`);
  return names.map(cleanDomain).filter(Boolean).slice(0, CHECK_MAX);
}

const cents = (v: unknown): number | null => {
  const n = Math.round(Number(v) * 100);
  return typeof v === "string" && v.trim() !== "" && Number.isFinite(n) && n >= 0 && n < 10_000_000 ? n : null;
};

/** One domain from a Cloudflare answer, in our shape. */
export function readDomain(d: any, source: "live" | "search", ours: boolean): DomainResult | null {
  const name = cleanDomain(d?.name);
  if (!name) return null;
  const available = d?.registrable === true;
  return {
    name,
    available,
    premium: d?.tier === "premium",
    costCents: cents(d?.pricing?.registration_cost),
    renewCents: cents(d?.pricing?.renewal_cost),
    why: available ? "" : reasonText(d?.reason),
    source,
    ours,
  };
}

/** Available first, then standard before premium, then cheapest, then our own ideas first. */
export function sortResults(list: DomainResult[]): DomainResult[] {
  return [...list].sort((a, b) =>
    Number(b.available) - Number(a.available) ||
    Number(a.premium) - Number(b.premium) ||
    (a.costCents ?? 1e9) - (b.costCents ?? 1e9) ||
    Number(b.ours) - Number(a.ours) ||
    a.name.localeCompare(b.name));
}

async function cf(env: Env, path: string, init?: RequestInit): Promise<{ ok: true; result: any } | { ok: false; error: string }> {
  const base = (env.CF_API_BASE || API).replace(/\/$/, "");
  let r: Response;
  try {
    r = await fetch(`${base}/accounts/${encodeURIComponent(env.CF_ACCOUNT_ID ?? "")}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${env.CF_REGISTRAR_TOKEN}`, "content-type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    return { ok: false, error: "Could not reach Cloudflare. Try again in a minute." };
  }
  const j: any = await r.json().catch(() => null);
  if (r.status === 401 || r.status === 403) return { ok: false, error: "Cloudflare refused the domain token. Check it has \"Registrar Domains Read\" and the right account ID." };
  if (r.status === 429) return { ok: false, error: "Too many domain searches. Wait a minute and try again." };
  if (!r.ok || !j?.success) {
    const msg = Array.isArray(j?.errors) && j.errors[0]?.message ? String(j.errors[0].message).slice(0, 200) : `error ${r.status}`;
    return { ok: false, error: `Cloudflare could not answer (${msg}).` };
  }
  return { ok: true, result: j.result };
}

const notSetUp = (): LookupResult => ({
  ok: true,
  configured: false,
  results: [],
  note: "Domain search is not set up yet. Add CF_REGISTRAR_TOKEN and CF_ACCOUNT_ID as secrets on the paintersmax-site Worker in Cloudflare.",
});
const configured = (env: Env) => !!(env.CF_REGISTRAR_TOKEN && env.CF_ACCOUNT_ID);

/** Live check of up to 20 exact names. */
export async function checkNames(env: Env, names: string[], ours = new Set<string>()): Promise<LookupResult> {
  if (!configured(env)) return notSetUp();
  const list = names.map(cleanDomain).filter(Boolean).slice(0, CHECK_MAX);
  if (!list.length) return { ok: false, error: "Type at least one full domain name, like longviewpainters.com." };
  const r = await cf(env, "/registrar/domain-check", { method: "POST", body: JSON.stringify({ domains: list }) });
  if (!r.ok) return r;
  const results = (Array.isArray(r.result?.domains) ? r.result.domains : []).map((d: any) => readDomain(d, "live", ours.has(cleanDomain(d?.name)))).filter(Boolean) as DomainResult[];
  return { ok: true, configured: true, results: sortResults(results), note: "Checked live with the registry just now." };
}

/**
 * Ideas for one painting company: our own names from the business name and city, plus Cloudflare's ideas,
 * then a live check of the best 20. If the live check fails, the search answers are shown and marked as such.
 */
export async function findNames(env: Env, business: unknown, city: unknown): Promise<LookupResult> {
  if (!configured(env)) return notSetUp();
  const q = [...words(business), ...words(city)].join(" ").slice(0, 100);
  if (!q) return { ok: false, error: "Type the business name (and the city if you know it)." };
  const ours = nameIdeas(business, city);
  const s = await cf(env, `/registrar/domain-search?q=${encodeURIComponent(q)}&limit=20`);
  const found = s.ok ? ((Array.isArray(s.result?.domains) ? s.result.domains : []).map((d: any) => readDomain(d, "search", false)).filter(Boolean) as DomainResult[]) : [];
  // Our ideas first, then Cloudflare's available standard-price ideas, up to 20 names for one live check.
  const pick = [...ours];
  for (const d of sortResults(found)) if (pick.length < CHECK_MAX && !pick.includes(d.name)) pick.push(d.name);
  const live = await checkNames(env, pick.slice(0, CHECK_MAX), new Set(ours));
  if (live.ok && live.configured) return live;
  if (found.length) return { ok: true, configured: true, results: sortResults(found), note: "The live check failed, so these come from search data that can be a few hours old. Check a name again before buying." };
  return live.ok ? live : s.ok ? live : s;
}
