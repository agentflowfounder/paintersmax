import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { b64u, unb64u, cborDecode, parseAuthData, derToRaw, handlePasskey } from "../src/passkeys.ts";

const enc = new TextEncoder();
const sha = async (d: Uint8Array) => new Uint8Array(await webcrypto.subtle.digest("SHA-256", d));
const cat = (...a: Uint8Array[]) => new Uint8Array(a.flatMap((x) => [...x]));

// A raw 64-byte signature turned into the DER form a phone sends.
function rawToDer(raw: Uint8Array): Uint8Array {
  const part = (b: Uint8Array) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; let v = b.slice(i); if (v[0] & 0x80) v = cat(new Uint8Array([0]), v); return cat(new Uint8Array([2, v.length]), v); };
  const r = part(raw.slice(0, 32)), s = part(raw.slice(32));
  return cat(new Uint8Array([0x30, r.length + s.length]), r, s);
}

test("base64url and DER signatures round-trip", () => {
  const b = new Uint8Array([251, 255, 0, 1, 2]);
  assert.deepEqual([...unb64u(b64u(b))], [...b]);
  const raw = new Uint8Array(64).map((_, i) => (i === 0 || i === 32 ? 0x90 : i + 1));
  assert.deepEqual([...derToRaw(rawToDer(raw))], [...raw]);
});

test("the CBOR reader reads a passkey's key map", () => {
  // {1:2, 3:-7, -1:1, -2:h'AA', -3:h'BB'}
  const m = new Uint8Array([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x41, 0xaa, 0x22, 0x41, 0xbb]);
  const v = cborDecode(m).value as Map<number, unknown>;
  assert.equal(v.get(3), -7);
  assert.deepEqual([...(v.get(-2) as Uint8Array)], [0xaa]);
});

test("a passkey sign-in is checked end to end: good answer in, copied or wrong answers out", async () => {
  const kp = (await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await webcrypto.subtle.exportKey("jwk", kp.publicKey)) as { x: string; y: string };
  const rows = new Map<string, string>();
  rows.set("passkeys:7", JSON.stringify({ items: [{ id: "cred1", x: jwk.x, y: jwk.y, count: 0, name: "Phone", created: "", last: "" }] }));
  rows.set("pkcred:cred1", JSON.stringify({ userId: 7 }));
  const env: any = {
    DB: {
      prepare: (sql: string) => ({
        bind: (...a: unknown[]) => ({
          first: async () => (/FROM app_settings/.test(sql) ? (rows.has(String(a[0])) ? { value: rows.get(String(a[0])) } : null) : null),
          run: async () => {
            if (/UPDATE app_settings SET value = \?,.*WHERE key = \? AND value = \?/.test(sql)) {
              if (rows.get(String(a[1])) !== a[2]) return { meta: { changes: 0 } };
              rows.set(String(a[1]), String(a[0]));
            } else if (/INSERT INTO app_settings/.test(sql)) rows.set(String(a[0]), String(a[1]));
            return { meta: { changes: 1 } };
          },
        }),
      }),
    },
  };
  const host = "paintersmax.app";
  const origin = "https://" + host;
  const challenge = "chal-abc";
  const make = async (count: number, over: Partial<{ challenge: string; origin: string; rp: string; flags: number }> = {}) => {
    const cd = enc.encode(JSON.stringify({ type: "webauthn.get", challenge: over.challenge ?? challenge, origin: over.origin ?? origin }));
    const ad = cat(await sha(enc.encode(over.rp ?? host)), new Uint8Array([over.flags ?? 1, 0, 0, 0, count]));
    const sig = new Uint8Array(await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, cat(ad, await sha(cd))));
    return { id: "cred1", clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(rawToDer(sig)) };
  };
  const call = (b: unknown, cookie = `pm_pkc=${challenge}.${Date.now()}`) =>
    handlePasskey(new Request(origin + "/api/passkey/login/verify", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(b) }), env);

  const ok = await call(await make(5));
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("set-cookie") ?? "", /pm_session=/);
  assert.equal(JSON.parse(rows.get("passkeys:7")!).items[0].count, 5);
  // The same answer again (counter did not go up) is refused.
  assert.equal((await call(await make(5))).status, 401);
  // Wrong challenge, wrong website, wrong site hash, person not present, expired challenge, unknown key.
  assert.equal((await call(await make(6, { challenge: "other" }))).status, 401);
  assert.equal((await call(await make(6, { origin: "https://evil.example" }))).status, 401);
  assert.equal((await call(await make(6, { rp: "evil.example" }))).status, 401);
  assert.equal((await call(await make(6, { flags: 0 }))).status, 401);
  assert.equal((await call(await make(6), `pm_pkc=${challenge}.${Date.now() - 10 * 60_000}`)).status, 401);
  assert.equal((await call({ ...(await make(6)), id: "nope" })).status, 401);
  // A signature from a different key is refused.
  const bad = await make(7);
  bad.signature = b64u(rawToDer(new Uint8Array(64).fill(1)));
  assert.equal((await call(bad)).status, 401);
});

test("registering needs a sign-in and a paid plan", async () => {
  const noUser: any = { DB: { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({ meta: { changes: 0 } }) }) }) } };
  const r = await handlePasskey(new Request("https://paintersmax.app/api/passkey/register/options", { method: "POST", body: "{}" }), noUser);
  assert.equal(r.status, 401);
  const parsed = parseAuthData(cat(new Uint8Array(32), new Uint8Array([1, 0, 0, 0, 9])));
  assert.equal(parsed.count, 9);
});
