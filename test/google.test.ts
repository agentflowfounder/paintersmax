import test from "node:test";
import assert from "node:assert/strict";
import { readIdToken } from "../src/google.ts";

const jwt = (claims: object) => `${Buffer.from("{}").toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;

test("readIdToken reads email, verified flag, audience and issuer", () => {
  const c = readIdToken(jwt({ email: "Tyler@Gmail.com", email_verified: true, aud: "cid", iss: "https://accounts.google.com" }))!;
  assert.equal(c.email, "tyler@gmail.com");
  assert.equal(c.emailVerified, true);
  assert.equal(c.aud, "cid");
});

test("readIdToken copes with junk", () => {
  assert.equal(readIdToken(undefined), null);
  assert.equal(readIdToken("nodots"), null);
  assert.equal(readIdToken("a.@@@.c"), null);
  assert.equal(readIdToken(jwt({ email: "x@y.z" }))!.emailVerified, false);
});

import { handleGoogleStart } from "../src/google.ts";

test("Google sign-in carries 'keep me signed in' in the state cookie (D66)", async () => {
  const env: any = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" };
  const on = await handleGoogleStart(new Request("https://paintersmax.app/api/auth/google?keep=1"), env);
  assert.match(on.headers.get("set-cookie") ?? "", /pm_oauth_state=[0-9a-f]{64}\.k1;/);
  const off = await handleGoogleStart(new Request("https://paintersmax.app/api/auth/google"), env);
  assert.match(off.headers.get("set-cookie") ?? "", /pm_oauth_state=[0-9a-f]{64}\.k0;/);
  const moved = await handleGoogleStart(new Request("https://www.paintersmax.app/api/auth/google?keep=1"), env);
  assert.equal(moved.headers.get("location"), "https://paintersmax.app/api/auth/google?keep=1");
});
