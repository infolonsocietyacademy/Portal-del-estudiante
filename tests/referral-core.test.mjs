import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { normalizeInvitationCode, createInvitationCode, readInvitationCode, buildInvitationLink } from "../referrals/referral-core.mjs";

test("normalizes a valid code and rejects ambiguous or malformed codes", () => {
  assert.equal(normalizeInvitationCode(" olfx-n7k4p2 "), "OLFX-N7K4P2");
  for (const value of [null, 42, "", "OLFX-I7K4P2", "OLFX-O7K4P2", "OLFX-N7K4P2!", "OLFX-123456"])
    assert.equal(normalizeInvitationCode(value), null);
});
test("secure generator produces canonical codes", () => {
  for (let i = 0; i < 100; i++) {
    const code = createInvitationCode(webcrypto);
    assert.equal(normalizeInvitationCode(code), code);
  }
});
test("share links preserve portal parameters and replace an existing ref", () => {
  const link = buildInvitationLink("https://portal.example/?lang=es&ref=old", "olfx-n7k4p2");
  assert.equal(readInvitationCode(link), "OLFX-N7K4P2");
  assert.equal(new URL(link).searchParams.get("lang"), "es");
  assert.equal(readInvitationCode("https://portal.example/?ref=OLFX-N7K4P2&ref=OLFX-AAAAAA"), null);
  assert.throws(() => buildInvitationLink("http://portal.example", "OLFX-N7K4P2"));
  assert.throws(() => buildInvitationLink("https://portal.example", "bad"));
});
