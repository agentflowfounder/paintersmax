import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPing, cleanPing, liveSummary, LIVE_MAX } from "../src/quotelive.ts";

const sid = "a".repeat(24);

test("a ping keeps only the step, service, device and ending, never personal details", () => {
  const p = cleanPing({ companySlug: "tyler-painters", sid, step: 2, svc: "interior", device: "phone", name: "Leo", email: "x@y.com" });
  assert.deepEqual(p, { id: sid, company: "tyler-painters", step: 2, svc: "interior", end: "", device: "phone", page: "" });
  assert.equal(cleanPing({ companySlug: "tyler-painters", sid: "short", step: 2 }), null);
  assert.equal(cleanPing({ companySlug: "Bad Slug!", sid, step: 2 }), null);
  assert.equal(cleanPing({ companySlug: "tyler-painters", sid, step: 9 }), null);
  assert.equal(cleanPing({ companySlug: "tyler-painters", sid, step: 1, svc: "roofing" })?.svc, "");
});

test("a session follows the visitor through the steps and records how it ended", () => {
  const t0 = new Date("2026-12-15T10:00:00Z");
  let list = applyPing([], cleanPing({ companySlug: "tp", sid, step: 1 })!, t0);
  list = applyPing(list, cleanPing({ companySlug: "tp", sid, step: 3, svc: "exterior" })!, new Date("2026-12-15T10:01:00Z"));
  list = applyPing(list, cleanPing({ companySlug: "tp", sid, step: 2 })!, new Date("2026-12-15T10:02:00Z"));
  assert.equal(list.length, 1);
  assert.equal(list[0]!.step, 3); // furthest step stays
  assert.equal(list[0]!.now, 2); // on screen now
  assert.equal(list[0]!.svc, "exterior");
  list = applyPing(list, cleanPing({ companySlug: "tp", sid, step: 4, end: "duplicate" })!, new Date("2026-12-15T10:03:00Z"));
  assert.equal(list[0]!.end, "duplicate");
  list = applyPing(list, cleanPing({ companySlug: "tp", sid, step: 1 })!, new Date("2026-12-15T10:04:00Z"));
  assert.equal(list[0]!.end, ""); // trying a different project
  list = applyPing(list, cleanPing({ companySlug: "tp", sid, step: 5, end: "sent" })!, new Date("2026-12-15T10:05:00Z"));
  assert.equal(list[0]!.end, "sent");
  // The same id on another company's form is a separate session.
  list = applyPing(list, cleanPing({ companySlug: "up", sid, step: 1 })!, t0);
  assert.equal(list.length, 2);
});

test("live now shows only open sessions seen in the last 5 minutes; the list is capped", () => {
  const now = Date.parse("2026-12-15T10:10:00Z");
  const mk = (id: string, seen: string, end = "") => ({ id, company: "tp", step: 2, now: 2, svc: "", device: "phone" as const, start: seen, seen, end: end as any });
  const s = liveSummary([mk("1", "2026-12-15T10:08:00Z"), mk("2", "2026-12-15T10:00:00Z"), mk("3", "2026-12-15T10:09:00Z", "sent")], now);
  assert.deepEqual(s.active.map((x) => x.id), ["1"]);
  let list: any[] = [];
  for (let i = 0; i < LIVE_MAX + 5; i++) list = applyPing(list, cleanPing({ companySlug: "tp", sid: i.toString(16).padStart(16, "0"), step: 1 })!);
  assert.equal(list.length, LIVE_MAX);
});
