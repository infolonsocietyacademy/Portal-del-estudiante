# OLFX Rebates Connect

Servicio independiente. No lee MT5, no abre operaciones y no modifica otros servicios OLFX.

## Estado de la integración Axi

No se ha confirmado una API o un método automatizado autorizado para esta cuenta IB. El POST observado devuelve HTML tras autenticación; un 200 no constituye autorización para automatizar. No se incluye scraping ni se reutilizan cookies del navegador. La alternativa operativa es importar el Excel original de **Settled Rebates** en **Gestionar Challenge**.

Solo `Paid` en USD. `Closed Time`, con su zona original confirmada, determina la semana de Puerto Rico. Nunca se usa la fecha de importación para asignar puntos. Datos pendientes no cuentan. Las cuatro semanas de diciembre de 2026 se crean como borradores.

## Instalar en la VPS Windows

1. Descargar esta carpeta desde el repositorio. Instalar Python 3.12 **para todos los usuarios**.
2. Abrir PowerShell como administrador y ejecutar `./Install.ps1` desde esta carpeta.
3. Introducir la clave **pública** anon/publishable de Supabase y las credenciales de una cuenta administrativa dedicada del portal. No introducir una clave service_role. La contraseña se usa una vez y no se guarda.
4. Se crea la tarea **OLFX Rebates Connect**, que arranca como SYSTEM después de reiniciar Windows y se ejecuta sin ventana. No requiere mantener CMD abierto ni iniciar sesión en Windows.
5. Verificar en el portal el último contacto y en el Programador de tareas el estado de la tarea. Reiniciar la VPS y comprobar que el contacto se renueva.

Las credenciales de sesión quedan cifradas con DPAPI de Windows, y la carpeta `C:\ProgramData\OLFXRebatesConnect` solo permite acceso a SYSTEM y administradores. No son portables a otro servidor. El agente renueva su token; si la sesión se revoca, ejecutar nuevamente el instalador. La cuenta dedicada debe estar activa y tener rol admin; revocarla detiene el acceso.

Mientras el modo sea Excel, el agente solo informa su estado cada cinco minutos. La importación funciona desde el portal incluso si la VPS está apagada.

## Cuando Axi autorice el acceso

Registrar por separado la aprobación de la promoción y la autorización de automatización. Obtener de Axi la documentación del endpoint/API, credenciales de servidor, zona de Closed Time, límites y política de paginación/relectura. Solo entonces implementar `axi_authorized_adapter.py` dentro de la carpeta protegida, con `fetch_settled_batches()` que devuelva lotes de hasta 5000 filas con el contrato del endpoint `olfx-challenge`, acción `import`, `source: axi_authorized`, `confirm_settled: true`, `confirm_usd: true`, `file_name`, `source_timezone` y `rows`.

Cada fila: `account_number`, `order_id`, `platform` (MT4/MT5/AXI), `symbol`, `volume` decimal en texto, `closed_at` ISO con zona, `settlement_status`, `amount` decimal en texto, `currency: USD`.

El adaptador debe completar todas las páginas, filtrar Paid y volver a leer todo el período de competencias no conciliadas para capturar liquidaciones tardías; conservar credenciales Axi en DPAPI, nunca en el repositorio. No cambiar a `axi_authorized` hasta disponer de ese adaptador y probarlo. Cada ciclo consulta cada cinco minutos y atiende la solicitud manual en el próximo ciclo. Un reinicio no borra la cola SQLite. Los duplicados se eliminan en Supabase. Un conflicto de importe o volumen cancela el lote y exige conciliación; no se sobrescriben importes financieros.

## Operación

- Logs rotativos: `C:\ProgramData\OLFXRebatesConnect\agent.log`; sin contraseñas, tokens, cuentas o cuerpos HTTP.
- Cola local durable: `outbox.sqlite`; retiene lotes fallidos para reintento.
- Detener: `Stop-ScheduledTask -TaskName 'OLFX Rebates Connect'`.
- Reanudar: `Start-ScheduledTask -TaskName 'OLFX Rebates Connect'`.
- Desinstalar: detener y ejecutar `Unregister-ScheduledTask -TaskName 'OLFX Rebates Connect'`; revocar la sesión de la cuenta dedicada. Los registros financieros del portal se conservan.

## Aprobación promocional

El acuerdo público de AxiTrader LLC, efectivo 18 de diciembre de 2025, cláusulas 3.2(d)-(e), exige aprobación escrita para materiales que mencionen Axi. No confirma que este concurso particular esté permitido ni identifica la entidad contractual de esta cuenta. Debe confirmarse con el representante de Axi la entidad, elegibilidad, premios por rebates y divulgación de comisiones mediante porcentajes antes de activar. Fuente: https://axidocs.s3.ap-southeast-2.amazonaws.com/media/svg/Axi_Affiliate_Agreement.pdf

La referencia escrita en administración habilita la competencia. El sistema no puede autenticar por sí solo la aprobación de Axi: el administrador responde por verificar el documento. No se envía correo a Axi ni se inscribe a estudiantes automáticamente.
