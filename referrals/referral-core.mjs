// OLFX Referral Network: shared invitation-code primitives.
// Codes are public identifiers, not credentials. Persist once per account with a
// database UNIQUE constraint and retry on collisions before exposing the code.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE = /^OLFX-[A-HJ-NP-Z2-9]{6}$/;

export function normalizeInvitationCode(value) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

export function createInvitationCode(random = globalThis.crypto) {
  const bytes = random.getRandomValues(new Uint8Array(6));
  return "OLFX-" + Array.from(bytes, byte => ALPHABET[byte & 31]).join("");
}

export function readInvitationCode(url) {
  const params = new URL(url).searchParams;
  const values = params.getAll("ref");
  return values.length === 1 ? normalizeInvitationCode(values[0]) : null;
}

export function buildInvitationLink(portalUrl, value) {
  const code = normalizeInvitationCode(value);
  if (!code) throw new TypeError("Código de invitación inválido");
  const url = new URL(portalUrl);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new TypeError("Se requiere una dirección HTTPS del portal");
  url.searchParams.set("ref", code);
  return url.toString();
}
