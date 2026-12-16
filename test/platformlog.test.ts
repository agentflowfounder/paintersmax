import { strict as assert } from "node:assert";
import test from "node:test";
import { headlines } from "../src/platformlog.ts";

const row = (o: Partial<Record<string, number>> = {}) => ({
  day: "2026-12-15", signups: 0, signins: 0, leads: 0, jobs: 0, estimates: 0, files: 0,
  aiCalls: 0, mediaOk: 0, mediaBlocked: 0, formVisits: 0, formSent: 0, feedback: 0, adminActions: 0, ...o,
}) as any;
const totals = { leads: 0, signups: 0, mediaBlocked: 0, aiCalls: 0 };

test("a quiet day says so instead of showing zeros", () => {
  const h = headlines(row(), totals, 7);
  assert.ok(h.some((l) => l.includes("Nobody has signed in today")));
  assert.ok(h.some((l) => l === "No new leads today."));
  // The per-day lines leave out anything that did not happen; only the closing summary line mentions AI.
  assert.ok(!h.slice(0, -1).some((l) => l.includes("AI call")));
});

test("a busy day counts in plain words, singular and plural", () => {
  const h = headlines(row({ signins: 1, leads: 3, estimates: 2, mediaBlocked: 4, mediaOk: 1 }), totals, 7).join(" ");
  assert.ok(h.includes("1 sign-in today."));
  assert.ok(h.includes("3 new leads"));
  assert.ok(h.includes("2 estimates were made"));
  assert.ok(h.includes("1 picture, GIF or video was added today, and 4 were turned away"));
});

test("the last line always sums the whole period", () => {
  const h = headlines(row(), { leads: 9, signups: 2, mediaBlocked: 1, aiCalls: 40 }, 30);
  assert.equal(h[h.length - 1], "Over 30 days: 9 leads, 2 sign-ups, 40 AI calls, 1 media uploads turned away.");
});
