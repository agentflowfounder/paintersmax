import { geocode, miles } from "./cities.ts";
import { readBlob, writeBlob } from "./kv.ts";
import type { Env } from "./types.ts";

/**
 * Drive distance and time from the painter's home base to a new job, for the painter's lead email only
 * (the customer never sees where the shop is). Rogelio approved 2026-12-13.
 * The start point is the painter's ZIP code (or city) from their business profile: no street address is used or stored.
 * Data: Google Routes API (same GOOGLE_MAPS_SERVER_KEY; "Routes API" must be on in Google Cloud). Each ZIP pair is
 * cached for 30 days, so one painter getting ten leads from the same ZIP costs one lookup. If Routes is not on,
 * a straight-line distance from geocoding is shown instead, marked as such.
 */

export interface Drive { miles: number; minutes: number | null; straight: boolean }
const TTL_MS = 30 * 86400000;
const key = (a: string, b: string) => `drive:${[a, b].map((x) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)).join(":")}`;
const clean = (raw: unknown): (Drive & { at: string }) | null => {
  const r: any = raw;
  return r && typeof r.at === "string" && Number.isFinite(r.miles) ? { miles: r.miles, minutes: Number.isFinite(r.minutes) ? r.minutes : null, straight: !!r.straight, at: r.at } : null;
};

/** Reads Routes API computeRoutes output. */
export function parseRoute(j: any): { miles: number; minutes: number } | null {
  const r = Array.isArray(j?.routes) ? j.routes[0] : null;
  const m = Number(r?.distanceMeters);
  const s = Number(String(r?.duration ?? "").replace(/s$/, ""));
  if (!Number.isFinite(m) || m <= 0 || !Number.isFinite(s)) return null;
  return { miles: Math.round((m / 1609.344) * 10) / 10, minutes: Math.round(s / 60) };
}

/** "18 miles, about 25 minutes" or "about 15 miles (straight line)". */
export const driveText = (d: Drive) => (d.straight ? `about ${Math.round(d.miles)} miles (straight line)` : `${Math.round(d.miles)} miles, about ${d.minutes} minutes`);

export async function driveFrom(env: Env, from: string, to: string, fetchImpl: typeof fetch = fetch): Promise<Drive | null> {
  const a = from.trim().slice(0, 60);
  const b = to.trim().slice(0, 60);
  if (a.length < 3 || b.length < 3 || !env.GOOGLE_MAPS_SERVER_KEY) return null;
  const k = key(a, b);
  const hit = await readBlob(env, k, clean).catch(() => null);
  if (hit && Date.now() - Date.parse(hit.at) < TTL_MS) return { miles: hit.miles, minutes: hit.minutes, straight: hit.straight };
  let d: Drive | null = null;
  const res = await fetchImpl("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Goog-Api-Key": env.GOOGLE_MAPS_SERVER_KEY, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
    body: JSON.stringify({ origin: { address: `${a}, USA` }, destination: { address: `${b}, USA` }, travelMode: "DRIVE" }),
  }).catch(() => null);
  const r = res?.ok ? parseRoute(await res.json().catch(() => null)) : null;
  if (r) d = { ...r, straight: false };
  else {
    const [ga, gb] = await Promise.all([geocode(env, a).catch(() => null), geocode(env, b).catch(() => null)]);
    if (ga?.lat != null && ga.lng != null && gb?.lat != null && gb.lng != null) d = { miles: Math.round(miles(ga.lat, ga.lng, gb.lat, gb.lng)), minutes: null, straight: true };
  }
  if (d) await writeBlob(env, k, { ...d, at: new Date().toISOString() }).catch(() => undefined);
  return d;
}

/** The painter's home base from their business profile: ZIP first, else "City, ST". */
export async function homeBase(env: Env, companyId: number): Promise<string> {
  const row = await env.DB.prepare("SELECT data FROM company_profiles WHERE company_id = ?").bind(companyId).first<{ data: string }>().catch(() => null);
  try {
    const c = JSON.parse(row?.data ?? "{}")?.company ?? {};
    if (typeof c.zip === "string" && /^\d{5}/.test(c.zip)) return c.zip.slice(0, 5);
    if (c.city && c.state) return `${c.city}, ${c.state}`;
  } catch {
    /* no profile yet */
  }
  return "";
}
