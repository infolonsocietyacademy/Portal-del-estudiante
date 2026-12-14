/* OLFX institutional campaign HTML. Shared byte-for-byte with the Virginia Edge Function.
 * All user-provided subject/message values are escaped. No remote scripts or user HTML.
 */
(function(root){
  "use strict";
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const cleanMessage=value=>{
    const lines=String(value||"").trim().replace(/\r\n?/g,"\n").split("\n");
    let idx=-1;
    for(let i=lines.length-1;i>=0;i--){
      if(/^\s*\*{0,2}Erick Delgado\s*[|—–-]\s*NOLO\*{0,2}\s*$/i.test(lines[i])){idx=i;break;}
    }
    if(idx>=0&&lines.length-idx<=6){
      const start=idx>0&&/^\s*Atentamente,?\s*$/i.test(lines[idx-1])?idx-1:idx;
      return lines.slice(0,start).join("\n").trimEnd();
    }
    return lines.join("\n");
  };
  root.olfxRenderEmail=function(subject,message){
    const title=esc(String(subject||"").trim()||"Asunto del correo");
    const body=esc(cleanMessage(message)||"Tu mensaje aparecerá aquí.").replace(/\n/g,"<br>");
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><style>:root{color-scheme:light;supported-color-schemes:light}body{margin:0;padding:0}table{border-spacing:0}img{border:0} @media(max-width:480px){.olfx-email-outer{padding:12px!important}.olfx-email-main{padding:16px!important}}</style></head>'+
    '<body bgcolor="#e9edf3" style="margin:0;padding:0;background-color:#e9edf3;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;text-size-adjust:100%;">'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#e9edf3" style="width:100%;background-color:#e9edf3;"><tr><td class="olfx-email-outer" align="center" style="padding:24px;">'+
    '<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]-->'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background-color:#ffffff;border-radius:10px;overflow:hidden;color:#172033;font-family:Arial,Helvetica,sans-serif;">'+
    '<tr><td align="center" bgcolor="#000000" style="background-color:#000000;color:#ffffff;padding:26px 16px;border-bottom:4px solid #2563eb;border-radius:10px 10px 0 0;">'+
    '<img src="https://portal.olonsocietyacademy.com/assets/logo.png" width="88" alt="OLON Society Academy" style="width:88px;max-width:88px;height:auto;display:block;margin:0 auto 12px;color:#ffffff;">'+
    '<div style="color:#ffffff;font-size:15px;font-weight:bold;line-height:1.4;letter-spacing:2px;">OLON SOCIETY ACADEMY</div><div style="color:#b9c4d5;font-size:11px;line-height:1.5;margin-top:6px;letter-spacing:2px;">PORTAL DEL TRADER</div></td></tr>'+
    '<tr><td class="olfx-email-main" bgcolor="#ffffff" style="background-color:#ffffff;color:#172033;padding:32px;">'+
    '<div style="color:#2563eb;font-size:11px;line-height:1.4;letter-spacing:2px;font-weight:bold;">COMUNICADO OFICIAL</div>'+
    '<h1 style="font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.3;color:#101828;margin:12px 0 20px;font-weight:bold;overflow-wrap:anywhere;word-break:break-word;">'+title+'</h1>'+
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.65;color:#334155;overflow-wrap:anywhere;word-break:break-word;">'+body+'</div>'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr><td align="center" bgcolor="#f1f5f9" style="background-color:#f1f5f9;text-align:center;padding:20px 10px;border-radius:8px;">'+
    '<div style="font-size:12px;color:#475569;line-height:1.4;margin-bottom:8px;">ACCESO OFICIAL</div><div style="color:#1d4ed8;font-size:13px;line-height:1.5;margin-bottom:16px;overflow-wrap:anywhere;word-break:break-word;">portal.olonsocietyacademy.com</div>'+
    '<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td align="center" bgcolor="#2563eb" style="background-color:#2563eb;border-radius:6px;mso-padding-alt:13px 20px;"><a href="https://portal.olonsocietyacademy.com" style="display:inline-block;background-color:#2563eb;color:#ffffff!important;-webkit-text-fill-color:#ffffff;padding:13px 20px;border-radius:6px;text-decoration:none;font-weight:bold;font-size:14px;line-height:1.4;mso-padding-alt:0;">Acceder al Portal del Trader</a></td></tr></table></td></tr></table>'+
    '<div style="border-top:1px solid #e2e8f0;padding-top:22px;"><div style="color:#64748b;font-size:13px;line-height:1.4;margin-bottom:12px;">Atentamente,</div><div style="font-size:20px;font-weight:bold;color:#101828;line-height:1.3;">Erick Delgado | NOLO</div><div style="color:#475569;font-size:14px;line-height:1.6;">Fundador &amp; CEO<br>Desarrollador del Portal del Trader</div>'+
    '<table role="presentation" width="48" cellpadding="0" cellspacing="0" style="margin:12px 0;"><tr><td bgcolor="#2563eb" height="3" style="height:3px;background-color:#2563eb;font-size:0;line-height:0;">&nbsp;</td></tr></table>'+
    '<div style="font-size:13px;color:#2563eb;font-weight:bold;line-height:1.4;">OLON SOCIETY ACADEMY</div><div style="font-size:12px;color:#64748b;line-height:1.5;margin-top:4px;">Tecnología · Educación · Trading</div></div></td></tr>'+
    '<tr><td align="center" bgcolor="#000000" style="background-color:#000000;color:#aab5c6;text-align:center;padding:22px 12px;font-size:11px;line-height:1.8;border-radius:0 0 10px 10px;"><strong style="color:#ffffff;">OLON SOCIETY ACADEMY</strong><br>© 2026 · Todos los derechos reservados.<br>Comunicación institucional oficial</td></tr>'+
    '</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>';
  };
})(globalThis);
