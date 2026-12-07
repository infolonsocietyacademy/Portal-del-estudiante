/* Read-only XLSX import. JSZip 3.10.1; formulas and macros are never executed. */
(() => {
  "use strict";
  const MAX_ROWS = 5000;
  const norm = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const headers = {account_number:['Account Number'],order_id:['Order ID'],platform:['Platform'],symbol:['Symbol'],volume:['Volume'],closed_at:['Closed Time'],settlement_status:['Settlement Status'],amount:['Rebate Amount']};
  const aliases = Object.fromEntries(Object.entries(headers).map(([key,list]) => [key,list.map(norm)]));
  function xml(text,component="componente interno") {
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error("El Excel contiene XML no compatible en " + component + ".");
    const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/,""),"application/xml");
    const parserError = doc.getElementsByTagName("parsererror")[0];
    if (parserError) {
      const details = (parserError.textContent || "").trim().replace(/\s+/g," ").slice(0,200);
      throw Error("No se pudo interpretar " + component + " del Excel. " + details + " Exporta nuevamente el reporte original desde Axi.");
    }
    return doc;
  }
  const nodes = (parent,name) => Array.from(parent.getElementsByTagNameNS("*",name));
  function zipLimits(buffer) {
    const view = new DataView(buffer);
    let end = -1;
    for (let i = buffer.byteLength - 22; i >= Math.max(0,buffer.byteLength - 65557); i--) {
      if (view.getUint32(i,true) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw Error("Selecciona un archivo Excel .xlsx válido.");
    const count = view.getUint16(end + 10,true);
    let cursor = view.getUint32(end + 16,true), total = 0;
    if (count > 256 || count === 65535) throw Error("El Excel tiene demasiadas hojas o archivos internos.");
    for (let i = 0; i < count; i++) {
      if (cursor + 46 > buffer.byteLength || view.getUint32(cursor,true) !== 0x02014b50) throw Error("El archivo Excel está incompleto.");
      const unpacked = view.getUint32(cursor + 24,true);
      total += unpacked;
      if (unpacked > 16 * 1024 * 1024 || total > 32 * 1024 * 1024) throw Error("Este Excel es demasiado grande. Exporta un período más corto.");
      cursor += 46 + view.getUint16(cursor + 28,true) + view.getUint16(cursor + 30,true) + view.getUint16(cursor + 32,true);
    }
  }
  function decimal(value,label,negative=false) {
    // Axi Settled uses fractional rebates such as 0.2061528 USD. Preserve up to
    // twelve decimal places exactly; never silently round commission amounts.
    let text=String(value ?? "").trim().replace(/\s/g,"");
    if (/^-?\d+,\d{1,12}$/.test(text)) text=text.replace(",",".");
    const pattern=negative ? /^-?\d{1,9}(?:\.\d{1,12})?$/ : /^\d{1,9}(?:\.\d{1,12})?$/;
    if (!pattern.test(text)) throw Error(label+": formato numérico no válido.");
    const sign=text.startsWith("-")?"-":"";
    const [whole,rawFraction=""]=text.replace(/^-/,"").split(".");
    const significant=rawFraction.replace(/0+$/,"");
    const limit=negative?12:6;
    if(significant.length>limit) throw Error(label+": tiene más de "+limit+" decimales significativos.");
    const digits=String(BigInt(whole)), fraction=significant.padEnd(limit,"0");
    return (sign==="-"&&(digits!=="0"||significant!=="")?"-":"")+digits+"."+fraction;
  }
  function timestamp(value,date1904,offset) {
    let text=String(value).trim();
    if(/^\d{1,5}(?:\.\d+)?$/.test(text)){
      const epoch=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,30);
      text=new Date(epoch+Math.round(Number(text)*86400000)).toISOString().slice(0,19);
    }
    const named=text.match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4}) (\d{2}:\d{2}:\d{2})$/);
    if(named){const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];const m=months.indexOf(named[2].toLowerCase());if(m<0)throw Error('Mes inválido');text=named[3]+'-'+String(m+1).padStart(2,'0')+'-'+named[1].padStart(2,'0')+' '+named[4];}
    // Ambiguous locale dates are rejected; no browser-locale guessing.
    text=text.replace(' ','T');
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(text))throw Error('Closed Time debe incluir fecha ISO y hora, o fecha Excel numérica.');
    const calendar=text.slice(0,10);if(new Date(calendar+'T00:00:00Z').toISOString().slice(0,10)!==calendar)throw Error('Fecha de calendario inválida');
    const dated=text+(/(?:Z|[+-]\d{2}:\d{2})$/.test(text)?'':offset);
    const d=new Date(dated);
    if(!Number.isFinite(+d)||d.getUTCFullYear()<2000||d.getUTCFullYear()>2100)throw Error('Fecha de cierre inválida');
    return d.toISOString();
  }
  function column(reference) {
    const letters = String(reference || "").match(/^[A-Z]+/i)?.[0];
    if (!letters) throw Error("El Excel contiene una referencia de celda no válida.");
    let result = 0;
    for (const char of letters.toUpperCase()) result = result * 26 + char.charCodeAt(0) - 64;
    if (result > 256) throw Error("Este formato de Excel contiene demasiadas columnas.");
    return result - 1;
  }
  async function read(file,offset) {
    if (!/\.xlsx$/i.test(file.name)) throw Error("Selecciona un Excel .xlsx. Si tienes un .xls, guárdalo como .xlsx.");
    if (!file.size || file.size > 10 * 1024 * 1024) throw Error("El archivo debe pesar entre 1 byte y 10 MB.");
    if (!window.JSZip) throw Error("No cargó el lector de Excel. Actualiza el portal e inténtalo de nuevo.");
    if(!/^[+-](?:0[0-9]|1[0-4]):[0-5][0-9]$/.test(offset)) throw Error('Confirma la zona UTC del reporte original.');
    const buffer = await file.arrayBuffer();
    zipLimits(buffer);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buffer))).map(value => value.toString(16).padStart(2,"0")).join("");
    let zip;
    try { zip = await window.JSZip.loadAsync(buffer,{checkCRC32:true}); }
    catch { throw Error("No se pudo leer el Excel. Comprueba que no esté dañado ni protegido con contraseña."); }
    const readXml = async path => {
      const entry = zip.file(path);
      if (!entry) throw Error("Falta una hoja o componente del Excel.");
      return xml(await entry.async("string"),path);
    };
    const workbook = await readXml("xl/workbook.xml");
    const relationships = await readXml("xl/_rels/workbook.xml.rels");
    const date1904 = ["1","true"].includes(nodes(workbook,"workbookPr")[0]?.getAttribute("date1904"));
    const rels = new Map(nodes(relationships,"Relationship").filter(rel => rel.getAttribute("TargetMode") !== "External").map(rel => [rel.getAttribute("Id"),rel.getAttribute("Target")]));
    const sharedFile = zip.file("xl/sharedStrings.xml");
    const shared = sharedFile ? nodes(xml(await sharedFile.async("string"),"xl/sharedStrings.xml"),"si").map(si => nodes(si,"t").map(t => t.textContent).join("")) : [];
    const result = [], sheets = [], warnings = [];
    let matched = false, skippedTotals = 0, fallbackDates = 0, settledRows = 0;
    const settlements = new Set();
    for (const sheet of nodes(workbook,"sheet")) {
      const rel = sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id") || sheet.getAttribute("r:id");
      let target = rels.get(rel);
      if (!target) continue;
      target = target.startsWith("/") ? target.slice(1) : "xl/" + target;
      const safeParts = [];
      for (const part of target.split("/")) { if (part === "..") safeParts.pop(); else if (part && part !== ".") safeParts.push(part); }
      const doc = await readXml(safeParts.join("/"));
      const grid = nodes(doc,"row").map(row => {
        const cells = [];
        for (const cell of Array.from(row.children).filter(item => item.localName === "c")) {
          const type = cell.getAttribute("t");
          const raw = nodes(cell,"v")[0]?.textContent ?? "";
          cells[column(cell.getAttribute("r"))] = type === "s" ? shared[Number(raw)] ?? "" : type === "inlineStr" ? nodes(cell,"t").map(t => t.textContent).join("") : raw;
        }
        return {number:Number(row.getAttribute("r")),cells};
      });
      let headerIndex = -1, mapping;
      for (let i = 0; i < Math.min(30,grid.length); i++) {
        const names = grid[i].cells.map(norm), map = {};
        for (const [key,list] of Object.entries(aliases)) map[key] = names.findIndex(name => list.includes(name));
        if (Object.keys(headers).every(key => map[key] >= 0)) { headerIndex = i; mapping = map; break; }
      }
      if (headerIndex < 0) continue;
      matched = true; sheets.push(sheet.getAttribute("name") || "Hoja");
      for (const row of grid.slice(headerIndex + 1)) {
        if (!row.cells.some(value => String(value ?? "").trim())) continue;
        const get = key => String(row.cells[mapping[key]] ?? "").trim();
        if (!get("order_id") && row.cells.some(value => /^(grandtotal|total|totales|subtotal)$/.test(norm(value)))) { skippedTotals++; continue; }
        const location = (sheet.getAttribute("name") || "Hoja") + ", fila " + row.number;
        try {
          if(get('settlement_status').toLowerCase()!=='paid'){skippedTotals++;continue;}
          const account_number=get('account_number'),order_id=get('order_id');
          if(!/^\d{1,40}$/.test(account_number)||!/^\d{1,40}$/.test(order_id))throw Error('Identificador de cuenta u orden inválido');
          result.push({account_number,order_id,platform:get('platform').toUpperCase(),symbol:get('symbol'),volume:decimal(get('volume'),'Volume'),amount:decimal(get('amount'),'Rebate Amount',true),currency:'USD',settlement_status:'Paid',closed_at:timestamp(get('closed_at'),date1904,offset)});
        } catch (error) { throw Error(location + ": " + error.message); }
        if (result.length > MAX_ROWS) throw Error("El archivo supera 5,000 registros. Exporta un período más corto.");
      }
    }
    if (!matched) throw Error('Faltan columnas: '+Object.values(headers).map(x=>x[0]).join(', '));
    if (!result.length) throw Error('El reporte no contiene registros Paid.');
    return {rows:result,hash,name:file.name,ignored:skippedTotals};
  }
  window.olfxChallengeReader = {read,timestamp};
})();
