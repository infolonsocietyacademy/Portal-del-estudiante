# OLFX Enterprise — cutover y controles de producción

## Estado verificado el 25 de diciembre de 2026
Virginia todavía declara `environment=virginia_staging` y `production_queue_enabled=false`. La cola nativa está protegida por un fence de origen; no desactivar ni eludir ese control. El agente observado reporta AXI-V78. El historial de Jeovanie ya está en Virginia, sin duplicados, pero no constituye prueba de sincronización directa con el broker.

Se aplicaron y comprobaron 13 índices de claves foráneas en Virginia (migración enterprise_foreign_key_indexes). No se cambió la autorización.

Los 169 deals que permanecen exclusivamente en Oregón pertenecen a una conexión revocada y eliminada por administración el 23 de diciembre; no restaurar automáticamente ni reactivar esa cuenta. Verificar la política de retención y reconciliar por vault/deal ID antes de cualquier importación.

Storage: Oregón contiene respaldos y medios de perfil; Virginia no tiene objetos. Copiar por API de Storage, no por INSERT en storage.objects. Verificar contenido, checksum y permisos, no solamente los nombres.
Las tablas de Challenge y perfiles multimedia existen en el esquema privado olfx_migration_stage. Esto no equivale a un módulo operativo en producción. Validar filas, dependencias, permisos y funciones antes de publicarlas.

## Gates obligatorios
1. Inventario y respaldo independiente: conteos y hashes, comprobación de restauración en entorno aislado.
2. Auth y seguridad: pruebas admin y estudiante, acceso denegado a terceros, PIN, OTP, recuperación, expiración y revocación. Evaluar protección de contraseñas filtradas sin bloquear usuarios existentes. No modificar RLS para acelerar consultas sin pruebas de equivalencia.
3. Almacenamiento y módulos: validar Challenge, IB/rebates, licencias, media, seguridad y correo; preservar estados de eliminación y no copiar secretos al repositorio.
4. Agente Windows: ejecutar preflight de capacidad y validar nueva versión firmada con una sola cuenta de prueba, usando el mecanismo documentado en olfx-connector/AUTO_UPDATE.md. Verificar lectura real de Axi, cola persistente, no duplicación, fallos y rollback. No cambiar credenciales ni claves del equipo.
5. Fence de escritura: detener escrituras de Oregón en forma controlada, reconciliar última diferencia, verificar ausencia de leases activos y configurar un único escritor. Solo entonces permitir cola nativa de Virginia.
6. Canary: una cuenta autorizada, verificar balance, equity, deals, frescura, timestamps y reintentos. Aumentar capacidad en pasos pequeños según RAM/CPU; nunca operar cuentas simultáneamente en un mismo terminal.
7. Producción: ejecutar CI, pruebas de navegador iOS/desktop y casos de error; configurar checks obligatorios antes de merge en GitHub. Validar que el despliegue no preceda a los checks.
8. Observación y retiro: comprobar durante un periodo de observación acordado que no existen llamadas/escrituras necesarias a Oregón; conservar respaldo y plan de rollback. No eliminar el proyecto hasta aprobación explícita y restauración probada.

## Criterios de rollback
Si falla auth, existen discrepancias de datos, se pierde historial, hay doble escritura o se degrada la cola, detener el incremento de tráfico y volver al último estado verificado. No activar los dos escritores simultáneamente. Mantener evidencia del incidente sin payloads privados.

## Métricas
Medir p50/p95/p99 de RTT HTTP, RPC y tiempo de servidor por separado; edad de última sincronización exitosa; trabajos pendientes y edad de cola; proporción de éxito; errores de navegador por ubicación segura; CPU/RAM y capacidad por terminal. Las metas de disponibilidad y latencia son objetivos de validación, no garantías.
