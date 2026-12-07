// OLFX Referral Network: public invitation handles, not email or credentials.
// Prefer a public first name or alias. Persist once per account with a UNIQUE
// constraint; the server must retry with the next ordinal on a unique conflict.
const DOMAIN = "@olfx";
const CODE = /^[a-z][a-z0-9]{1,34}@olfx$/;

export function normalizeInvitationCode(value) {
  if (typeof value !== "string") return null;
  const code = value.trim().toLowerCase();
  return CODE.test(code) ? code : null;
}

export function createInvitationCode(publicName, ordinal = 1) {
  if (typeof publicName !== "string") throw new TypeError("Nombre inválido");
  if (!Number.isSafeInteger(ordinal) || ordinal < 1)
    throw new TypeError("Número de código inválido");
  const firstName = publicName.trim().split(/\s+/u)[0];
  const name = firstName.normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^[0-9]+/g, "");
  const suffix = ordinal === 1 ? "" : String(ordinal);
  const base = name.slice(0, 35 - suffix.length);
  if (base.length < 2) throw new TypeError("Escoge un nombre público o apodo válido");
  return base + suffix + DOMAIN;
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
