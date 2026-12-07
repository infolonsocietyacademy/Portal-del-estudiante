import test from "node:test";
import assert from "node:assert/strict";
import { normalizeInvitationCode, createInvitationCode, readInvitationCode, buildInvitationLink } from "../referrals/referral-core.mjs";

test("normalizes a valid name code and rejects malformed codes", () => {
  assert.equal(normalizeInvitationCode(" nolo "), "NOLO");
  for (const value of [null, 42, "", "A", "123456", "NOLO!", "ANA--MARIA", "-NOLO", "NOLO-"])
    assert.equal(normalizeInvitationCode(value), null);
});
test("generates memorable name codes and collision candidates", () => {
  assert.equal(createInvitationCode("Nolo"), "NOLO");
  assert.equal(createInvitationCode("María José"), "MARIA-JOSE");
  assert.equal(createInvitationCode("Erick Delgado"), "ERICK-DELGADO");
  assert.equal(createInvitationCode("Nolo", 2), "NOLO-2");
  assert.equal(createInvitationCode("Nolo", 3), "NOLO-3");
  assert.equal(normalizeInvitationCode(createInvitationCode("A".repeat(100), 22)), "A".repeat(37) + "-22");
  assert.throws(() => createInvitationCode("!!!"));
  assert.throws(() => createInvitationCode("Nolo", 0));
});
test("share links preserve portal parameters and replace an existing ref", () => {
  const link = buildInvitationLink("https://portal.example/?lang=es&ref=old", "nolo");
  assert.equal(readInvitationCode(link), "NOLO");
  assert.equal(new URL(link).searchParams.get("lang"), "es");
  assert.equal(readInvitationCode("https://portal.example/?ref=NOLO&ref=MARIA"), null);
  assert.throws(() => buildInvitationLink("http://portal.example", "NOLO"));
  assert.throws(() => buildInvitationLink("https://portal.example", "bad!"));
});
