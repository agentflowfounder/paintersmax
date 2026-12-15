import test from "node:test";
import assert from "node:assert/strict";
import { activePass, cleanPasses, handleStudioPassAdmin, isLive, newCode, PASS_HD, TEST_SITES } from "../src/studiopass.ts";

const blobEnv = (value: unknown) => ({ DB: { prepare: () => ({ bind: () => ({ first: async () => ({ value: JSON.stringify(value) }) }) }) } }) as any;

test("test pass: 10 HD pictures a person, a code made of letters and digits, and an end time", async () => {
  assert.equal(PASS_HD, 10);
  const code = newCode();
  assert.match(code, /^[a-z0-9]{12}$/);
  const now = new Date("2026-12-14T21:00:00Z");
  const live = { code, by: "owner", created: now.toISOString(), expires: "2026-12-15T21:00:00Z", hd: 10, total: 40 };
  const old = { ...live, code: "oldoldoldold", expires: "2026-12-14T20:00:00Z" };
  assert.ok(isLive(live, now) && !isLive(old, now));
  assert.deepEqual((await activePass(blobEnv([live, old]), code, now))?.code, code);
  assert.equal(await activePass(blobEnv([live, old]), "oldoldoldold", now), null);
  assert.equal(await activePass(blobEnv([live]), "bad code!", now), null);
  assert.equal(await activePass(blobEnv([live]), undefined, now), null);
  const c = cleanPasses([{ ...live, hd: 999, total: -5 }, { code: "x" }, "junk"]);
  assert.equal(c.length, 1);
  assert.equal(c[0].hd, 50);
  assert.equal(c[0].total, 40);
  assert.ok(TEST_SITES.includes("tyler-painters"));
});

test("test pass admin: only for signed-in master admins", async () => {
  const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => null }), first: async () => null }) } } as any;
  const r = await handleStudioPassAdmin(new Request("https://paintersmax.app/api/admin/studio-pass", { method: "POST", body: "{}" }), env);
  assert.equal(r.status, 404);
});
