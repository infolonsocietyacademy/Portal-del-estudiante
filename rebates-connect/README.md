# OLFX Rebates Connect · Monitor POST 1.1

La modalidad principal actual detecta las respuestas POST que Axi ya entrega en tu navegador y las sincroniza al portal. Requiere mantener **F12 abierto**. No crea consultas de Axi. Ver **MONITOR_POST.md** para actualizar y usar el monitor. La sesión cifrada existente se reutiliza al actualizar.

Las capturas pueden llegar al portal con la zona horaria pendiente; en ese caso se retienen sin incrementar resultados del Challenge. La detección es automática por eventos y no envía información a una IA externa.

---

# Modalidad anterior: consultas programadas autorizadas

El servicio consulta el endpoint observado en el navegador: `POST https://partner.axi.com/Report/GetIBCustomerSettledRebateReportIB`. No requiere una API pública. La extensión ejecuta esa consulta **dentro de tu sesión de Axi**. No exporta cookies, contraseñas o tokens de Axi. El puente local entrega únicamente cuenta, orden, plataforma, símbolo, volumen, cierre, Paid, importe y moneda al servicio Windows. Este conserva su sesión del portal cifrada con DPAPI y envía los registros a Supabase.

## Instalar una vez

1. Descargar y extraer `OLFX_Rebates_Connect.zip` en la VPS. El instalador descarga Python privado desde python.org y verifica el SHA256 oficial; no requiere instalar Python para todos los usuarios ni altera el Python existente.
2. Ejecutar `INSTALAR.cmd` y aceptar la elevación de administrador. El runtime queda en `C:\ProgramData\OLFXRebatesConnect\runtime\python-3.13.17`. Si Windows bloquea el script por su política de ejecución, no cambies la política de toda la máquina: contacta al administrador para ejecutar o firmar `Install.ps1` conforme a su política.
3. Introducir **correo y contraseña de una cuenta administrativa dedicada de tu Portal del Trader**, no los de Axi. La contraseña se usa una vez, no se guarda. La clave pública del portal viene incluida; no necesitas buscarla.
4. Escribir la zona UTC de **Closed Time** confirmada con Axi. Si no la conoces, dejarla vacía: la instalación termina, pero la extracción espera. Luego ejecutar `CONFIGURAR_ZONA.cmd` como administrador. No asumir la zona de Puerto Rico para el reporte.
5. Confirmar moneda USD. El lector también exige que cada importe indique USD.
6. En el navegador de la VPS abrir `edge://extensions` (Edge) o `chrome://extensions` (Chrome). Activar **Modo desarrollador**, pulsar **Cargar desempaquetada** y seleccionar `C:\ProgramData\OLFXRebatesConnect\browser-extension`.
7. Recargar la página de Axi donde ya iniciaste sesión y dejarla abierta.
8. En Gestionar Challenge → OLFX Rebates Connect, registrar la autorización de automatización de Axi y seleccionar el modo autorizado. La autorización de la promoción y sus premios es independiente.

## Qué es automático y qué requiere atención

Con la extensión instalada, la sesión de Axi abierta, la zona confirmada y la autorización registrada, el servicio programa una consulta cada cinco minutos. La extensión despierta cada minuto y recoge los trabajos del servicio local. La entrega despierta al servicio para sincronizar de inmediato con Supabase. Las consultas solo se programan en modo autorizado. Excel sigue siendo una alternativa independiente.

El servicio Windows arranca después de reiniciar. **Esta modalidad necesita además iniciar sesión en Windows y abrir el navegador con la extensión y la sesión de Axi**; no funciona únicamente con el servicio SYSTEM. Al vencer la sesión de Axi, iniciar sesión de nuevo y dejar la pestaña abierta. No se automatiza MFA ni CAPTCHA ni se intenta saltar controles de acceso. Esta modalidad no promete ejecución sin intervención indefinida.

No se ha ejecutado una prueba contra la sesión real del usuario desde ChatGPT ni se ha instalado en su VPS. La instalación y primera consulta siguen pendientes. El modo autorizado no debe activarse hasta confirmar que Axi permite la automatización. Un endpoint 200 no demuestra ese permiso.

## Integridad de datos

Se envían los campos del formulario observados, con `PageNumber` incremental y `PageSize=10`. Se vuelve a consultar desde el comienzo de la competencia más antigua menos un día hasta mañana para recoger liquidaciones tardías. El filtro de apertura es amplio para incluir operaciones abiertas previamente; validar en el primer ensayo que Axi acepta ese rango. Los registros se asignan en Supabase por la fecha de cierre en Puerto Rico, no por fecha de liquidación/importación.

Se elige **RebateAmount**, nunca Commission Earned. Solo Paid en USD; los demás estados se ignoran. No se envían nombres, correos ni el HTML completo. Si faltan columnas, hay datos inválidos, cambia el esquema, se repite una página o se exceden 2000 páginas/20000 registros, se detiene el recorrido y no se entrega un resultado parcial. La tabla vacía solo se acepta cuando conserva sus encabezados esperados. El parser admite el formato observado `04-Dec 2026 05:37 PM` y fechas ISO con zona explícita.

Las filas se encolan después de completar el recorrido. Cada lote de hasta 5000 filas se confirma de forma independiente por el endpoint existente. Supabase evita duplicados; los conflictos financieros bloquean el lote para conciliación. La cola SQLite conserva entregas fallidas ante caídas de Supabase. Una sesión revocada del portal requiere volver a configurar el agente.

## Seguridad y operación

El puente escucha exclusivamente en `127.0.0.1:18865`. No abrir puertos en el firewall ni publicar ese servicio. Requiere una clave aleatoria y rechaza orígenes de páginas web. La clave solo sirve para el puente local; no es una credencial Axi o Supabase. Se genera durante la instalación y queda dentro de la carpeta con ACL para SYSTEM y administradores. El navegador debe poder leer esa carpeta, por lo que este paquete está destinado a la sesión administrativa de la VPS. No copiar `bridge-config.js`, archivos `.dpapi` ni bases locales al repositorio o a ChatGPT.

- Tarea Windows: **OLFX Rebates Connect**.
- Logs sin credenciales ni datos de cuentas: `C:\ProgramData\OLFXRebatesConnect\agent.log`.
- Cola de entrega: `outbox.sqlite`. Trabajos del navegador: `browser-bridge.sqlite`.
- Detener: `Stop-ScheduledTask -TaskName 'OLFX Rebates Connect'` y desactivar la extensión.
- Reanudar: `Start-ScheduledTask -TaskName 'OLFX Rebates Connect'` y abrir Axi en el navegador.

No lee MT5, no opera y no modifica OLFX Connect, Copy Trade ni Charts. La extensión tiene permisos únicamente sobre partner.axi.com y el puente de loopback. No contiene analítica ni servicios externos adicionales.

## Corrección de instalación con Python de usuario

La versión anterior detenía la instalación al encontrar Python dentro de `C:\Users`. La versión actual usa su propio runtime oficial (Python 3.13.17, 64 bits), sin modificar PATH, el launcher, paquetes o tareas de otros productos. El paquete embebido y su SHA256 se verificaron contra el manifiesto oficial: https://www.python.org/ftp/python/3.13.17/windows-3.13.17.json . No es necesario reinstalar ni eliminar el Python que usa OLFX Connect.
