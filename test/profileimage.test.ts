import test from "node:test";
import assert from "node:assert/strict";
import { imageOk, isKind, profileKey, PROFILE_MAX_BYTES } from "../src/profileimage.ts";

test("profile pictures are kept per company", () => {
  assert.equal(profileKey(7, "avatar"), "profile/7/avatar");
  assert.equal(profileKey(8, "avatar"), "profile/8/avatar");
  assert.notEqual(profileKey(7, "cover"), profileKey(8, "cover"));
});
test("only the profile and header pictures are accepted", () => {
  assert.equal(isKind("avatar"), true);
  assert.equal(isKind("cover"), true);
  assert.equal(isKind("../other"), false);
});
test("picture type and size are checked", () => {
  assert.equal(imageOk("image/png", 1000), null);
  assert.ok(imageOk("application/pdf", 1000));
  assert.ok(imageOk("image/jpeg", PROFILE_MAX_BYTES + 1));
  assert.ok(imageOk("image/jpeg", 0));
});
