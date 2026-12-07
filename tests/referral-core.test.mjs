import test from "node:test";
import assert from "node:assert/strict";
import { normalizeInvitationCode, createInvitationCode, readInvitationCode, buildInvitationLink } from "../referrals/referral-core.mjs";

test("normalizes OLFX handles and rejects other formats", () => {
  assert.equal(normalizeInvitationCode(" Carlos@OLFX "), "carlos@olfx");
  for (const value of [null, 42, "", "a@olfx", "123456@olfx", "nolo", "nolo@gmail.com", "nolo@@olfx", "ana-maria@olfx", "nolo@olfx.com"])
    assert.equal(normalizeInvitationCode(value), null);
});
test("generates handles from first names and collision candidates", () => {
  assert.equal(createInvitationCode("Carlos Rivera"), "carlos@olfx");
  assert.equal(createInvitationCode("María José"), "maria@olfx");
  assert.equal(createInvitationCode("Erick Delgado"), "erick@olfx");
  assert.equal(createInvitationCode("Nolo"), "nolo@olfx");
  assert.equal(createInvitationCode("Carlos Rivera", 2), "carlos2@olfx");
  assert.equal(createInvitationCode("Carlos", 3), "carlos3@olfx");
  assert.equal(normalizeInvitationCode(createInvitationCode("A".repeat(100), 22)), "a".repeat(33) + "22@olfx");
  assert.throws(() => createInvitationCode("!!!"));
  assert.throws(() => createInvitationCode("Nolo", 0));
});
test("share links safely encode the at sign and reject duplicate refs", () => {
  const link = buildInvitationLink("https://portal.example/?lang=es&ref=old", "CARLOS@OLFX");
  assert.equal(readInvitationCode(link), "carlos@olfx");
  assert.equal(new URL(link).searchParams.get("lang"), "es");
  assert.match(link, /ref=carlos%40olfx/);
  assert.equal(readInvitationCode("https://portal.example/?ref=carlos@olfx&ref=maria@olfx"), null);
  assert.throws(() => buildInvitationLink("http://portal.example", "carlos@olfx"));
  assert.throws(() => buildInvitationLink("https://portal.example", "bad!"));
});
