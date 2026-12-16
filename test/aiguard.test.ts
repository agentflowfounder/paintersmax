import { test } from "node:test";
import assert from "node:assert/strict";
import { COOLDOWN_MS, isDown, markDown, markUp, resetGuard, within } from "../src/aiguard.ts";
import { codeSummary, writeSummary } from "../src/ai.ts";

test("a rejected key is skipped for 30 minutes, other failures for 5", () => {
  resetGuard();
  const now = 1_000_000;
  markDown("anthropic", new Error("Anthropic 401: invalid x-api-key"), now);
  markDown("gemini", new Error("fetch failed"), now);
  assert.ok(isDown("anthropic", now + COOLDOWN_MS.auth - 1));
  assert.ok(!isDown("anthropic", now + COOLDOWN_MS.auth + 1));
  assert.ok(isDown("gemini", now + COOLDOWN_MS.other - 1));
  assert.ok(!isDown("gemini", now + COOLDOWN_MS.other + 1));
  markUp("gemini");
  assert.ok(!isDown("gemini", now));
  resetGuard();
});

test("within gives up on a slow promise", async () => {
  await assert.rejects(within(new Promise(() => {}), 20), /timeout/);
  assert.equal(await within(Promise.resolve(5), 20), 5);
});

test("the estimate wording comes from code when every AI key fails, and the price is never changed", async () => {
  resetGuard();
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return new Response(JSON.stringify({ error: { message: "invalid key" } }), { status: 401 });
  }) as typeof fetch;
  try {
    const env: any = { ANTHROPIC_API_KEY: "x", OPENAI_API_KEY: "x", GEMINI_API_KEY: "x" };
    const req: any = { companySlug: "tp", name: "A", email: "a@b.co", jobType: "commercial", sqft: 5000, photos: [{ mime: "image/jpeg", data: "" }] };
    const a = await writeSummary(env, req, 2_000_000, 3_000_000);
    assert.equal(a.provider, "demo");
    assert.equal(a.summary, codeSummary(req, 2_000_000, 3_000_000));
    assert.match(a.summary, /\$20,000 to \$30,000/);
    assert.match(a.summary, /photo was sent/);
    const first = calls;
    // The next customer does not wait on the same broken keys again.
    const b = await writeSummary(env, req, 2_000_000, 3_000_000);
    assert.equal(b.provider, "demo");
    assert.equal(calls, first, "no AI calls while the providers are marked down");
    // The kill switch skips the AI entirely.
    resetGuard();
    const c = await writeSummary({ ...env, AI_KILL_SWITCH: "1" }, req, 2_000_000, 3_000_000);
    assert.equal(c.provider, "demo");
    assert.equal(calls, first);
  } finally {
    globalThis.fetch = realFetch;
    resetGuard();
  }
});
