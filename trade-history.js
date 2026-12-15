(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const month = byId("historyMonth");
  const kind = byId("historyKind");
  const list = byId("historyList");
  const more = byId("historyMore");
  const empty = byId("historyEmpty");
  const periodFormat = new Intl.DateTimeFormat("es-PR",{month:"short",year:"numeric",timeZone:"UTC"});
  const dayFormat = new Intl.DateTimeFormat("es-PR",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  const pageSize = 25;
  let owner = null;
  let rows = [];
  let shown = pageSize;
  let individualDates = new Set();
  let monthOptionsKey = null;
  let renderedFilter = null;
  let rowNodes = new Map();
  const kindStorageKey=id=>"olon_history_kind_v1_"+id;
  function restoreKind(id){
    if(!id)return "";
    try{
      const value=localStorage.getItem(kindStorageKey(id))||"";
      return [...kind.options].some(option=>option.value===value)?value:"";
    }catch{return "";}
  }
  function saveKind(){
    const id=currentUser?.id;
    if(id)try{localStorage.setItem(kindStorageKey(id),kind.value);}catch{}
  }

  function parseDate(date){
    return new Date(date + "T00:00:00Z");
  }

  function option(value,label){
    return new Option(label,value);
  }

  function setMonths(preferred=month.value){
    const selected = preferred;
    const months = Array.from(new Set([window.olonAnalyticsCore.today().slice(0,7),...rows.map(row => row.date.slice(0,7)),...([window.olonHistoryRange?.selectedMonth?.()].filter(Boolean))])).sort().reverse();
    const optionsKey = months.join('|');
    if(monthOptionsKey === optionsKey) return;
    monthOptionsKey = optionsKey;
    month.replaceChildren(option("","Todo el historial"),...months.map(value => {
      const label = periodFormat.format(parseDate(value + "-01"));
      return option(value,label.charAt(0).toUpperCase() + label.slice(1));
    }));
    if(months.includes(selected)) month.value = selected;
  }

  function hasKind(row){
    if(kind.value === "trading") return isTradingRecord(row);
    if(kind.value === "deposit") return row.deposit > 0;
    if(kind.value === "withdrawal") return row.withdrawal > 0;
    return !kind.value||row.kind===kind.value;
  }

  function makeRow(row){
    const trades = isTradingRecord(row);
    const net = netAmount(row.gain,row.loss);
    const flow=window.olonMt5Ledger.cashFlow(row);
    const type = trades ? row.entry_scope === "trade" ? "Operación" : "Resumen diario" : flow.label;
    const style = trades ? net > 0 ? "good" : net < 0 ? "bad" : "" : "";
    const date = parseDate(row.date);
    const parts = [];
    if(!trades&&row.trade_time)parts.push(escapeHTML(row.trade_time)+" "+escapeHTML(row.time_label||"PR"));
    if(trades && row.entry_scope !== "trade" && individualDates.has(row.date)) parts.push("Resumen excluido del saldo: hay operaciones para esta fecha");
    if(trades && row.entry_scope === "trade"){
      if(row.trade_instrument) parts.push(escapeHTML(row.trade_instrument));
      if(row.trade_strategy) parts.push(escapeHTML(row.trade_strategy));
      if(row.trade_side) parts.push(row.trade_side === "buy" ? "Compra" : "Venta");
      if(row.trade_time) parts.push(escapeHTML(row.trade_time.slice(0,5))+" "+escapeHTML(row.time_label||"PR"));
      if(row.trade_risk) parts.push("Riesgo "+money(row.trade_risk), (net/row.trade_risk).toFixed(2)+" R");
    }
    if(trades) parts.push("Ganancia " + money(row.gain),"Pérdida " + money(row.loss));
    if(row.deposit && (trades || row.withdrawal)) parts.push("Depósito " + money(row.deposit));
    if(row.withdrawal && trades) parts.push("Retiro " + money(row.withdrawal));
    const note = escapeHTML(row.note) || "Sin nota";
    const amount = trades ? signedTradeMoney(net) : signedTradeMoney(flow.amount);
    return '<li class="historyRow"><div class="historyWhen"><time datetime="' + escapeHTML(row.date) + '">' +
      escapeHTML(Number.isFinite(+date) ? dayFormat.format(date) : row.date) + '</time><span>' + type + '</span></div>' +
      '<div class="historyDetail"><p>' + note + '</p>' + (parts.length ? '<small>' + parts.join(" · ") + '</small>' : "") + '</div>' +
      '<strong class="historyAmount ' + style + '">' + amount + '</strong>' + recordHistoryActions(row) + '</li>';
  }

  function renderPerformance(periodRows){
    const core=window.olonAnalyticsCore;
    const stats=core.stats(periodRows);
    const linked=Boolean(window.olonMtRecords?.linked?.());
    byId("historyWinrate").textContent=linked&&stats.winrate!==null?stats.winrate.toFixed(2)+"%":"—";
    byId("historyWL").textContent=linked?stats.wins+" / "+stats.losses:"—";
    byId("historyTradeCount").textContent=linked?String(stats.total):"—";
    const net=byId("historyNet");
    net.textContent=linked&&stats.total?signedTradeMoney(stats.net):"—";
    net.className=linked&&stats.net>0?"good":linked&&stats.net<0?"bad":"";
    const chart=byId("historyChartLine"),area=byId("historyChartArea"),count=byId("historyChartCount");
    const trades=periodRows.filter(core.trade).sort(core.compare);
    if(!linked||!trades.length){chart.removeAttribute("d");area.removeAttribute("d");count.textContent="Sin operaciones";return;}
    let total=0;const points=[0];for(const row of trades){total+=core.net(row);points.push(total);}
    // Keep the whole curve including zero; reduce drawing points for very large histories.
    let low=0,high=0;for(const point of points){low=Math.min(low,point);high=Math.max(high,point);}
    const span=Math.max(1,high-low),step=Math.max(1,Math.ceil((points.length-1)/1000));
    const coords=[];for(let i=0;i<points.length;i++){if(i%step!==0&&i!==points.length-1)continue;coords.push((i/(points.length-1)*600).toFixed(2)+","+(102-(points[i]-low)/span*94).toFixed(2));}
    const d="M"+coords.join(" L");
    chart.setAttribute("d",d);chart.setAttribute("stroke",stats.net<0?"#ff8796":"#54dca1");
    area.setAttribute("d",d+" L600,110 L0,110 Z");
    count.textContent=trades.length+" operaciones";
  }
  // Keep existing row elements during live synchronization so scrolling does
  // not lose its anchor, focus, or momentum (especially on mobile Safari).
  function reconcileRows(visibleRows,filterKey){
    const occurrences=new Map();
    const entries=visibleRows.map(row=>{
      const base=String(row.id ?? row.source_deal_id ?? '');
      const occurrence=occurrences.get(base)||0;
      occurrences.set(base,occurrence+1);
      return {key:JSON.stringify([base,occurrence]),html:makeRow(row)};
    });
    const unchanged=entries.length===list.children.length&&entries.every((entry,i)=>{
      const previous=rowNodes.get(entry.key);
      return previous?.html===entry.html&&previous.node===list.children[i];
    });
    const preserve=renderedFilter===filterKey;
    renderedFilter=filterKey;
    if(unchanged)return;
    const page=byId("historial");
    const active=preserve&&page&&!page.classList.contains("hidden")&&list.getClientRects().length>0;
    const nextKeys=new Set(entries.map(entry=>entry.key));
    let anchor=null,anchorTop=0;
    if(active){
      for(const [key,entry] of rowNodes){
        if(!nextKeys.has(key))continue;
        const rect=entry.node.getBoundingClientRect();
        if(rect.bottom>0&&rect.top<window.innerHeight){
          anchor=key;anchorTop=rect.top;break;
        }
      }
    }
    const next=new Map();
    for(const entry of entries){
      const previous=rowNodes.get(entry.key);
      let node=previous?.node;
      if(!node||previous.html!==entry.html){
        const template=document.createElement("template");
        template.innerHTML=entry.html;
        const fresh=template.content.firstElementChild;
        if(node)node.replaceWith(fresh);
        node=fresh;
      }
      next.set(entry.key,{node,html:entry.html});
    }
    for(const [key,entry] of rowNodes)if(!next.has(key))entry.node.remove();
    let cursor=list.firstElementChild;
    for(const {node} of next.values()){
      if(node!==cursor)list.insertBefore(node,cursor);
      cursor=node.nextElementSibling;
    }
    rowNodes=next;
    if(anchor!==null){
      const node=next.get(anchor)?.node;
      if(node){
        const delta=node.getBoundingClientRect().top-anchorTop;
        if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:"instant"});
      }
    }
  }

  function update(){
    const shared=window.olonHistoryRange?.bounds();
    month.disabled=false;
    month.title="Cambia el período del historial y del Resumen";
    const custom=month.querySelector('option[value="__range"]');
    if(shared){
      const selectedMonth=window.olonHistoryRange.selectedMonth?.();
      if(selectedMonth&&[...month.options].some(o=>o.value===selectedMonth)){
        if(custom)custom.remove();
        if(month.value!==selectedMonth)month.value=selectedMonth;
      }else if(!shared.start){
        if(custom)custom.remove();
        if(month.value!=="")month.value="";
      }else{
        if(!custom){const opt=option("__range","Rango seleccionado");opt.disabled=true;month.append(opt);}
        if(month.value!=="__range")month.value="__range";
      }
    }else if(custom)custom.remove();
    const bounds=window.olonHistoryRange?.summaryBounds?.()||window.olonAnalyticsCore.range("month");
    const periodRows=rows.filter(row=>window.olonAnalyticsCore.validDate(row.date)&&(!bounds.start||row.date>=bounds.start)&&row.date<=bounds.end);
    const selected=periodRows.filter(hasKind);
    const summary=totals(selected);
    renderPerformance(periodRows);
    byId("historyDeposits").textContent = money(summary.deposit);
    byId("historyWithdrawals").textContent = money(summary.withdrawal);
    for(const [id,value] of [["historyTransferIn",summary.transferIn],["historyTransferOut",summary.transferOut],["historyAdjustments",summary.adjustment]]){
      const cell=byId(id);if(cell)cell.textContent=money(value);
    }
    byId("historyTotal").textContent = String(selected.length);
    byId("historyRange").textContent = (selected.length===1?"1 registro":selected.length+" registros")+" · "+(bounds.start||"Inicio")+" → "+bounds.end;
    empty.hidden = Boolean(selected.length);
    empty.textContent = rows.length ? "No hay registros con estos filtros." : "Tus resultados, depósitos y retiros aparecerán aquí.";
    reconcileRows(selected.slice(0,shown),JSON.stringify([owner,bounds.start,bounds.end,kind.value]));
    more.hidden = shown >= selected.length;
    if(!more.hidden) more.textContent = "Ver más registros (" + (selected.length - shown) + ")";
  }

  function render(records){
    const id = currentUser?.id;
    const preferred=owner!==id?window.olonAnalyticsCore.today().slice(0,7):month.value;
    if(owner !== id){
      owner = id;
      month.value = "";
      kind.value = restoreKind(id);
      shown = pageSize;
      monthOptionsKey = null;
      renderedFilter = null;
      rowNodes.clear();
      list.replaceChildren();
    }
    rows = records.slice().reverse();
    individualDates = new Set(records.filter(window.olonAnalyticsCore.trade).map(row=>row.date));
    setMonths(preferred);
    update();
  }

  month.addEventListener("change",()=>{
    shown=pageSize;
    if(!window.olonHistoryRange?.applyMonth?.(month.value))update();
  });
  kind.addEventListener("change",()=>{saveKind();shown=pageSize;update();});
  more.addEventListener("click", () => { shown += pageSize; update(); });

  window.olonHistory = {render};
})();
