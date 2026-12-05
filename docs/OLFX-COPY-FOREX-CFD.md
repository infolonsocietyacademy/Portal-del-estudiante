# OLFX Copy — Forex y CFDs (MT5)

## Entrega

Motor Windows existente con un proceso MT5 persistente por cuenta y colas locales entre maestra y receptoras. No se incorpora integración de futuros ni se afirma equivalencia con el motor privado de Traders Connect. El adaptador MT4 no forma parte de este paquete.

La publicación web separa explícitamente la conexión VPS–portal de la ejecución de copia. El monitor mantiene medidas independientes de detección, motor, ejecución del bróker e informes remotos; los picos se conservan y las métricas sin muestras no se inventan.

El resumen de copia muestra último intento, promedio y máximo por receptora, con modo simulación/demo y fecha de muestra. Un informe histórico no se convierte en reciente por un refresco del servicio anterior. Si cambia la revisión del grupo, se esperan mediciones de esa configuración.

La selección de ruta compara el endpoint V3 real mediante sondas autenticadas al iniciar y cada seis horas, en un hilo independiente. Compara encaminamiento automático con us-west-2, conserva conexiones HTTPS y no reenvía solicitudes inciertas. La comparación no envía órdenes, no acorta los permisos ni habilita ejecución real. Requiere actualizar el instalador en la VPS; la actualización web por sí sola no modifica el agente instalado.

El aviso de presencia se separó del hilo de autorización: una respuesta lenta de presencia no bloquea el siguiente trabajo de control. Los procesos MT5 tampoco esperan a ese hilo para enviar cada orden. El permiso remoto de hasta 15 segundos sigue siendo obligatorio y no se prolonga sin autorización. La copia se pausa cuando el permiso caduca o se revoca, y se mantienen límites de riesgo y diario local de operaciones.

## Validación

- 315 pruebas JavaScript aprobadas.
- 96 pruebas Python aprobadas en Linux; 6 específicas de Windows omitidas localmente.
- Prueba nueva con hilos reales y servidor sintético: presencia bloqueada no bloquea la consulta de control.
- El instalador público se reconstruyó desde fuentes revisadas y contiene comprobaciones de integridad.

## Instalación pendiente en la VPS

1. Pausar los grupos desde el portal antes de instalar.
2. Ejecutar downloads/OLFX_Copy_Engine_V3.py con Python 3.12 de 64 bits, con el mismo usuario de OLFX Connect.
3. Conservar la copia de seguridad creada por el instalador. El paquete no borra la vinculación de OLFX Connect y queda pausado.
4. Verificar simulación y demo según README_LOCAL_V3.md antes de reanudar cualquier grupo.

No se instaló ni ejecutó este paquete en la VPS del usuario durante esta entrega. No se habilitan cuentas reales. No se puede atribuir una mejora en milisegundos hasta medir en esa VPS. La versión no incorpora Kubernetes, Go ni servicios de Traders Connect: comparte el principio de aislar ejecución, control y reportes.
