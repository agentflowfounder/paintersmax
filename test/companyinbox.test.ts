import { test } from "node:test";
import assert from "node:assert/strict";
import { companyInbox } from "../src/email.ts";

const envWith = (owner: string | null) =>
  ({ DB: { prepare: () => ({ bind: () => ({ first: async () => (owner ? { email: owner } : null) }) }) } }) as any;

test("lead emails go to the painter: notification email first, then the owner's sign-in email", async () => {
  assert.equal(await companyInbox(envWith("owner@tyler.example"), 4, "office@tyler.example"), "office@tyler.example");
  assert.equal(await companyInbox(envWith("owner@tyler.example"), 4, null), "owner@tyler.example");
  assert.equal(await companyInbox(envWith("owner@tyler.example"), 4, "  "), "owner@tyler.example");
  // No inbox at all: null, and sendLeadEmail falls back to the master inbox so the lead is not lost.
  assert.equal(await companyInbox(envWith(null), 4, null), null);
});
