# OLFX Challenge

Módulo permanente del Portal del Trader. Navegación del estudiante: **OLFX Challenge**. Administración: **Gestionar Challenge**. El módulo mantiene tablas, función Edge y servicio Windows independientes de Copy Trade, OLFX Charts, OLFX Connect y el módulo contable de rebates.

## Estado inicial

Cuatro semanas de diciembre de 2026, en `America/Puerto_Rico`, creadas como borradores. No hay operaciones ni participantes de ejemplo. La interfaz de estudiantes muestra un estado de preparación hasta activar una competencia. No se crean participantes automáticamente.

Para habilitar la promoción, el administrador debe revisar las condiciones de su entidad contractual de Axi y registrar una referencia a su aprobación escrita. La autorización de acceso automatizado se configura por separado; no equivale a aprobación de la promoción. Se identificó el endpoint POST y el formato real mediante DevTools. Se añadió un puente que consulta desde la sesión del navegador de la VPS, con extensión local y servicio Windows. La autorización de automatización de Axi, la instalación y la primera prueba real siguen pendientes. Ver `rebates-connect/README.md`.

## Operación de Excel

1. Exportar el reporte original **Settled Rebates** de Axi como `.xlsx`.
2. En Gestionar Challenge, seleccionar el archivo, confirmar la moneda USD y la zona UTC original de Closed Time. No asumir que la zona del reporte coincide con Puerto Rico.
3. Revisar la muestra y confirmar la importación. Columnas obligatorias: Account Number, Order ID, Platform, Symbol, Volume, Closed Time, Settlement Status, Rebate Amount.
4. Únicamente Paid cuenta. Los estados pendientes y Settled sin Paid se ignoran. No se infieren registros a partir de MT5 o de reportes contables previos.
5. El estudiante solicita vinculación de su cuenta; el administrador también puede vincular la cuenta al estudiante y verifica identidad del titular y correspondencia con su cliente IB usando evidencia externa, y registra la referencia. No basta conocer el número de cuenta.
6. El estudiante acepta las reglas y decide si autoriza su alias en el ranking. Sin consentimiento, su progreso es privado.

Se conserva precisión de hasta 12 decimales para rebates. Los importes se suman en Postgres como numeric; los porcentajes son el mismo número de dólares USD recibidos. Las filas se identifican por cuenta, plataforma, orden, símbolo y hora de cierre. Reimportar archivos o filas iguales no suma dos veces. Una fila con los mismos identificadores pero distinto importe o volumen cancela el lote completo: no se sobrescribe contabilidad. Los importes negativos y monedas distintas de USD requieren conciliación y no se importan.

Closed Time acepta fecha/hora ISO, valores de fecha numéricos de Excel y `DD Mon YYYY HH:mm:ss`. Fechas locales ambiguas se rechazan. Los límites semanales son intervalos semiabiertos: inicio incluido, medianoche posterior al último día excluida. Las liquidaciones tardías corrigen la semana original.

## Premios

Por defecto 250% → $85; 500% → $150; 1000% → $300, solo el más alto. La administración puede configurar otras metas y la regla acumulativa para futuras competencias. Al existir premios aprobados, fechas y metas quedan bloqueadas en la base de datos. Las competencias pueden desactivarse y editar su presentación.

La aprobación y registro del pago se permiten después del cierre y con referencia de aprobación de Axi. **Registrar pago no transfiere dinero.** Requiere introducir la referencia del pago realizado. Si llegan rebates tardíos y aumenta el premio, se puede aprobar y registrar únicamente la diferencia respecto a lo pagado. El historial técnico guarda referencias de importación y eventos administrativos. No hay cierre automático definitivo: conciliar las liquidaciones antes de pagar.

## Seguridad

La función Edge verifica la sesión contra Supabase Auth y consulta el rol/status real en profiles. Ningún rol enviado por el cliente concede permisos. Las tablas financieras tienen RLS y permisos directos revocados a anon/authenticated. Las funciones financieras son SECURITY INVOKER y solo ejecutables por service_role. El estudiante recibe únicamente su progreso, cuentas propias y el ranking reducido a alias consentido, porcentaje y premio. Las referencias internas de aprobación no se entregan a estudiantes.

Realtime publica únicamente una señal de actualización sin datos financieros; los clientes vuelven a consultar el endpoint autenticado. Las credenciales de Axi permanecen en su sesión del navegador dentro de la VPS; no se exportan al conector ni a Supabase. Los informes contienen datos personales y financieros; mantener el archivo original en el almacenamiento seguro de la academia. No se publica el contenido del Excel en GitHub.

La equivalencia $1 = 1% permite inferir comisiones, aunque no se presenten importes de comisión al estudiante; esto debe figurar en el consentimiento/reglas.

## Despliegue y validación

Migración: `supabase/migrations/20261207001250_olfx_challenge.sql`. Función Edge: `olfx-challenge`. Frontend estático en index.html y challenge/. Instalador independiente Windows: rebates-connect/Install.ps1.

Validación local: `npm test`, `python -m unittest discover -s tests -p rebates_connect_test.py`. Las pruebas de base de datos usan PGlite aislado; las de API usan transporte simulado y no crean datos en producción. Se revisó el diseño con estados vacíos en escritorio y marcos de 390/820 px. Windows CI verifica DPAPI y la sintaxis del instalador; la instalación real y el reinicio de la VPS requieren acceso a esa máquina. No se ha realizado una importación con un Excel real del usuario en esta implementación.

La revisión de Supabase informa tablas con RLS sin políticas para las tablas exclusivamente de servidor: es intencional, su acceso directo está revocado y la función Edge usa service_role. Referencia: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy

## Monitor POST 1.1

El modo browser_observed captura respuestas POST reales mediante una extensión DevTools (F12 abierto), sin emitir solicitudes nuevas. La tabla olfx_challenge_captures conserva etiquetas de cierre sin zona y no expone datos directamente a estudiantes. Las capturas esperan una zona de origen confirmada antes de pasar al cálculo de porcentajes. El modo axi_authorized conserva su autorización separada para consultas programadas; los premios siguen condicionados a la aprobación promocional. Ver rebates-connect/MONITOR_POST.md.

## Vista de seguimiento sin cuenta Axi propia

La tabla olfx_challenge_observers permite conceder acceso de lectura a una cuenta activa concreta sin convertirla en administradora del portal. El endpoint comprueba este permiso en servidor. La vista permite revisar competencias en borrador, ver los alias que consintieron aparecer, porcentajes confirmados, metas restantes y premios potenciales. No permite pagos, configuración, importación, lectura de comisiones, cuentas ajenas o identidades sin consentimiento. No exige que el observador vincule una cuenta Axi ni se inscriba. Las competencias y premios en borrador permanecen desactivados. La lista vacía informa la falta de participantes y no fabrica resultados.
