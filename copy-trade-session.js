/* Same-origin Supabase session; never authorize using the cached portal profile. */
const SUPABASE_URL = 'https://xanhhfashgkyrvphprts.supabase.co';
const SUPABASE_KEY = 'sb_publishable_JQ9TWOn3GvY2nTth0JLHIQ_AtTgwz8B';
let currentUser = null;
const supabaseClient = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY);
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let checking = false, generation = 0;
  const deadline = promise => {
    let timeout;
    return Promise.race([promise, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(Error('No se pudo verificar la conexión. Reintenta sin cerrar tu sesión.')), 12000);
    })]).finally(() => clearTimeout(timeout));
  };
  function hidePrivate(message,title='Tu centro de copia') {
    currentUser = null;
    $('copyTradePage').classList.add('hidden');
    $('ctAuthGate').hidden = false;
    $('ctAuthMessage').textContent = message;
    $('ctAuthTitle').textContent = title;
    $('ctUserName').textContent = 'Mi cuenta';
    $('ctUserAvatar').textContent = 'O';
    window.dispatchEvent(new Event('olfx-copy-auth'));
  }
  async function verify() {
    if (checking) return;
    checking = true;
    const stamp = generation;
    $('ctAuthRetry').hidden = true;
    $('ctAuthRetry').textContent = 'Reintentar conexión';
    try {
      if (!supabaseClient) throw Error('No se pudo cargar la conexión. Comprueba internet y vuelve a abrir esta página.');
      const {data, error} = await deadline(supabaseClient.auth.getUser());
      if (stamp !== generation) return;
      if (error || !data?.user) {
        hidePrivate('Inicia sesión en el Portal del Trader para abrir tu centro de copia.');
        $('ctAuthRetry').hidden = false;
        return;
      }
      const user = data.user;
      const [profileResult, maintenanceResult] = await Promise.all([
        deadline(supabaseClient.from('profiles').select('id,full_name,role,status,copy_trade_enabled').eq('id', user.id).maybeSingle()),
        deadline(supabaseClient.from('olon_portal_maintenance').select('enabled').eq('id', true).single())
      ]);
      if (stamp !== generation) return;
      if (profileResult.error || maintenanceResult.error || typeof maintenanceResult.data?.enabled !== 'boolean')
        throw Error('No se pudo verificar el acceso. Comprueba la conexión y reintenta.');
      const profile = profileResult.data;
      if (!profile || profile.status !== 'active') {
        hidePrivate('Tu cuenta no tiene acceso activo. Consulta tu estado en el portal.');
        return;
      }
      const maintenanceAccess = !!user.email_confirmed_at &&
        ((user.email?.toLowerCase() === 'erickinventus@gmail.com' && profile.role === 'admin') ||
         (user.email?.toLowerCase() === 'nolotraderfx@gmail.com' && profile.role === 'student'));
      if (maintenanceResult.data.enabled && !maintenanceAccess) {
        hidePrivate('El Portal del Trader está en mantenimiento. Vuelve a intentarlo más tarde.');
        $('ctAuthRetry').hidden = false;
        return;
      }
      if(profile.copy_trade_enabled !== true){
        hidePrivate('Accede a Copy Trade con una membresía habilitada. Administración puede activar tu acceso desde el portal.','Activa tu membresía');
        $('ctAuthRetry').textContent = 'Actualizar acceso';
        $('ctAuthRetry').hidden = false;
        return;
      }
      currentUser = profile;
      $('ctUserName').textContent = profile.full_name?.split(' ')[0] || 'Mi cuenta';
      $('ctUserAvatar').textContent = (profile.full_name || 'O').charAt(0).toUpperCase();
      $('ctAuthGate').hidden = true;
      $('copyTradePage').classList.remove('hidden');
      window.dispatchEvent(new Event('olfx-copy-auth'));
    } catch (error) {
      if (stamp !== generation) return;
      hidePrivate(error.message || 'No se pudo verificar el acceso. Reintenta la conexión.');
      $('ctAuthRetry').hidden = false;
    } finally {
      checking = false;
    }
  }
  $('ctAuthRetry').addEventListener('click', () => void verify());
  window.addEventListener('olfx-copy-access-revoked',()=>{
    generation++;
    hidePrivate('Tu membresía de Copy Trade está desactivada. Administración puede habilitar tu acceso.','Activa tu membresía');
    $('ctAuthRetry').textContent='Actualizar acceso';
    $('ctAuthRetry').hidden=false;
  });
  supabaseClient?.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && currentUser && session?.user?.id !== currentUser.id)) {
      generation++;
      hidePrivate('Tu sesión cambió. Vuelve al portal para continuar.');
    }
    if (event === 'SIGNED_IN') setTimeout(() => void verify(), 0);
  });
  document.addEventListener('visibilitychange', () => {if (!document.hidden) void verify();});
  window.addEventListener('pageshow', event => {if (event.persisted) void verify();});
  setInterval(() => {if (!document.hidden) void verify();}, 30000);
  void verify();
})();
