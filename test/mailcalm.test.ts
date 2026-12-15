import test from "node:test";
import assert from "node:assert/strict";
import { readCap, takeSlot } from "../src/mailcalm.ts";

test("one non-urgent email a day per inbox, case does not matter, and the list starts fresh each day", () => {
  const a = takeSlot(readCap(null), "Owner@Example.com", "2026-12-15");
  assert.equal(a.allowed, true);
  assert.deepEqual(a.next, { day: "2026-12-15", to: ["owner@example.com"] });
  assert.equal(takeSlot(a.next, "owner@example.com ", "2026-12-15").allowed, false);
  assert.equal(takeSlot(a.next, "other@example.com", "2026-12-15").allowed, true);
  const next = takeSlot(a.next, "owner@example.com", "2026-12-16");
  assert.equal(next.allowed, true);
  assert.deepEqual(next.next.to, ["owner@example.com"]);
  assert.equal(takeSlot(readCap(null), "", "2026-12-15").allowed, false);
  assert.deepEqual(readCap({ day: "nope", to: ["a", 5] }), { day: "", to: ["a"] });
});
