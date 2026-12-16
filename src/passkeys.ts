import { getSessionUser, readCookie, startSession } from "./auth.ts";
import { companyPlan } from "./files.ts";
import { readBlob, updateBlob } from "./kv.ts";
import type { Env } from "./types.ts";

/**
 * Passkeys (D68 Build 2): sign in with Face ID, a fingerprint or a screen lock instead of an email link.
 * For Contractor and Commercial plans and the PaintersMax admin logins. Nothing secret is stored: only the public half of each key.
 * No library: this checks the standard WebAuthn answer (ES256, "none" attestation) with the Web Crypto API.
 * Data lives in app_settings blobs (no migration): passkeys:<userId> = the list, pkcred:<id> = which login owns a key.
 */

export interface Passkey {
  id: string;
  x: string;
  y: string;
  count: number;
  name: string;
  created: string;
  last: string;
}
interface Keys {
  items: Passkey[];
}
const MAX_KEYS = 5;
const CHALLENGE_COOKIE = "pm_pkc";
const CHALLENGE_MS = 5 * 60_000;

export const passkeyPlans = ["basic", "pro"];
export const passkeyAllowed = (plan: string, master: boolean): boolean => master || passkeyPlans.includes(plan);

const cleanKeys = (raw: unknown): Keys => {
  const list = Array.isArray((raw as any)?.items) ? (raw as any).items : [];
  return {
    items: list
      .filter((k: any) => k && typeof k.id === "string" && typeof k.x === "string" && typeof k.y === "string")
      .map((k: any) => ({ id: k.id, x: k.x, y: k.y, count: Number(k.count) || 0, name: String(k.name ?? "Passkey").slice(0, 40), created: String(k.created ?? ""), last: String(k.last ?? "") }))
      .slice(0, MAX_KEYS),
  };
};
const cleanOwner = (raw: unknown): { userId: number } => ({ userId: Number.isInteger((raw as any)?.userId) ? (raw as any).userId : 0 });

// ---------------------------------------------------------------- small encoders
export const b64u = (buf: ArrayBuffer | Uint8Array): string => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const c of b) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64u = (s: string): Uint8Array => {
  const p = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(p);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const sha256 = async (d: Uint8Array): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.digest("SHA-256", d));
const same = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
};

// ---------------------------------------------------------------- tiny CBOR reader (only what a passkey sends)
export function cborDecode(buf: Uint8Array): { value: unknown; end: number } {
  let p = 0;
  const read = (): unknown => {
    const ib = buf[p++];
    const major = ib >> 5;
    let n = ib & 31;
    if (n === 24) n = buf[p++];
    else if (n === 25) { n = (buf[p] << 8) | buf[p + 1]; p += 2; }
    else if (n === 26) { n = ((buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]) >>> 0; p += 4; }
    else if (n > 26) throw new Error("cbor: unsupported size");
    if (major === 0) return n;
    if (major === 1) return -1 - n;
    if (major === 2) { const v = buf.slice(p, p + n); p += n; return v; }
    if (major === 3) { const v = new TextDecoder().decode(buf.slice(p, p + n)); p += n; return v; }
    if (major === 4) { const a: unknown[] = []; for (let i = 0; i < n; i++) a.push(read()); return a; }
    if (major === 5) { const m = new Map<unknown, unknown>(); for (let i = 0; i < n; i++) { const k = read(); m.set(k, read()); } return m; }
    throw new Error("cbor: unsupported type");
  };
  const value = read();
  return { value, end: p };
}

interface AuthData {
  rpIdHash: Uint8Array;
  flags: number;
  count: number;
  cred?: { id: Uint8Array; x: Uint8Array; y: Uint8Array };
}
export function parseAuthData(a: Uint8Array): AuthData {
  if (a.length < 37) throw new Error("short");
  const out: AuthData = { rpIdHash: a.slice(0, 32), flags: a[32], count: ((a[33] << 24) | (a[34] << 16) | (a[35] << 8) | a[36]) >>> 0 };
  if (out.flags & 0x40) {
    const idLen = (a[53] << 8) | a[54];
    const id = a.slice(55, 55 + idLen);
    const key = cborDecode(a.slice(55 + idLen)).value as Map<number, unknown>;
    if (!(key instanceof Map) || key.get(1) !== 2 || key.get(3) !== -7 || key.get(-1) !== 1) throw new Error("only ES256 keys");
    const x = key.get(-2), y = key.get(-3);
    if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) throw new Error("bad key");
    out.cred = { id, x, y };
  }
  return out;
}

/** WebAuthn signatures are DER encoded; Web Crypto wants the raw 64 bytes. */
export function derToRaw(der: Uint8Array): Uint8Array {
  if (der[0] !== 0x30) throw new Error("bad signature");
  let p = 2;
  if (der[1] & 0x80) p = 2 + (der[1] & 0x7f);
  const out = new Uint8Array(64);
  for (let part = 0; part < 2; part++) {
    if (der[p++] !== 0x02) throw new Error("bad signature");
    let len = der[p++];
    let start = p;
    p += len;
    while (len > 32 && der[start] === 0) { start++; len--; }
    if (len > 32) throw new Error("bad signature");
    out.set(der.slice(start, start + len), part * 32 + 32 - len);
  }
  return out;
}

// ---------------------------------------------------------------- challenge (kept in a short cookie, so nothing is stored)
const newChallenge = (): { value: string; cookie: string } => {
  const value = b64u(crypto.getRandomValues(new Uint8Array(32)));
  return { value, cookie: `${CHALLENGE_COOKIE}=${value}.${Date.now()}; HttpOnly; Secure; SameSite=Strict; Path=/api/passkey; Max-Age=300` };
};
const clearChallenge = `${CHALLENGE_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api/passkey; Max-Age=0`;
const savedChallenge = (request: Request): string | null => {
  const v = readCookie(request.headers.get("cookie"), CHALLENGE_COOKIE) ?? "";
  const [c, t] = v.split(".");
  if (!c || !t || Date.now() - Number(t) > CHALLENGE_MS) return null;
  return c;
};

/** Checks the browser's answer: right kind, our challenge, our website, our site name hash, and the person was present. */
async function checkClient(request: Request, clientDataB64: string, type: string): Promise<{ clientData: Uint8Array } | null> {
  const clientData = unb64u(clientDataB64);
  let cd: any;
  try {
    cd = JSON.parse(new TextDecoder().decode(clientData));
  } catch {
    return null;
  }
  const want = savedChallenge(request);
  const origin = new URL(request.url).origin;
  if (!want || cd?.type !== type || cd?.challenge !== want || cd?.origin !== origin) return null;
  return { clientData };
}

const json = (b: unknown, status = 200, cookies: string[] = []) => {
  const h = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(JSON.stringify(b), { status, headers: h });
};

export async function handlePasskey(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const rpId = url.hostname;
  let body: any = {};
  if (request.method === "POST") {
    try {
      body = await request.json();
    } catch {}
  }
  // --------------------------------------------- sign in with a passkey (no session yet)
  if (path === "/api/passkey/login/options" && request.method === "POST") {
    const ch = newChallenge();
    return json({ challenge: ch.value, rpId, timeout: 60000, userVerification: "preferred", allowCredentials: [] }, 200, [ch.cookie]);
  }
  if (path === "/api/passkey/login/verify" && request.method === "POST") {
    const id = typeof body?.id === "string" ? body.id.slice(0, 400) : "";
    const owner = id ? await readBlob(env, `pkcred:${id}`, cleanOwner) : { userId: 0 };
    const fail = () => json({ error: "That passkey was not accepted. Use an email link instead." }, 401, [clearChallenge]);
    if (!owner.userId) return fail();
    const keys = await readBlob(env, `passkeys:${owner.userId}`, cleanKeys);
    const key = keys.items.find((k) => k.id === id);
    if (!key || typeof body.clientDataJSON !== "string" || typeof body.authenticatorData !== "string" || typeof body.signature !== "string") return fail();
    try {
      const cc = await checkClient(request, body.clientDataJSON, "webauthn.get");
      if (!cc) return fail();
      const auth = unb64u(body.authenticatorData);
      const ad = parseAuthData(auth);
      if (!same(ad.rpIdHash, await sha256(new TextEncoder().encode(rpId))) || !(ad.flags & 0x01)) return fail();
      // A counter that goes backwards means a copied key (when the key keeps a counter at all).
      if ((ad.count || key.count) && ad.count <= key.count) return fail();
      const pub = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: key.x, y: key.y, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      const signed = new Uint8Array([...auth, ...(await sha256(cc.clientData))]);
      if (!(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, derToRaw(unb64u(body.signature)), signed))) return fail();
      await updateBlob(env, `passkeys:${owner.userId}`, cleanKeys, (cur) => ({ value: { items: cur.items.map((k) => (k.id === id ? { ...k, count: ad.count, last: new Date().toISOString() } : k)) } }));
      const session = await startSession(env, owner.userId, true, request, "passkey");
      return json({ ok: true, next: "/dashboard" }, 200, [session.cookie, clearChallenge]);
    } catch (e) {
      console.error("passkey login failed", String(e));
      return fail();
    }
  }

  // --------------------------------------------- everything below needs a signed-in person
  const user = await getSessionUser(env, request);
  if (!user) return json({ error: "Not signed in." }, 401);
  const plan = await companyPlan(env, user.companyId).catch(() => "free" as const);
  const master = (await env.DB.prepare("SELECT slug FROM companies WHERE id = ?").bind(user.companyId).first<{ slug: string }>())?.slug === "paintersmax-master";
  const allowed = passkeyAllowed(plan, master);

  if (path === "/api/passkey" && request.method === "GET") {
    const keys = await readBlob(env, `passkeys:${user.userId}`, cleanKeys);
    return json({ allowed, max: MAX_KEYS, items: keys.items.map((k) => ({ id: k.id, name: k.name, created: k.created, last: k.last })) });
  }
  if (path === "/api/passkey" && request.method === "POST" && body?.action === "remove" && typeof body.id === "string") {
    const r = await updateBlob(env, `passkeys:${user.userId}`, cleanKeys, (cur) => ({ value: { items: cur.items.filter((k) => k.id !== body.id) } }));
    if (r.ok) await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(`pkcred:${body.id}`).run().catch(() => null);
    return json({ ok: r.ok });
  }
  if (!allowed) return json({ error: "Passkeys come with the Contractor and Commercial plans." }, 403);

  if (path === "/api/passkey/register/options" && request.method === "POST") {
    const keys = await readBlob(env, `passkeys:${user.userId}`, cleanKeys);
    if (keys.items.length >= MAX_KEYS) return json({ error: `You can keep up to ${MAX_KEYS} passkeys. Remove one first.` }, 400);
    const ch = newChallenge();
    return json(
      {
        challenge: ch.value,
        rp: { id: rpId, name: "PaintersMax" },
        user: { id: b64u(new TextEncoder().encode(`u${user.userId}`)), name: user.email, displayName: user.email },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
        attestation: "none",
        timeout: 60000,
        excludeCredentials: keys.items.map((k) => ({ type: "public-key", id: k.id })),
      },
      200,
      [ch.cookie],
    );
  }
  if (path === "/api/passkey/register/verify" && request.method === "POST") {
    try {
      if (typeof body.clientDataJSON !== "string" || typeof body.attestationObject !== "string") return json({ error: "Invalid request." }, 400);
      const cc = await checkClient(request, body.clientDataJSON, "webauthn.create");
      if (!cc) return json({ error: "That took too long. Please try again." }, 400, [clearChallenge]);
      const att = cborDecode(unb64u(body.attestationObject)).value as Map<string, unknown>;
      const ad = parseAuthData(att.get("authData") as Uint8Array);
      if (!same(ad.rpIdHash, await sha256(new TextEncoder().encode(rpId))) || !(ad.flags & 0x01) || !ad.cred) return json({ error: "Invalid request." }, 400, [clearChallenge]);
      const id = b64u(ad.cred.id);
      const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 40) : "Passkey";
      const now = new Date().toISOString();
      const r = await updateBlob(env, `passkeys:${user.userId}`, cleanKeys, (cur) =>
        cur.items.length >= MAX_KEYS || cur.items.some((k) => k.id === id) ? { error: "Already saved or too many passkeys." } : { value: { items: [...cur.items, { id, x: b64u(ad.cred!.x), y: b64u(ad.cred!.y), count: ad.count, name, created: now, last: "" }] } },
      );
      if (!r.ok) return json({ error: r.error }, 400, [clearChallenge]);
      await env.DB.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(`pkcred:${id}`, JSON.stringify({ userId: user.userId })).run();
      return json({ ok: true }, 200, [clearChallenge]);
    } catch (e) {
      console.error("passkey register failed", String(e));
      return json({ error: "That passkey could not be saved. Please try again." }, 400, [clearChallenge]);
    }
  }
  return json({ error: "Not found." }, 404);
}


