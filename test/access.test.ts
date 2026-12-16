import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCode, recoveryStep, MAX_WRONG, CODE_MINUTES, type Claim, type RecoveryReq } from "../src/access.ts";

const req = (over: Partial<RecoveryReq> = {}): RecoveryReq => ({ id: "a", userId: 1, email: "t@x.com", company: "T", note: "", at: "", status: "new", log: [], ...over });

// D69: one person cannot both check and approve; only God Mode or a master admin approves; link only after both steps.
test("locked-out help needs a check, then a different approver", () => {
  const god = { email: "god@x.com", god: true, role: "owner" };
  const owner2 = { email: "two@x.com", god: false, role: "owner" };
  const support = { email: "s@x.com", god: false, role: "support" };
  assert.equal(recoveryStep(req(), "check", support), null);
  assert.match(recoveryStep(req(), "approve", god) ?? "", /Check the person first/);
  const checked = req({ status: "checked", checkedBy: "god@x.com" });
  assert.match(recoveryStep(checked, "approve", god) ?? "", /second person/);
  assert.equal(recoveryStep(checked, "approve", owner2), null);
  assert.match(recoveryStep(checked, "approve", support) ?? "", /God Mode or a master admin/);
  assert.match(recoveryStep(req({ status: "approved" }), "deny", god) ?? "", /closed/);
});

const claim = (over: Partial<Claim> = {}): Claim => ({ companyId: 9, email: "o@x.com", phone: "", createdAt: "", expiresAt: new Date(Date.now() + 86_400_000).toISOString(), codeHash: "good", codeAt: Date.now(), sentAt: 0, wrong: 0, lockedUntil: 0, tokenHash: "t", ...over });

// D70: 5 wrong codes lock the link for 24 hours.
test("claim code: right code works, 5 wrong codes lock for 24 hours, old or expired codes fail", () => {
  const now = Date.now();
  assert.equal(checkCode(claim(), "good", now).result, "ok");
  let c = claim();
  for (let i = 1; i < MAX_WRONG; i++) {
    const o = checkCode(c, "bad", now);
    assert.equal(o.result, "wrong");
    c = o.next;
  }
  const last = checkCode(c, "bad", now);
  assert.equal(last.result, "locked");
  assert.ok(last.next.lockedUntil - now >= 24 * 3_600_000 - 1000);
  // Even the right code does not work while locked.
  assert.equal(checkCode(last.next, "good", now + 1000).result, "locked");
  assert.equal(checkCode(claim({ lockedUntil: now - 1 }), "good", now).result, "ok");
  assert.equal(checkCode(claim({ codeAt: now - (CODE_MINUTES + 1) * 60_000 }), "good", now).result, "no_code");
  assert.equal(checkCode(claim({ codeHash: "" }), "good", now).result, "no_code");
  assert.equal(checkCode(claim({ expiresAt: new Date(now - 1).toISOString() }), "good", now).result, "expired");
});
