/* OLFX Security Center V1 — Supabase Auth, no polling or token storage. */
(() => {
  "use strict";
  const page = document.getElementById("olfxSecurityPage");
  if (!page) return;
  const field = name => page.querySelector('[data-security-field="' + name + '"]');
  const action = name => page.querySelector('[data-security-action="' + name + '"]');
  const set = (name, value) => { field(name).textContent = value; };
  let generation = 0, owner = null, busy = false;
  const active = () => !page.classList.contains("hidden") && !document.getElementById("portal").classList.contains("hidden");
  const client = () => typeof supabaseClient !== "undefined" ? supabaseClient : null;
  function controls(enabled) {
    action("password").disabled = !enabled;
    action("others").disabled = !enabled;
    action("refresh").disabled = busy;
  }
  function reset() {
    generation++; owner = null;
    for (const name of ["email","last","mfa","assurance","device"]) set(name, "—");
    set("status", "Verificación pendiente");
    set("feedback", "");
    controls(false);
  }
  function formatDate(value) {
    const date = new Date(value || "");
    return Number.isFinite(date.getTime()) ? date.toLocaleString("es-PR", {dateStyle:"medium",timeStyle:"short"}) : "No disponible";
  }
  function deviceLabel() {
    const ua = navigator.userAgent || "";
    if (/iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad · navegador actual";
    if (/iPhone/i.test(ua)) return "iPhone · navegador actual";
    if (/Android/i.test(ua)) return "Android · navegador actual";
    if (/Windows/i.test(ua)) return "Windows · navegador actual";
    if (/Macintosh/i.test(ua)) return "Mac · navegador actual";
    return "Navegador actual";
  }
  async function refresh() {
    if (!active() || busy) return;
    reset();
    const ticket = generation;
    busy = true; controls(false);
    set("status", "Verificando con Supabase Auth…");
    try {
      const api = client();
      if (!api) throw new Error("Auth no disponible");
      const {data, error} = await api.auth.getUser();
      if (error || !data?.user) throw new Error("Sesión no verificada");
      if (ticket !== generation || !active()) return;
      const user = data.user;
      owner = user.id;
      set("status", "Sesión verificada");
      set("email", user.email || "No disponible");
      set("last", formatDate(user.last_sign_in_at));
      set("device", deviceLabel());
      const results = await Promise.allSettled([
        api.auth.mfa.listFactors(), api.auth.mfa.getAuthenticatorAssuranceLevel()
      ]);
      if (ticket !== generation || !active()) return;
      const factors = results[0].status === "fulfilled" ? results[0].value : null;
      const aal = results[1].status === "fulfilled" ? results[1].value : null;
      if (factors && !factors.error && Array.isArray(factors.data?.all)) {
        set("mfa", factors.data.all.some(f => f.status === "verified") ? "Factor verificado" : "Sin factores verificados");
      } else set("mfa", "No se pudo consultar");
      set("assurance", aal && !aal.error ? (aal.data?.currentLevel === "aal2" ? "AAL2 · segundo factor" : aal.data?.currentLevel === "aal1" ? "AAL1 · acceso inicial" : "No disponible") : "No se pudo consultar");
    } catch {
      if (ticket === generation && active()) {
        owner = null;
        set("status", "No se pudo verificar la sesión");
        set("feedback", "Vuelve a intentar o inicia sesión de nuevo.");
      }
    } finally {
      busy = false;
      controls(Boolean(owner && active()));
      if (active() && ticket !== generation) void refresh();
    }
  }
  action("refresh").addEventListener("click", () => void refresh());
  action("password").addEventListener("click", () => {
    if (busy || !owner || !active()) return;
    const trigger = document.getElementById("olonChangePasswordBtn");
    if (trigger) trigger.click();
    else set("feedback", "El módulo de contraseña no está disponible.");
  });
  action("others").addEventListener("click", async event => {
    if (!event.isTrusted || busy || !owner || !active()) return;
    if (!window.confirm("¿Cerrar las otras sesiones del portal? Tu sesión actual permanecerá abierta.")) return;
    const ticket = generation, expected = owner;
    busy = true; controls(false); set("feedback", "Revocando otras sesiones…");
    try {
      const api = client();
      const {data, error} = await api.auth.getUser();
      if (error || data?.user?.id !== expected || generation !== ticket || !active()) throw new Error("Sesión cambiada");
      const result = await api.auth.signOut({scope:"others"});
      if (result.error) throw result.error;
      if (generation === ticket && active()) set("feedback", "Otras sesiones revocadas. Los tokens de acceso ya emitidos pueden seguir válidos hasta expirar.");
    } catch {
      if (generation === ticket && active()) set("feedback", "No se pudo confirmar la revocación. Verifica tu sesión e intenta nuevamente.");
    } finally {
      busy = false; controls(Boolean(owner && active()));
      if (active() && generation !== ticket) void refresh();
    }
  });
  window.addEventListener("olon:pagechange", event => {
    if (event.detail?.id === page.id) { if (!busy) void refresh(); }
    else reset();
  });
  new MutationObserver(() => { if (!active()) reset(); }).observe(document.getElementById("portal"), {attributes:true,attributeFilter:["class"]});
  controls(false);
  if (active()) void refresh();
})();
