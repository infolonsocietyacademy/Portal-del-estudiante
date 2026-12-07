// OLFX Referral Network: public name-based identifiers, not credentials.
// Prefer a public display name or alias. Persist once per account with a UNIQUE
// constraint; the server must retry with the next ordinal on a unique conflict.
const CODE = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/;

export function normalizeInvitationCode(value) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return code.length >= 2 && code.length <= 40 && CODE.test(code) ? code : null;
}

export function createInvitationCode(publicName, ordinal = 1) {
  if (typeof publicName !== "string") throw new TypeError("Nombre inválido");
  if (!Number.isSafeInteger(ordinal) || ordinal < 1)
    throw new TypeError("Número de código inválido");
  const name = publicName.normalize("NFKD").replace(/\p{M}/gu, "")
    .toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^[-0-9]+|-+$/g, "");
  const suffix = ordinal === 1 ? "" : "-" + ordinal;
  const base = name.slice(0, 40 - suffix.length).replace(/-+$/g, "");
  if (base.length < 2) throw new TypeError("Escoge un nombre público o apodo válido");
  return base + suffix;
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
