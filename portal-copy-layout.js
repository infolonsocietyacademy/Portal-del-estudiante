/* Copy Engine's actual layout, applied to the existing portal nodes. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const make = (tag, cls, text) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  function brand(caption) {
    const link = make('a', 'ctBrand');
    link.href = './index.html';
    link.setAttribute('aria-label', 'OLFX · ' + caption);
    link.innerHTML = '<span>OLF<b>X</b><i></i></span><small>' + caption + '</small>';
    return link;
  }
  function studentBrand(node, suffix) {
    const source = $('auth')?.querySelector('.homeBrand');
    const emblem = source?.querySelector('.olfxHeaderEmblem');
    const signature = source?.querySelector('.olfxHeaderSignature');
    if (!emblem || !signature) return;
    const clone = emblem.cloneNode(true);
    const ids = new Map();
    clone.querySelectorAll('[id]').forEach(el => {const old=el.id;const next=old+'-'+suffix;ids.set(old,next);el.id=next;});
    clone.querySelectorAll('*').forEach(el => {
      for(const attr of [...el.attributes]){
        if(attr.name==='id')continue;
        let value=attr.value;
        for(const [old,next] of ids){if(value==='#'+old)value='#'+next;value=value.split('url(#'+old+')').join('url(#'+next+')');}
        if(value!==attr.value)el.setAttribute(attr.name,value);
      }
    });
    node.replaceChildren(clone,signature.cloneNode(true));
    node.classList.add('olfxStudentBrand');
    node.setAttribute('aria-label','OLON Society Academy · Portal del Trader');
  }
  function routeButton(text, page, cls = 'btn') {
    const button = make('button', cls, text);
    button.type = 'button';
    button.addEventListener('click', () => {
      const nav = document.querySelector('#sidebar [data-page="' + page + '"]');
      window.showPage?.(page, nav);
    });
    return button;
  }
  function student() {
    const dashboard = $('dashboard');
    if (!dashboard?.classList.contains('olSummaryFocused') || dashboard.dataset.copyLayout) return;
    dashboard.dataset.copyLayout = 'ready';
    const workspace = make('div', 'ctWorkspace portalCopyWorkspace');
    const inspector = make('aside', 'ctInspector portalCopyInspector');
    inspector.setAttribute('aria-label', 'Mi cuenta y acceso');
    const layout = make('div', 'ctLayout portalCopyLayout');
    const welcome = $('portalWelcomeCard');
    const metrics = $('olonSummaryKPIs');
    const account = $('olonSummaryMT5');
    const goals = $('olonSummaryGoals');
    const license = $('vipPayment');
    if (!welcome || !metrics || !account || !goals || !license) return;

    // The same metric strip used above the master account in Copy Engine.
    const grid = metrics.querySelector('.olSummaryKPIGrid');
    grid.classList.add('ctMetrics');
    for (const [index, metric] of [...grid.children].entries()) {
      const copy = make('div', 'portalCopyMetricValue');
      copy.append(...metric.childNodes);
      const icon = make('span', 'ctMetricIcon');
      icon.setAttribute('aria-hidden', 'true');
      const paths = [
        '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M7 6V4h10v2M3 11h18"/>',
        '<path d="M3 17l6-6 4 3 8-10M15 4h6v6"/>',
        '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
        '<path d="M2 12h5l3-8 4 16 3-8h5"/>'
      ];
      icon.innerHTML = '<svg viewBox="0 0 24 24">' + paths[index] + '</svg>';
      metric.append(icon, copy);
    }
    const note = $('olonSummaryConnectionNotice');
    // Move the existing balance node so its live-data observers stay attached.
    const card = make('section', 'olfxCreditCard');
    card.setAttribute('aria-label', 'Tarjeta de tu cuenta de trading');
    const cardTop = make('div', 'olfxCreditTop');
    cardTop.append(make('strong', 'olfxCreditBrand', 'OLFX'), make('span', 'olfxCreditType', 'TRADER CARD'));
    const chip = make('span', 'olfxCreditChip');
    chip.setAttribute('aria-hidden', 'true');
    const balance = grid.firstElementChild;
    balance.classList.add('olfxCreditBalance');
    const cardBottom = make('div', 'olfxCreditBottom');
    const status = make('span', 'olfxCreditStatus', 'Comprobando conexión…');
    const connect = routeButton('Conectar cuenta', 'metaapiAccountsPage', 'olfxCreditConnect');
    cardBottom.append(status, connect);
    card.append(cardTop, chip, balance, make('span', 'olfxCreditAccount', 'MI CUENTA · METATRADER 5'), cardBottom);
    const crest = $('olfxTraderCrestTemplate');
    if (crest?.content) card.prepend(crest.content.cloneNode(true));
    metrics.replaceChildren(card, grid);
    const syncCard = () => {
      const linked = Boolean(window.olonMtRecords?.linked?.());
      status.textContent = linked ? 'Cuenta vinculada' : 'Sin cuenta conectada';
      connect.textContent = linked ? 'Ver cuenta' : 'Conectar cuenta';
    };
    if (note) new MutationObserver(syncCard).observe(note, {childList:true, characterData:true, subtree:true});
    window.addEventListener('olon:mt5-updated', syncCard);
    syncCard();
    if (note) metrics.append(note);
    // Elite Champion stays above the trading card on every screen size.
    const ranking = $('olonSummaryRanking');
    if (ranking) {
      ranking.classList.add('portalCopySection');
      workspace.append(ranking);
    }
    workspace.append(metrics);

    // Reuse the real welcome/profile and license controls; no duplicate IDs.
    inspector.append(license);
    welcome.classList.add('ctMasterStrip');
    const avatar = welcome.querySelector('.profileHeroAvatar');
    if (avatar) { avatar.classList.add('ctMasterAvatar'); welcome.prepend(avatar); }
    const identity = welcome.querySelector('.welcomeHeroContent');
    identity?.classList.add('ctMasterIdentity');
    if (identity) identity.prepend(make('span', 'ctMasterLabel', 'PORTAL DEL TRADER'));
    // Keep the actual profile nodes: saved names and avatar updates stay live.
    welcome.classList.add('olfxProfileGreeting');
    document.querySelector('#portal .portalPageInfo').prepend(welcome);

    account.classList.add('portalCopyAccount');
    inspector.prepend(account);
    goals.classList.add('portalCopySection','olfxGoalsPro');
    const goalsHeader = goals.querySelector('.olSummaryBlockHeader');
    if (goalsHeader) {
      const copy = goalsHeader.querySelector('div');
      if (copy) {
        copy.prepend(make('small','olfxGoalsEyebrow','OLFX / GOALS INTELLIGENCE'));
        const title = copy.querySelector('h3'), subtitle = copy.querySelector('p');
        if (title) title.textContent = 'Mis objetivos de trading';
        if (subtitle) subtitle.textContent = 'Tu progreso mensual y anual, justo debajo de tu rendimiento.';
      }
    }
    workspace.append(goals);
    for (const id of ['olonSummaryGrowth', 'olonSummaryCalendar', 'olonSummaryQuickLinks']) {
      const section = $(id);
      if (section) { section.classList.add('portalCopySection'); workspace.append(section); }
    }
    // Any added functional dashboard modules remain visible in the workspace.
    for (const child of [...dashboard.children]) if (child !== metrics) workspace.append(child);
    layout.append(workspace, inspector);
    dashboard.replaceChildren(layout);
  }
  function navigation() {
    const sidebar = $('sidebar');
    if (!sidebar || sidebar.dataset.copyLayout) return;
    sidebar.dataset.copyLayout = 'ready';
    sidebar.classList.add('ctSidebar');
    const top = sidebar.querySelector('.portalSidebarTop');
    top.querySelector('.olfxBrand')?.remove();
    const studentLogo=brand('PORTAL DEL TRADER'); studentBrand(studentLogo,'student-sidebar'); top.prepend(studentLogo);
    const eyebrow = sidebar.querySelector('.portalSidebarEyebrow');
    eyebrow.classList.add('ctAcademy');
    eyebrow.replaceChildren(document.createTextNode('OLON Society Academy'));
    sidebar.querySelector('.portalNav').classList.add('ctNavigation');
    sidebar.querySelector('.sidebarBottom')?.classList.add('ctSidebarBottom');
    const bottom = sidebar.querySelector('.sidebarBottom');
    if (bottom) bottom.prepend(make('p', 'portalCopyMotto', 'Tu estrategia.\nTus cuentas. Un solo lugar.'));
    const topbar = document.querySelector('#portal .portalTopbar');
    topbar.classList.add('ctTopbar');
    const title = make('span', 'ctBackLink portalCopyTopTitle', 'Portal del Trader');
    topbar.prepend(title);
    const actions = topbar.querySelector('.portalTopActions');
    actions.classList.add('ctTopbarRight');
    actions.prepend(make('span', 'ctPrivate', 'Espacio privado'));
    const heading = document.querySelector('#portal .portalPageInfo');
    heading.classList.add('ctPageHeading');
    const copy = make('div', 'portalCopyHeadingText');
    copy.append(...heading.childNodes);
    heading.append(copy, routeButton('Conectar cuenta', 'metaapiAccountsPage', 'btn portalCopyHeadingAction'));
    heading.querySelector('.portalTopBreadcrumb').textContent = 'OLFX CONNECT';
  }
  function quickNavigation() {
    const sidebar = $('sidebar');
    const nav = sidebar?.querySelector('.portalNav');
    if (!nav || sidebar.dataset.quickNavigation) return;
    sidebar.dataset.quickNavigation = 'ready';
    const top = sidebar.querySelector('.portalSidebarTop');
    top.classList.add('olfxMenuCover');
    const cover = make('img', 'olfxMenuCoverImage');
    cover.dataset.profilePhoto = 'cover';
    cover.alt = '';
    cover.hidden = true;
    const savedCover = document.querySelector('.terminalHeaderCover[data-profile-photo="cover"]');
    if (savedCover?.getAttribute('src') && !savedCover.hidden) {
      cover.src = savedCover.getAttribute('src'); cover.hidden = false;
    }
    cover.addEventListener('error', () => { cover.hidden = true; });
    const waves = make('span', 'olfxMenuWaves');
    waves.setAttribute('aria-hidden', 'true');
    const editCover = make('button', 'olfxMenuCoverEdit');
    editCover.type = 'button';
    editCover.dataset.editProfile = '';
    editCover.dataset.profileFocus = 'cover';
    editCover.setAttribute('aria-label', 'Cambiar portada del menú en Ajustes');
    editCover.title = 'Cambiar portada';
    editCover.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h4l2-3h4l2 3h4v13H4Z"/><circle cx="12" cy="13" r="3"/></svg>';
    top.prepend(cover, waves);
    top.append(editCover);
    const searchLabel = make('label', 'quickSearch');
    searchLabel.append(make('span', 'quickSearchLabel', 'Buscar sección'));
    const search = make('input', 'quickSearchInput');
    search.type = 'search'; search.placeholder = 'Buscar sección';
    search.setAttribute('aria-label', 'Buscar sección del portal');
    search.setAttribute('aria-controls', 'quickNavCards quickNavTools');
    searchLabel.append(search); nav.before(searchLabel);
    const cardsTitle = make('h3', 'quickNavTitle', 'Accesos rápidos');
    const cards = make('div', 'quickNavCards'); cards.id = 'quickNavCards';
    const toolsTitle = make('h3', 'quickNavTitle', 'Más herramientas');
    const tools = make('div', 'quickNavTools'); tools.id = 'quickNavTools';
    const buttons = [...nav.querySelectorAll('.portalNavLink:not(.adminNav)')];
    const pages = ['dashboard', 'metaapiAccountsPage', 'academyClassesPage', 'comparacion'];
    pages.forEach(page => {
      const button = buttons.find(node => node.dataset.page === page);
      if (button) { button.classList.add('quickNavCard'); cards.append(button); }
    });
    buttons.filter(button => !pages.includes(button.dataset.page)).forEach(button => tools.append(button));
    nav.querySelectorAll('.portalNavGroup:not(.adminNav)').forEach(node => node.remove());
    nav.prepend(cardsTitle, cards, toolsTitle, tools);
    const empty = make('p', 'quickSearchEmpty', 'No encontramos esa sección.');
    empty.hidden = true; empty.setAttribute('role', 'status'); nav.append(empty);
    const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    function filter() {
      const query = normalize(search.value.trim());
      buttons.forEach(button => button.classList.toggle('quickSearchHidden', !normalize(button.textContent).includes(query)));
      for (const [group, title] of [[cards, cardsTitle], [tools, toolsTitle]]) {
        title.hidden = ![...group.children].some(button => !button.classList.contains('quickSearchHidden') && !button.classList.contains('hidden'));
      }
      empty.hidden = !buttons.every(button => button.classList.contains('quickSearchHidden') || button.classList.contains('hidden'));
    }
    search.addEventListener('input', filter);
    new MutationObserver(() => {
      if (!sidebar.classList.contains('open') && search.value) { search.value = ''; filter(); }
    }).observe(sidebar, {attributes:true, attributeFilter:['class']});
    const exit = sidebar.querySelector('.portalExitBtn > span:last-child');
    if (exit) exit.textContent = 'Cerrar sesión';
  }
  function entry() {
    const auth = $('auth');
    if (!auth || auth.dataset.copyLayout) return;
    auth.dataset.copyLayout = 'ready';
    const sidebar = make('aside', 'ctSidebar portalCopyEntrySidebar');
    sidebar.setAttribute('aria-label', 'Navegación de OLFX');
    sidebar.append(brand('PORTAL DEL TRADER'), make('p', 'ctAcademy', 'OLON Society Academy'));
    const nav = make('nav', 'ctNavigation');
    const paths = ['<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>', '<path d="m2 9 10-6 10 6-10 6-10-6ZM6 12v7c4 3 8 3 12 0v-7"/>', '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M21 21v-3"/>', '<path d="M21 11a8 8 0 0 1-8 8H7l-4 3V6a3 3 0 0 1 3-3h7a8 8 0 0 1 8 8Z"/>'];
    [...auth.querySelectorAll('.homeNav>a')].forEach((link, index) => {
      link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + paths[index] + '</svg><span>' + link.textContent + '</span>';
      if (!index) link.classList.add('active');
      nav.append(link);
    });
    sidebar.append(nav);
    const bottom = make('div', 'ctSidebarBottom');
    bottom.append(make('span', 'ctDemoLabel', 'OLON SOCIETY ACADEMY'), make('p', '', 'Tu estrategia.\nTus cuentas. Un solo lugar.'), make('small', '', 'Portal del Trader · Puerto Rico'));
    sidebar.append(bottom);
    const shell = make('div', 'ctShell');
    const topbar = auth.querySelector('.homeTopbar');
    topbar.classList.add('ctTopbar');
    topbar.querySelector('.homeBrand').remove();
    topbar.prepend(make('span', 'ctBackLink', 'Portal del Trader'));
    topbar.querySelector('.homeNav').classList.add('ctTopbarRight');
    const main = auth.querySelector('.homeMain');
    main.classList.add('copyTradePage');
    const hero = auth.querySelector('.homeHero');
    const pageHeading = make('div', 'ctPageHeading');
    const title = make('div', '');
    title.append(make('span', 'ctEyebrow', 'OLFX CONNECT'), make('h1', '', 'Tu centro de trading.'), make('p', '', 'Tu formación. Tus resultados. Todas tus herramientas bajo control.'));
    pageHeading.append(title);
    const layout = auth.querySelector('.homeShell');
    layout.classList.add('ctLayout');
    main.prepend(pageHeading);
    hero.classList.add('ctWorkspace');
    hero.replaceChildren();
    const metrics = make('div', 'ctMetrics portalCopyEntryMetrics');
    for (const [label, value, help] of [['Formación', 'Academia', 'Clases y mentoría'], ['Análisis', 'Bitácora', 'Tu rendimiento, en contexto'], ['Comunidad', 'OLON', 'Comparte tu proceso']]) {
      const metric = make('div', ''); const copy = make('div', '');
      copy.append(make('span', '', label), make('strong', '', value), make('small', '', help)); metric.append(copy);metrics.append(metric);
    }
    hero.append(metrics);
    const strip = make('section', 'ctMasterStrip');
    const identity = make('div', 'ctMasterIdentity');
    identity.append(make('span', 'ctMasterLabel', 'OLON Society Academy'), make('h2', '', 'Tu siguiente paso empieza aquí.'), make('span', '', 'Entra a tu cuenta y continúa con tu proceso de trading.'));
    strip.append(make('span', 'ctMasterAvatar', 'O'), identity);hero.append(strip);
    const features = auth.querySelector('.homeFeatureGrid');
    hero.append(features);
    const login = $('homeAccess');
    login.classList.add('ctInspector');
    const intro = login.querySelector('.authPanelIntro');
    intro.classList.add('ctInspectorHeader');
    intro.querySelector('span').classList.add('ctEyebrow');
    const tape = $('homeMarketTape');
    const below = auth.querySelector('.homeBelow');
    below.append(tape);
    shell.append(topbar, main);auth.prepend(sidebar, shell);
  }
  function admin() {
    const sidebar = $('olAdminSidebar');
    if (!sidebar || sidebar.dataset.copyLayout) return;
    sidebar.dataset.copyLayout = 'ready';sidebar.classList.add('ctSidebar');
    sidebar.prepend(brand('ADMINISTRACIÓN'), make('p', 'ctAcademy', 'OLON Society Academy'));
    sidebar.querySelector('.olAdminRepoNav')?.classList.add('ctNavigation');
    document.querySelector('.olAdminWorkspaceTopbar')?.classList.add('ctPageHeading');
    const overview = document.querySelector('[data-admin-view="adminOverviewBlock"]');
    if (overview) {
      const metrics = overview.querySelector('.adminWorkspaceMetrics');
      metrics?.classList.add('ctMetrics');
      const hero = overview.querySelector('.adminWorkspaceHero');
      hero?.classList.add('ctMasterStrip');
      const inspector = overview.querySelector('.adminWorkspacePanels');
      inspector?.classList.add('ctInspector');
      const workspace = make('div', 'ctWorkspace');
      const layout = make('div', 'ctLayout portalCopyAdminLayout');
      if (metrics) workspace.append(metrics);
      if (hero) workspace.append(hero);
      for (const child of [...overview.children]) if (child !== inspector) workspace.append(child);
      layout.append(workspace);
      if (inspector) layout.append(inspector);
      overview.replaceChildren(layout);
    }
  }
  function heading() {
    const portal = $('portal');
    const dashboard = $('dashboard');
    const title = $('pageTitle');
    const summaryVisible = !portal?.classList.contains('admin-mode') && !dashboard?.classList.contains('hidden');
    if (title && summaryVisible) title.textContent = 'Resumen de rendimiento';
    $('portalWelcomeCard')?.toggleAttribute('hidden', !summaryVisible);
    document.querySelector('.portalCopyHeadingAction')?.toggleAttribute('hidden', !!dashboard?.classList.contains('hidden') || portal?.classList.contains('admin-mode'));
  }
  function mobileLayout() {
    const portal = $('portal');
    const dashboard = $('dashboard');
    const workspace = dashboard?.querySelector('.portalCopyWorkspace');
    const inspector = dashboard?.querySelector('.portalCopyInspector');
    const account = $('olonSummaryMT5');
    const license = $('vipPayment');
    const goals = $('olonSummaryGoals');
    const welcome = $('portalWelcomeCard');
    const auth = $('auth');
    const entryLayout = auth?.querySelector('.homeShell');
    const entryHero = auth?.querySelector('.homeHero');
    const entryLogin = $('homeAccess');
    const entrySidebar = auth?.querySelector('.portalCopyEntrySidebar');
    const entryTopbar = auth?.querySelector('.homeTopbar');
    const entryActions = auth?.querySelector('.homeNav');
    const phone = window.matchMedia('(max-width: 980px)');
    const compactEntry = window.matchMedia('(max-width: 980px)');
    const compactHeader = window.matchMedia('(max-width: 980px)');
    let lastPhone = null;
    if (entryActions) entryActions.classList.add('portalCopyEntryActions');
    if (account) {
      const details = make('details', 'portalCopyAccountDetails');
      details.append(make('summary', '', 'Estadísticas de la cuenta'));
      for (const node of [...account.children]) {
        if (node.matches('.olSummaryMT5Metrics,.olSummaryMT5Foot')) details.append(node);
      }
      account.append(details);
    }
    const more = $('portalMoreToggle');
    const moreLabel = more?.querySelector('.portalDockLabel');
    if (moreLabel) moreLabel.textContent = 'Más';
    const analysisLabel = portal?.querySelector('[data-dock-page="comparacion"] .portalDockLabel');
    if (analysisLabel) analysisLabel.textContent = 'Análisis';
    const topbar = portal?.querySelector('.portalTopbar');
    if (topbar) {
      const mark = make('span', 'portalCopyMobileWordmark');
      mark.innerHTML = 'OLF<b>X</b>';
      mark.setAttribute('aria-label', 'OLFX');
      const studentMark = make('span', 'portalCopyMobileWordmark olfxStudentMobileMark');
      studentBrand(studentMark,'student-mobile');
      mark.classList.add('olfxOriginalMobileMark');
      topbar.insertBefore(mark, topbar.querySelector('.portalTopActions'));
      topbar.insertBefore(studentMark, topbar.querySelector('.portalTopActions'));
    }
    $('chatFab')?.setAttribute('aria-label', 'Abrir Mentor Live');
    function arrange() {
      const mobile = phone.matches;
      if (workspace && inspector && welcome && account && license && goals && mobile !== lastPhone) {
        for (const panel of [account, license]) panel.classList.toggle('portalCopyMobilePanel', mobile);
        if (mobile) {
          goals.after(account, license);
        } else {
          inspector.append(account, license);
        }
        inspector.hidden = mobile;
        account.querySelector('.portalCopyAccountDetails').open = !mobile;
      }
      // Preserve the same live ranking node when the phone/tablet layout changes.
      const ranking = $('olonSummaryRanking');
      if (workspace && ranking && workspace.firstElementChild !== ranking) workspace.prepend(ranking);
      lastPhone = mobile;
      if (entryLayout && entryHero && entryLogin) {
        const first = compactEntry.matches ? entryLogin : entryHero;
        if (entryLayout.firstElementChild !== first) entryLayout.replaceChildren(first, compactEntry.matches ? entryHero : entryLogin);
      }
      if (entrySidebar && entryTopbar && entryActions) {
        if (compactHeader.matches && entryActions.parentElement !== entrySidebar) entrySidebar.insertBefore(entryActions, entrySidebar.querySelector('.ctNavigation'));
        else if (!compactHeader.matches && entryActions.parentElement !== entryTopbar) entryTopbar.append(entryActions);
      }
    }
    for (const media of [phone, compactEntry, compactHeader]) media.addEventListener('change', arrange);
    arrange();

    // Both visible menu triggers must open the administration's own drawer.
    const adminShell = $('olAdminWorkspace');
    function syncMenuState() {
      const admin = portal?.classList.contains('admin-mode');
      for (const trigger of [$('mobileMenuToggle'), more]) {
        trigger?.setAttribute('aria-controls', admin ? 'olAdminSidebar' : 'sidebar');
        if (admin) trigger?.setAttribute('aria-expanded', String(adminShell?.classList.contains('olAdminMenuOpen') || false));
      }
    }
    for (const trigger of [$('mobileMenuToggle'), more]) trigger?.addEventListener('click', event => {
      if (!portal?.classList.contains('admin-mode') || window.innerWidth > 980) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      document.querySelector('.olAdminMenuToggle')?.click();
      syncMenuState();
    }, true);
    if (adminShell) new MutationObserver(syncMenuState).observe(adminShell, {attributes:true, attributeFilter:['class']});
    if (portal) new MutationObserver(syncMenuState).observe(portal, {attributes:true, attributeFilter:['class']});
    syncMenuState();
  }
  function init() {
    if (document.body.dataset.copyEngineReady) return;
    document.body.dataset.copyEngineReady = 'true';
    document.body.classList.add('portalCopyEngine');
    navigation();quickNavigation();entry();student();admin();heading();mobileLayout();
    window.addEventListener('olon:pagechange', heading);
    window.addEventListener('olon:session', heading);
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
