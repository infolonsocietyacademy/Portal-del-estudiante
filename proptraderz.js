/* Read the provider's public WordPress content and show only its GEX pane.
   Provider scripts, event handlers and network-capable elements are never used. */
(() => {
  'use strict';
  const page = document.getElementById('propTraderzPage');
  const portal = document.getElementById('portal');
  if (!page || !portal) return;
  const endpoint = 'https://ucmfiqvppsemplfarqme.supabase.co/functions/v1/olfx-market-data-bridge?forceFunctionRegion=us-east-1';
  const bridgeKey = "sb_publishable_gZC8qPFG7IT99xU_kGRGlw_oO2410vE";
  const host = document.getElementById('ptzFrameHost');
  const status = document.getElementById('ptzStatus');
  const view = host.attachShadow({mode: 'open'});
  const refreshMs = 5 * 60 * 1000;
  let pending = null, loaded = false, timer = null, nextCheck = 0;
  let selectedGroup = '', selectedDataset = '';
  const selectedInstruments = new Map(), lastExports = new Map(), copiedExports = new Map(), unseenChanges = new Set();
  const visible = () => window.olfxMarketAccess?.allowed() === true && !portal.classList.contains('hidden') && !page.classList.contains('hidden') && !host.hidden;
  const active = () => visible() && document.visibilityState !== 'hidden';
  // Dataset labels carry the observation time. The copy block's date is the
  // export day and must never be used as the publication timestamp.
  function observationTime(label, meta) {
    const match = label.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:,\s*(20\d{2}))?,\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*(ET|EST|EDT)\b/i);
    if (!match) return null;
    const month = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(match[1].toLowerCase());
    const now = new Date();
    const knownYear = match[3] || meta.match(/observed\s+(20\d{2})-/i)?.[1];
    let year = Number(knownYear || now.getUTCFullYear());
    const hour = Number(match[4]) % 12 + (/pm/i.test(match[6]) ? 12 : 0);
    function inNewYork() {
      const wall = Date.UTC(year, month, Number(match[2]), hour, Number(match[5]));
      const offset = new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York',timeZoneName:'shortOffset'}).formatToParts(new Date(wall)).find(part => part.type === 'timeZoneName')?.value.match(/GMT([+-]\d+)/);
      return wall - Number(offset?.[1] || -5) * 3600000;
    }
    let result = inNewYork();
    if (!knownYear && result > now.getTime() + 86400000) {year--; result = inNewYork();}
    return Number.isFinite(result) ? result : null;
  }
  function updateClocks() {
    const remaining = Math.max(0, Math.ceil((nextCheck - Date.now()) / 1000));
    view.querySelectorAll('.olfxCheckTime').forEach(node => {node.textContent = pending ? '…' : `${String(Math.floor(remaining / 60)).padStart(2,'0')}:${String(remaining % 60).padStart(2,'0')}`;});
    view.querySelectorAll('.olfxCheckRing').forEach(node => node.style.setProperty('--check-progress', String(Math.min(100, remaining / 300 * 100)) + '%'));
    view.querySelectorAll('[data-observed]').forEach(node => {
      const minutes = Math.floor((Date.now() - Number(node.dataset.observed)) / 60000);
      node.textContent = minutes < 0 ? 'La fuente indica una hora futura; revisa su fecha.' : minutes < 1 ? 'Publicada hace menos de un minuto' : minutes < 60 ? `Publicada hace ${minutes} minutos` : minutes < 1440 ? `Publicada hace ${Math.floor(minutes / 60)} h ${minutes % 60} min` : `Publicada hace ${Math.floor(minutes / 1440)} días`;
      node.dataset.stale = String(minutes >= 1440);
    });
  }
  function schedule() {
    clearTimeout(timer); timer = null;
    if (!active()) return;
    updateClocks();
    timer = setTimeout(() => {if (active() && Date.now() >= nextCheck && !pending) void open(true); else schedule();}, 1000);
  }
  const safeStyle = value => !/url\s*\(|@import|expression\s*\(|<\/style/i.test(value);
  function sanitize(element) {
    const tags = new Set(['DIV', 'SPAN', 'BUTTON', 'P', 'SMALL', 'STRONG', 'B', 'BR', 'EM', 'H2', 'H3', 'H4']);
    element.querySelectorAll('script,style,iframe,object,embed,link,meta,svg,math,template,form,input,img,video,audio').forEach(node => node.remove());
    for (const node of [element, ...element.querySelectorAll('*')]) {
      if (!tags.has(node.tagName)) { node.replaceWith(...node.childNodes); continue; }
      for (const attr of [...node.attributes]) {
        if (!/^(id|class|style|title|role|tabindex|aria-[\w-]+|data-(copy|tip|dataset|gex-group))$/.test(attr.name) ||
            (attr.name === 'style' && !safeStyle(attr.value))) node.removeAttribute(attr.name);
      }
      if (node.tagName === 'BUTTON') node.type = 'button';
    }
    return element;
  }
  const levelNumbers = value => (value.match(/-?[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?/g) || [])
    .map(token => Number(token.replaceAll(',', ''))).filter(value => Number.isFinite(value) && value > 0);
  function radarData(card, reference) {
    const resistance = [], support = [];
    let flip = null;
    const collect = (label, values) => {
      if (/^call resistance(?: 0dte)?$|^resistance \(net gex\)$/i.test(label)) resistance.push(...values);
      if (/^put support(?: 0dte)?$|^support \(net gex\)$/i.test(label)) support.push(...values);
      if (/^gex flip(?: point)?$/i.test(label) && flip === null) flip = values[0] ?? null;
    };
    const raw = card.querySelector('.nqp-copy-btn')?.dataset.copy || '';
    for (const line of raw.split('\n')) {
      const split = line.indexOf(':');
      if (split >= 0) collect(line.slice(0, split).trim(), levelNumbers(line.slice(split + 1)));
    }
    card.querySelectorAll('.nqp-gex-row').forEach(row => {
      const label = row.querySelector('.nqp-gex-lbl')?.cloneNode(true);
      label?.querySelectorAll('.nqp-tip').forEach(node => node.remove());
      const name = (label?.textContent || '').replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim();
      const values = [...row.querySelectorAll('.nqp-gex-lvl,.nqp-gex-val')].flatMap(node => levelNumbers(node.textContent));
      collect(name, values);
    });
    const price = reference && levelNumbers(reference)[0] || null;
    return {price, flip,
      resistance: price === null ? null : resistance.filter(value => value >= price).sort((a,b) => a-b)[0] ?? null,
      support: price === null ? null : support.filter(value => value <= price).sort((a,b) => b-a)[0] ?? null};
  }
  function buildRadar(data) {
    const element = (tag, className, text) => {const node = document.createElement(tag); node.className = className; if (text) node.textContent = text; return node;};
    const format = value => value === null ? '—' : new Intl.NumberFormat('en-US', {maximumFractionDigits: 8}).format(value);
    const radar = element('div', 'olfxRadar olfxMarketLadder');
    const ladder = element('div', 'olfxLadder');
    const list = element('div', 'olfxLadderList');
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', 'Niveles de mercado ordenados de mayor a menor precio');
    const distance = value => value === null ? 'Sin nivel disponible' : data.price === null ? 'Precio no disponible' : `A ${format(Math.abs(value - data.price))} pts`;
    const flipDistance = data.flip === null ? 'Sin nivel disponible' : data.price === null ? 'Precio no disponible' : data.flip === data.price ? 'En el precio de referencia' : `${format(Math.abs(data.flip - data.price))} pts ${data.flip > data.price ? 'arriba' : 'abajo'}`;
    const entries = [
      {label:'GEX Flip', value:data.flip, kind:'pivot', hint:flipDistance},
      {label:'Resistencia cercana', value:data.resistance, kind:'resistance', hint:distance(data.resistance)},
      {label:'Referencia', value:data.price, kind:'reference', hint:data.price === null ? 'Precio no disponible' : 'Precio publicado'},
      {label:'Soporte cercano', value:data.support, kind:'support', hint:distance(data.support)}
    ];
    // The preview's ordering is dynamic: GEX Flip can be above OR below spot.
    // Missing levels are displayed last, without implying a price position.
    entries.sort((a,b) => Number.isFinite(a.value) && Number.isFinite(b.value) ? b.value-a.value : Number.isFinite(a.value) ? -1 : Number.isFinite(b.value) ? 1 : 0);
    for (const item of entries) {
      const node = element('div', 'olfxLadderRow');
      node.dataset.kind = item.kind;
      node.dataset.unavailable = String(!Number.isFinite(item.value));
      node.setAttribute('role', 'listitem');
      const dot = element('span', 'olfxLadderDot');
      dot.setAttribute('aria-hidden','true');
      const copy = element('div', 'olfxLadderText');
      copy.append(element('span','olfxLadderLabel',item.label),element('small','olfxLadderHint',item.hint));
      node.append(dot,copy,element('strong','olfxLadderValue',Number.isFinite(item.value) ? format(item.value) : '—'));
      list.append(node);
    }
    ladder.append(list,element('p','olfxLadderCaption','Orden de niveles por precio · separación visual no proporcional. Los niveles sin datos aparecen al final.'));
    radar.append(ladder);
    if ([data.price,data.support,data.resistance].every(Number.isFinite) && data.resistance > data.support && data.price >= data.support && data.price <= data.resistance) {
      const range = element('div', 'olfxRadarRange');
      range.setAttribute('role', 'img');
      range.setAttribute('aria-label', `Precio de referencia ${format(data.price)}, entre soporte ${format(data.support)} y resistencia ${format(data.resistance)}`);
      const track = element('div', 'olfxRadarTrack');
      const marker = element('span', 'olfxRadarMarker');
      marker.style.left = `${(data.price - data.support) / (data.resistance - data.support) * 100}%`;
      track.append(marker);
      if (data.flip !== null && data.flip >= data.support && data.flip <= data.resistance) {
        const flip = element('span', 'olfxRadarFlip');
        flip.style.left = `${(data.flip - data.support) / (data.resistance - data.support) * 100}%`;
        flip.title = 'GEX Flip ' + format(data.flip); track.append(flip);
      }
      const bounds = element('div', 'olfxRadarBounds');
      bounds.append(element('span', '', format(data.support)), element('span', '', format(data.resistance)));
      range.append(track, bounds); radar.append(range);
    }
    return radar;
  }
  function render(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const pane = doc.querySelector('.nqp-tab-pane[id$="_gex"]');
    const source = pane?.parentElement;
    if (!pane || !/^nqp_[a-z0-9]+$/i.test(source?.id || '') || !pane.querySelector('.nqp-gex-card')) {
      throw new Error('La fuente cambió de formato.');
    }
    // OLFX owns the presentation. Only sanitized market content comes from the source.
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = './olfx-market-data.css?v=20261216-market-ladder-v1';
    const root = document.createElement('div');
    root.id = source.id;
    root.className = 'olfxDataRoot';
    const warning = [...source.children].find(node => /Data is .*old/.test(node.textContent) && !node.className);
    if (warning) {
      const notice = sanitize(warning.cloneNode(true));
      notice.className = 'olfxDataNotice';
      notice.removeAttribute('style');
      root.append(notice);
    }
    const content = sanitize(pane.cloneNode(true));
    content.classList.add('active');
    content.querySelectorAll('[style]').forEach(node => node.removeAttribute('style'));
    const plainLabel = value => value.replace(/[\p{Extended_Pictographic}\uFE0F\u25B2\u25BC\u21E7\u21E9]/gu, '').trim();
    const groupLabels = {futures: 'Nasdaq / S&P 500', dow: 'Dow Jones', etf: 'ETFs', commodities: 'Commodities'};
    content.querySelector('.nqp-sec-hdr')?.remove();
    content.querySelectorAll('.nqp-gex-pill').forEach(button => {button.textContent = groupLabels[button.dataset.gexGroup] || plainLabel(button.textContent);});
    const datasetSelect = document.createElement('select');
    datasetSelect.className = 'olfxDatasetSelect';
    datasetSelect.setAttribute('aria-label', 'Conjunto de datos');
    const datasetNames = {production: 'Sesión del mercado', eod: 'Cierre · Experimental', intraday: 'Intradia · Experimental'};
    const observations = new Map();
    content.querySelectorAll('.nqp-ds-pill').forEach(button => {
      button.title = plainLabel(button.textContent);
      const meta = [...source.querySelectorAll('[id*="_ds_meta_"]')].find(node => node.id.endsWith('_ds_meta_' + button.dataset.dataset))?.textContent || '';
      observations.set(button.dataset.dataset, {time: observationTime(button.title, meta), label: button.title});
      button.textContent = datasetNames[button.dataset.dataset] || button.title;
      const option = document.createElement('option'); option.value = button.dataset.dataset; option.textContent = button.textContent;
      option.selected = button.classList.contains('active'); datasetSelect.append(option);
    });
    datasetSelect.addEventListener('change', () => {
      [...root.querySelectorAll('.nqp-ds-pill')].find(button => button.dataset.dataset === datasetSelect.value)?.click();
    });
    content.querySelector('.nqp-dataset-bar')?.prepend(datasetSelect);
    content.querySelectorAll('.nqp-tip').forEach(tip => {
      tip.tabIndex = 0;
      tip.setAttribute('role', 'button');
      tip.setAttribute('aria-label', 'Información del nivel');
      tip.setAttribute('aria-expanded', 'false');
      const toggle = () => {tip.classList.toggle('olfxTipOpen'); tip.setAttribute('aria-expanded', String(tip.classList.contains('olfxTipOpen')));};
      tip.addEventListener('click', toggle);
      tip.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {event.preventDefault(); toggle();}
        if (event.key === 'Escape') {tip.classList.remove('olfxTipOpen'); tip.setAttribute('aria-expanded', 'false');}
      });
    });
    content.querySelectorAll('.nqp-gex-card').forEach(card => {
      const price = card.querySelector('.nqp-gex-card-price');
      const reference = price?.textContent.match(/Price:\s*([0-9,.]+)/i)?.[1] || '';
      const radar = buildRadar(radarData(card, reference));
      if (price) {
        const quote = price.textContent.match(/Price:\s*([0-9,.]+)/i)?.[1];
        const previous = price.textContent.match(/Prev Close:\s*([0-9,.]+)/i)?.[1];
        const description = price.textContent.split('•')[0].trim();
        price.replaceChildren();
        const name = document.createElement('span'); name.className = 'olfxMarketName'; name.textContent = description;
        const amount = document.createElement('strong'); amount.className = 'olfxQuote'; amount.textContent = quote || '—';
        const closing = document.createElement('span'); closing.className = 'olfxPrevious'; closing.textContent = previous ? 'Cierre anterior  ' + previous : 'Precio de referencia';
        price.append(name, amount, closing);
      }
      const badge = card.querySelector('.nqp-flip-badge');
      if (badge) {
        badge.textContent = plainLabel(badge.textContent);
        badge.dataset.tone = /bearish|below/i.test(badge.textContent) ? 'down' : /bullish|above/i.test(badge.textContent) ? 'up' : 'neutral';
      }
      card.querySelectorAll('.nqp-gex-lbl').forEach(label => {
        for (const node of label.childNodes) if (node.nodeType === Node.TEXT_NODE) node.textContent = plainLabel(node.textContent);
      });
      const body = card.querySelector('.nqp-gex-body');
      if (!body) return;
      const levels = document.createElement('div'); levels.className = 'olfxLevelsPanel';
      // Retain the rows solely for complete TradingView exports (including DEX
      // and dealer levels); the long price list is no longer part of the UI.
      levels.hidden = true;
      const actions = document.createElement('div'); actions.className = 'olfxExportActions';
      const details = document.createElement('div'); details.className = 'olfxSourceNotes';
      for (const item of [...body.children]) {
        if (item.classList.contains('nqp-gex-em')) item.remove();
        else if (item.classList.contains('nqp-copy-btn')) actions.append(item);
        else if (item.classList.contains('nqp-gex-row')) {
          const label = item.querySelector('.nqp-gex-lbl')?.textContent || '';
          item.dataset.kind = /call|resistance/i.test(label) ? 'resistance' : /put|support/i.test(label) ? 'support' : /flip|trigger/i.test(label) ? 'pivot' : 'neutral';
          levels.append(item);
        } else if (/^(Dealer Levels|DEX Exposure|Pin Risk)$/i.test(item.textContent.trim())) {
          item.className = 'olfxGroupHeading'; levels.append(item);
        } else if (item.textContent.trim()) {item.className = 'olfxSourceNote'; details.append(item);}
      }
      const center = document.createElement('section'); center.className = 'olfxUpdateCenter olfxRadarCenter';
      center.setAttribute('aria-label', 'Radar de niveles clave');
      const element = (tag, className, text) => {const node = document.createElement(tag); node.className = className; if (text) node.textContent = text; return node;};
      const eyebrow = element('p', 'olfxUpdateEyebrow', 'OLFX / MARKET DATA');
      const title = element('h3', 'olfxUpdateTitle', 'Radar de niveles clave');
      const subtitle = element('p', 'olfxUpdateSubtitle', 'Niveles respecto al precio de referencia publicado');
      const telemetry = element('div', 'olfxUpdateTelemetry');
      const publication = element('div', 'olfxPublication');
      publication.append(element('span', 'olfxUpdateLabel', 'ÚLTIMA DATA PUBLICADA'));
      const dataset = card.closest('.nqp-ds-panel')?.id.split('_ds_').at(-1) || 'production';
      const observed = observations.get(dataset);
      if (observed?.time) {
        const time = element('time', 'olfxPublicationTime', new Intl.DateTimeFormat('es-PR', {timeZone:'America/Puerto_Rico',hour:'numeric',minute:'2-digit'}).format(new Date(observed.time)));
        time.dateTime = new Date(observed.time).toISOString();
        const date = element('span', 'olfxPublicationDate', new Intl.DateTimeFormat('es-PR', {timeZone:'America/Puerto_Rico',dateStyle:'medium'}).format(new Date(observed.time)) + ' · PUERTO RICO');
        const age = element('span', 'olfxPublicationAge'); age.dataset.observed = String(observed.time);
        publication.append(time, date, age);
      } else {
        publication.append(element('strong', 'olfxPublicationUnavailable', 'Hora no disponible'), element('span', 'olfxPublicationDate', 'La fuente no indicó una fecha y hora verificables.'));
      }
      const ring = element('div', 'olfxRadarCheck');
      const ringText = element('div', 'olfxRadarCheckInner');
      const counter = element('strong', 'olfxCheckTime', '05:00'); counter.setAttribute('aria-label', 'Tiempo hasta la próxima comprobación');
      ringText.append(element('span', '', 'Próxima comprobación'), counter); ring.append(ringText);
      telemetry.append(publication, ring);
      const note = element('p', 'olfxUpdateHint', 'Comprobamos cada 5 minutos si la fuente publicó nuevos niveles.');
      const state = element('div', 'olfxUpdateState'); state.setAttribute('role', 'status');
      center.append(eyebrow, title, subtitle, radar, telemetry, note, state, actions);
      const exportNote = element('p', 'olfxRadarExportNote', 'Copia los niveles actualizados a tu indicador.');
      actions.append(exportNote);
      details.hidden = true;
      card._olfxUpdate = {state, actions, center, dataset};
      body.classList.add('olfxMarketLayout'); body.replaceChildren(center, levels, details);
    });
    root.append(content);
    view.replaceChildren(style, root);
    const instruments = document.createElement('div');
    instruments.className = 'olfxInstrumentNav';
    instruments.setAttribute('role', 'group'); instruments.setAttribute('aria-label', 'Seleccionar instrumento');
    content.querySelector('.nqp-gex-pills')?.after(instruments);
    const updateMarkets = () => {
      const group = root.querySelector('.nqp-gex-pill.active')?.dataset.gexGroup || 'futures';
      const dataset = root.querySelector('.nqp-ds-pill.active')?.dataset.dataset || 'production';
      const currentPanel = [...root.querySelectorAll('.nqp-ds-panel')].find(panel => panel.id === root.id + '_ds_' + dataset);
      const choices = [...(currentPanel || content).querySelectorAll('.nqp-gex-card[data-gex-group]')].filter(card => card.dataset.gexGroup === group && card.querySelector('.nqp-gex-card-title'));
      const symbolOf = card => card.querySelector('.nqp-gex-card-title')?.textContent.trim();
      let selected = selectedInstruments.get(group);
      if (!choices.some(card => symbolOf(card) === selected)) selected = choices.length ? symbolOf(choices[0]) : null;
      if (selected) selectedInstruments.set(group, selected);
      instruments.replaceChildren();
      choices.forEach(card => {
        const symbol = symbolOf(card);
        const button = document.createElement('button'); button.type = 'button'; button.textContent = symbol;
        button.className = 'olfxInstrumentButton'; button.setAttribute('aria-pressed', String(symbol === selected));
        button.addEventListener('click', () => {selectedInstruments.set(group, symbol); updateMarkets();});
        instruments.append(button);
      });
      root.querySelectorAll('.nqp-gex-card[data-gex-group]').forEach(card => card.classList.toggle('gex-visible', card.dataset.gexGroup === group && (!selected || symbolOf(card) === selected)));
    };
    root.querySelectorAll('.nqp-gex-pill').forEach(button => button.addEventListener('click', () => {
      root.querySelectorAll('.nqp-gex-pill').forEach(item => {
        item.classList.toggle('active', item === button);
        item.setAttribute('aria-pressed', String(item === button));
      });
      updateMarkets();
    }));
    root.querySelectorAll('.nqp-ds-pill').forEach(button => button.addEventListener('click', () => {
      const dataset = button.dataset.dataset;
      selectedDataset = dataset;
      datasetSelect.value = dataset;
      root.querySelectorAll('.nqp-ds-pill').forEach(item => {
        item.classList.toggle('active', item === button);
        item.setAttribute('aria-pressed', String(item === button));
      });
      root.querySelectorAll('.nqp-ds-panel').forEach(panel => { panel.style.display = panel.id === root.id + '_ds_' + dataset ? '' : 'none'; });
      root.querySelectorAll('[id*="_ds_meta_"]').forEach(meta => { meta.style.display = meta.id === root.id + '_ds_meta_' + dataset ? 'flex' : 'none'; });
      updateMarkets();
    }));
    // The public content API omits the provider's page-level TradingView button.
    // Build the text export locally; never execute provider scripts.
    const numbers = value => (value.match(/[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?/g) || []).map(token => token.replaceAll(',', ''));
    function tradingViewExport(raw, card) {
      const ticker = raw.match(/──\s*([A-Z0-9!]+)\s+KEY LEVELS/i)?.[1]?.toUpperCase();
      if (!ticker) return '';
      const rows = [];
      const add = (color, pattern, label, values) => {if (values.length) rows.push([ticker, color, pattern, '-2', label, ...values].join(',') + ';');};
      const types = {
        'GEX FLIP': ['yellow', 'dashed', 'GEX Flip', true],
        'GEX FLIP 0DTE': ['yellow', 'dotted', 'GEX Flip 0DTE', true],
        'CALL RESISTANCE': ['red', 'solid', 'Call Resistance'],
        'CALL RESISTANCE 0DTE': ['red', 'dotted', 'Call Res 0DTE'],
        'PUT SUPPORT': ['lime', 'solid', 'Put Support'],
        'PUT SUPPORT 0DTE': ['lime', 'dotted', 'Put Sup 0DTE'],
        'RESISTANCE (NET GEX)': ['red', 'dashed', 'Resistance net GEX'],
        'SUPPORT (NET GEX)': ['lime', 'dashed', 'Support net GEX']
      };
      let period = '';
      for (const line of raw.split('\n')) {
        if (/^\s*Expected Move Daily/i.test(line)) {period = 'Daily'; continue;}
        if (/^\s*Expected Move Weekly/i.test(line)) {period = 'Weekly'; continue;}
        const split = line.indexOf(':');
        if (split < 0) continue;
        const key = line.slice(0, split).trim().toUpperCase();
        const values = numbers(line.slice(split + 1));
        const type = types[key];
        if (type) add(type[0], type[1], type[2], type[3] ? values.slice(0, 1) : values);
        else if (period && (key === 'HIGH' || key === 'LOW')) add(period === 'Daily' ? 'white' : 'orange', 'dashed', 'EM ' + period + ' ' + (key === 'HIGH' ? 'High' : 'Low'), values.slice(0, 1));
      }
      const extras = {
        VOLTRIGGER: ['yellow', 'solid', 'Vol Trigger'], RISKPIVOT: ['yellow', 'dashed', 'Risk Pivot'],
        CTRANS: ['red', 'dotted', 'cTrans'], PTRANS: ['lime', 'dotted', 'pTrans'],
        'DEXD+': ['aqua', 'dashed', 'DEX D+'], 'DEXD-': ['aqua', 'dashed', 'DEX D−'],
        CHARMMAGNET: ['fuchsia', 'dashed', 'Charm Magnet'], PINSTRIKE: ['fuchsia', 'solid', 'Pin Strike'], MAXPAIN: ['fuchsia', 'dotted', 'Max Pain']
      };
      card?.querySelectorAll('.nqp-gex-row').forEach(row => {
        const label = row.querySelector('.nqp-gex-lbl')?.cloneNode(true);
        label?.querySelectorAll('.nqp-tip').forEach(node => node.remove());
        const key = (label?.textContent || '').replaceAll('−', '-').replace(/[^a-z0-9+\-]/gi, '').toUpperCase();
        const type = extras[key];
        if (type) add(type[0], type[1], type[2], numbers(row.querySelector('.nqp-gex-val')?.textContent || '').slice(0, 1));
      });
      if (!rows.length) return '';
      // OLFX AUTO GAMMA: only source observation metadata, never the clipboard time.
      const dataset = card?._olfxUpdate?.dataset || card?.closest('.nqp-ds-panel')?.id.split('_ds_').at(-1) || '';
      const observedAt = observations.get(dataset)?.time;
      const metadata = ['SOURCE=PropTraderz', 'GAMMA_MAPPING=' + (dataset === 'production' ? 'POSITIVE_ABOVE' : 'UNKNOWN'), 'GAMMA_MAPPING_0DTE=' + (dataset === 'production' ? 'POSITIVE_ABOVE' : 'UNKNOWN')];
      if (Number.isSafeInteger(observedAt) && observedAt > 0) {
        const date = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(observedAt));
        const get = type => date.find(part => part.type === type)?.value;
        metadata.push('DATA_DATE=' + get('year') + '-' + get('month') + '-' + get('day'));
        metadata.push('PUBLISHED_AT_MS=' + observedAt);
        // Local freshness policy (24h), not a provider guarantee or options expiry.
        metadata.push('VALID_UNTIL_MS=' + (observedAt + 24 * 60 * 60 * 1000));
      }
      // Never guess expiration from observation date. Accept only explicit offset-aware timestamps.
      const expiry = raw.match(/(?:^|\n)\s*(?:0DTE Expiry|0DTE Expiration|Expiry 0DTE)\s*:\s*(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2}))\s*(?:\n|$)/i)?.[1];
      const expiryMs = expiry ? Date.parse(expiry) : NaN;
      if (Number.isSafeInteger(expiryMs) && expiryMs > 0) metadata.push('EXPIRY_0DTE_MS=' + expiryMs);
      // Optional signed published totals: plain numbers only, not strike levels.
      for (const line of raw.split('\n')) {
        const total = line.match(/^\s*(Net GEX(?: 0DTE)?|Net Gamma Exposure(?: 0DTE)?)\s*:\s*([+−-]?\d+(?:,\d{3})*(?:\.\d+)?)\s*$/i);
        if (total) metadata.push((/0DTE/i.test(total[1]) ? 'NET_GEX_0DTE=' : 'NET_GEX=') + total[2].replaceAll(',', '').replaceAll('−', '-'));
      }
      return [...metadata, ...rows].join('\n');
    }
    async function copyLevels(value, message, onSuccess) {
      if (!value) {status.textContent = 'Esta tarjeta no tiene niveles disponibles para copiar.'; return;}
      try {
        await navigator.clipboard.writeText(value);
        status.textContent = message;
        onSuccess?.();
      } catch { status.textContent = 'El navegador no permitió copiar los niveles. Revisa el permiso del portapapeles.'; }
    }
    root.querySelectorAll('.ptz-tv-btn').forEach(button => button.remove());
    root.querySelectorAll('.nqp-copy-btn').forEach(button => {
      const raw = button.dataset.copy || '';
      const card = button.closest('.nqp-gex-card');
      const value = tradingViewExport(raw, card);
      if (!value) {button.remove(); return;}
      const update = card?._olfxUpdate;
      const key = (update?.dataset || 'production') + ':' + raw.match(/──\s*([A-Z0-9!]+)/i)?.[1];
      const previous = lastExports.get(key);
      if (previous && previous !== value) unseenChanges.add(key);
      lastExports.set(key, value);
      const stateText = () => {
        if (!update) return;
        const copied = copiedExports.get(key) === value;
        update.state.dataset.state = copied ? 'copied' : unseenChanges.has(key) ? 'new' : 'ready';
        update.state.replaceChildren();
        const heading = document.createElement('strong'); heading.textContent = copied ? 'Data copiada' : unseenChanges.has(key) ? 'Nueva data disponible' : 'Data disponible para tu indicador';
        const hint = document.createElement('span'); hint.textContent = copied ? 'Pégala en los ajustes de tu indicador de TradingView.' : 'Copia los niveles y actualiza tu indicador de TradingView.';
        update.state.append(heading, hint);
      };
      stateText();
      const tvButton = document.createElement('button');
      tvButton.type = 'button';
      tvButton.className = 'nqp-copy-btn ptz-tv-btn';
      tvButton.textContent = 'Copy for TradingView';
      tvButton.title = 'Copia los niveles en formato TradingView, compatible con OLFX GAMMA V3.6.3';
      tvButton.addEventListener('click', () => copyLevels(value, 'Formato TradingView copiado. Pégalo en la DATA de OLFX GAMMA V3.6.3 o en un indicador compatible.', () => {copiedExports.set(key, value); unseenChanges.delete(key); stateText();}));
      button.replaceWith(tvButton);
      if (update) update.center.append(update.actions);
    });
    root.querySelectorAll('.nqp-gex-pill').forEach(button => button.addEventListener('click', () => {selectedGroup = button.dataset.gexGroup;}));
    ([...root.querySelectorAll('.nqp-gex-pill')].find(button => button.dataset.gexGroup === selectedGroup) || root.querySelector('.nqp-gex-pill.active'))?.click();
    ([...root.querySelectorAll('.nqp-ds-pill')].find(button => button.dataset.dataset === selectedDataset) || root.querySelector('.nqp-ds-pill.active'))?.click();
    return source.querySelector('.nqp-hdr-sub')?.textContent.trim();
  }
  function stop() {
    clearTimeout(timer); timer = null;
    pending?.abort(); pending = null; loaded = false;
    view.replaceChildren();
    host.removeAttribute('aria-busy');
  }
  async function open(refresh = false) {
    if (!active() || pending || (loaded && !refresh)) return;
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 35000);
    const subtitle = document.getElementById('pageSubtitle');
    if (subtitle) subtitle.textContent = 'OLFX Market Data · Mesa de opciones';
    status.textContent = loaded ? 'Comprobando si hay nuevos niveles…' : 'Cargando data para tu indicador…';
    host.setAttribute('aria-busy', 'true');
    try {
      const {data:sessionData,error:sessionError}=await supabaseClient.auth.getSession();
      if(sessionError||!sessionData?.session?.access_token)throw new Error('Sesión no disponible. Inicia sesión nuevamente.');
      if(controller.signal.aborted||pending!==controller)return;
      const response = await fetch(endpoint, {signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',headers:{apikey:bridgeKey,Authorization:'Bearer '+sessionData.session.access_token}});
      const data=await response.json();
      if(!response.ok)throw new Error(data?.error||'Bridge HTTP '+response.status);
      if (pending !== controller || !visible()) return;
      render(data?.content?.rendered || '');
      loaded = true;
      status.textContent = 'Última comprobación: ' + new Intl.DateTimeFormat('es-PR', {timeZone:'America/Puerto_Rico',hour:'numeric',minute:'2-digit'}).format(new Date()) + ' PR';
    } catch (error) {
      if (pending === controller) status.textContent = 'No se pudieron cargar los niveles de PropTraderz. ' + (error?.name==='AbortError'?'Tiempo agotado. ':error?.message?error.message+' ':'') + (loaded ? 'Se conserva la última data cargada. ' : '') + 'Pulsa Recargar para reintentar.';
    } finally {
      clearTimeout(timeout);
      if (pending === controller) {pending = null; host.removeAttribute('aria-busy'); nextCheck = Date.now() + refreshMs; schedule();}
    }
  }
  document.getElementById('ptzReload').addEventListener('click', () => {void open(true);});
  document.querySelectorAll('[data-gex-view]').forEach(button => button.addEventListener('click', () => {
    queueMicrotask(() => {if (!visible()) stop(); else void open();});
  }));
  document.addEventListener('visibilitychange', () => {
    if (!active()) {clearTimeout(timer); timer = null;}
    else if (!loaded || Date.now() >= nextCheck) void open(true);
    else schedule();
  });
  const fullscreen = document.getElementById('ptzFullscreen');
  if (!page.requestFullscreen) fullscreen.hidden = true;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === page) await document.exitFullscreen();
      else await page.requestFullscreen();
    } catch { status.textContent = 'Este navegador no permite pantalla completa. Puedes consultar los niveles aquí.'; }
  });
  document.addEventListener('fullscreenchange', () => {
    const active = document.fullscreenElement === page;
    fullscreen.textContent = active ? 'Salir de pantalla completa' : 'Pantalla completa';
    fullscreen.setAttribute('aria-pressed', String(active));
  });
  window.addEventListener('olon:pagechange', event => {if (event.detail?.id === page.id) open(); else stop();});
  new MutationObserver(() => {if (!visible()) stop(); else open();}).observe(portal, {attributes: true, attributeFilter: ['class']});
  window.addEventListener('olfx:market-access', event => {if(event.detail?.allowed) open();else stop();});
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', () => {if (visible()) open();});
})();
