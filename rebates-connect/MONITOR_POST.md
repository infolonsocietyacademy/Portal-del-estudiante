# Monitor automático de respuestas POST · versión 1.1

Este monitor escucha `chrome.devtools.network.onRequestFinished` dentro de las herramientas de desarrollador del navegador. Solo procesa `POST https://partner.axi.com/Report/GetIBCustomerSettledRebateReportIB` con estado 200. No requiere cookies exportadas ni contraseñas de Axi; no crea consultas de Axi nuevas ni sigue páginas por su cuenta.

## Actualizar una instalación existente

1. Extraer el ZIP actualizado sobre la carpeta de instalación original y ejecutar Install.ps1 como administrador. El instalador verifica y reutiliza las credenciales cifradas existentes, sin pedirlas de nuevo si siguen válidas. El runtime privado se reutiliza.
2. En `edge://extensions` o `chrome://extensions`, pulsar **Recargar** en OLFX Rebates Connect. La versión debe ser **1.1.0**. La carpeta sigue siendo `C:\ProgramData\OLFXRebatesConnect\browser-extension`.
3. En la pestaña de Axi, cerrar y volver a abrir F12. Dejar F12 abierto. No es necesario seleccionar el panel OLFX Rebates para capturar; ese panel muestra el estado y las colas.
4. Consultar Settled Rebates o cambiar de página. Cada respuesta POST real se captura y se entrega automáticamente al servicio.

Se capturan solo las páginas que Axi cargue mientras F12 está abierto. Abrir F12 después de una consulta no recupera su respuesta anterior: volver a consultar o recargar la página. No se afirma que una página capturada constituya un historial completo.

## Datos y fechas

El parser extrae solo Paid en USD y usa RebateAmount, no Commission Earned. Descarta nombre y correo. El cierre se conserva como `closed_at_raw`, una etiqueta de fecha y hora **sin zona**, hasta confirmar la zona real de Axi. No se inventa una hora UTC.

Con zona pendiente, las capturas llegan al portal y se guardan en una tabla de servidor, pero no incrementan porcentajes, ranking ni premios. La administración ve el número de filas pendientes. Una vez confirmada la zona y configurada con CONFIGURAR_ZONA.cmd, el servicio procesa las capturas retenidas. Los duplicados no suman dos veces. Los conflictos financieros cancelan el lote para conciliación.

La extensión retiene temporalmente la cola en su almacenamiento local de la VPS cuando el puente no responde, y el servicio tiene su propia cola SQLite para caídas de Supabase. El secreto del puente solo permite entregas locales autenticadas. No se envían cookies, cabeceras de autenticación o HTML completo al servicio ni a Supabase. Si se llena la cola del navegador se muestra el error y se debe restablecer la conexión antes de volver a consultar Axi.

## Modos y aprobaciones

**Monitor de respuestas POST** (`browser_observed`) es distinto de **consultas programadas autorizadas** (`axi_authorized`). El primero observa respuestas ya recibidas en el navegador; el segundo conserva el requisito de autorización registrada de Axi para programar solicitudes. El monitor no pretende acreditar esa autorización ni activa los premios promocionales, que conservan su aprobación independiente.

La detección es por eventos del navegador, sin enviar datos financieros a una IA externa. Documentación oficial de la API: https://developer.chrome.com/docs/extensions/reference/api/devtools/network
