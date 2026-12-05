# OLFX Copy Engine V3 — ejecución local

Estado: implementación de simulación/demo. La ejecución en cuentas receptoras reales está bloqueada tanto en el backend como en el adaptador MT5. Una simulación automatizada no sustituye una prueba demo en XeroHost.

V3 utiliza la nueva función `olfx-copy-local-v3`. La función activa anterior `olfx-copy-control` se conserva sin reemplazar. Los controles actuales del portal siguen usando su API original; el monitor V3 consulta la nueva función en modo lectura. La instalación local cambia al endpoint V3 después de comprobar sus capacidades.

## Instalación en la VPS actual

1. Pausa los grupos desde el portal. Usa el mismo usuario Windows que ya tiene OLFX Connect, Python 3.12 de 64 bits y MT5. No vuelvas a emparejar ni borres cuentas.
2. Descarga y abre `OLFX_Copy_Engine_V3.py`. La ventana conserva los errores. El instalador no pide tokens ni rutas; usa el emparejamiento existente. Las dependencias fijadas son MetaTrader5 5.0.6231, cryptography 46.0.3 y httpx 0.28.1. SQLite viene con Python.
3. Se conserva la instalación anterior, se exporta su tarea de Windows y se copia el estado. Las bases SQLite se respaldan mediante la API de backup, incluidas sus páginas WAL. Si un copiador anterior sigue abierto, la instalación se detiene: ciérralo y repite. OLFX Connect sigue siendo el sincronizador de estadísticas.
4. V3 queda instalado **con pausa local persistente**, sin iniciar operaciones. Sus accesos están en `%LOCALAPPDATA%\OLFXCopyEngineV3`. Abre `INICIAR_V3.py`, guarda un grupo en modo Simulación en el portal y espera las conexiones preparadas. `REANUDAR_LOCAL_V3.py` retira solo la pausa local; pulsa Iniciar copia en el portal para obtener permiso.
5. La tarea `OLFX Copy VPS` arranca al iniciar sesión Windows, en segundo plano mediante `pythonw.exe`, sin consola permanente y sin límite de duración. `INICIAR_V3.py` controla la tarea y no abre otro motor en una ventana. La pausa local sobrevive a reinicios. Puedes desconectar RDP, pero MT5 requiere mantener la sesión Windows iniciada. No se cambia de VPS ni de plan de Supabase y no se usa MetaAPI.

Si ya tienes una versión anterior, extrae el ZIP completo y ejecuta `1_PREPARAR_V3.py`. Ese actualizador conserva respaldos y registros pendientes, reemplaza la tarea con consola por el arranque en segundo plano y deja pausa local activa. `VER_ESTADO_V3.py` muestra estado y errores guardados. Las herramientas abiertas manualmente conservan su ventana ante un error; el servicio automático guarda el error sin abrir ventanas. `DETENER_V3.py` detiene y desactiva la tarea; `INICIAR_V3.py` vuelve a habilitarla.

## Ejecución y límites

Un proceso mantiene la conexión de la Master y un proceso distinto mantiene cada receptora. No se usa el terminal del lector de estadísticas. Se conservan los terminales administrados y las autorizaciones demo DPAPI existentes. Los bloqueos exclusivos de Windows impiden compartir un terminal entre procesos o arrancar dos supervisores.

La Master consulta posiciones localmente con intervalo objetivo de 10 ms; el tiempo real depende de CPU, MT5 y Windows. Se distribuyen los cambios en orden, más una lectura de mantenimiento cada 250 ms. Una lectura fallida nunca significa que la Master cerró todas sus posiciones. Una cola saturada, una lectura de más de 500 ms, cambio de identidad o una orden incierta bloquean nuevos envíos. Un ciclo completo de apertura y cierre ocurrido entre dos lecturas de posiciones puede no detectarse; esta versión no promete reproducir operaciones más rápidas que su intervalo de observación.

La capacidad inicial está limitada a **8 terminales MT5 simultáneos en total**, contando las Master. Es un límite conservador del proceso, no una garantía de capacidad de la VPS. No elimina cuentas conectadas ni cambia los ajustes guardados. Un grupo que necesita más terminales queda en espera; debe reducir sus receptoras habilitadas o validarse capacidad antes de ampliar el límite en código. Los grupos activos tienen prioridad en el roster. Las conexiones permanecen abiertas durante la ejecución; una desconexión provoca preparación supervisada conservando el estado.

Los controles existentes de spread, riesgo, lotaje proporcional, límites diarios, FOK, hedging y SL obligatorio continúan vigentes. Se copian compras/ventas, cierres totales y parciales, TP y SL más protector, incluido Break Even cuando el precio/distancia del bróker lo permite. Se mantiene la regla previa que impide ampliar o quitar el SL. No se añaden posiciones antiguas al arrancar, reactivar una pausa o recuperar autorización; sí se conservan las correspondencias de copias existentes. No se permite cambiar dirección o ampliar una posición Master en el mismo identificador; queda bloqueado como en el motor anterior.

## Autorización y pausa

Supabase verifica asignación, estado del agente, membresía vigente, cuentas y revisión **al renovar el permiso**. No existe consulta de red obligatoria antes de una orden. El permiso permanece solo en memoria y caduca como máximo a los 15 s contados desde el inicio de la solicitud, incluyendo su tiempo de red. El supervisor intenta renovarlo cada 3 s; no existe prórroga sin conexión. Los procesos verifican permiso, identidad y pausa local inmediatamente antes de `order_send`.

- `PAUSAR_V3.py` crea `%LOCALAPPDATA%\OLFXCopy\v3\PAUSA_TOTAL.txt`: impide nuevos envíos localmente. Un envío ya iniciado puede terminar.
- La pausa/revocación remota se aplica cuando se recibe el siguiente control; durante una desconexión completa puede tardar hasta el vencimiento del permiso, máximo 15 s. Nunca se presenta como instantánea.
- La pausa detiene aperturas y envíos de seguimiento, incluidos cierres y cambios SL/TP. La observación local de cierres para el historial continúa en modo lectura. Las posiciones conservan su SL/TP del bróker.
- Retirar la pausa local no concede permisos, no altera membresías y no habilita ejecución real.

## SQLite, duplicados y recuperación

Cada receptora conserva SQLite bajo `%LOCALAPPDATA%\OLFXCopy\v3\<grupo>.<modo>\<cuenta>.sqlite`, en WAL y `synchronous=FULL`. Se registra la intención durable antes de enviar; una huella única y el estado persistido impiden repetir un mismo evento. El identificador estable de la Master y su magic vinculan la copia con la posición del bróker. Los volúmenes parciales se comprueban contra la posición actual antes de cerrar.

Se importa el estado JSON previo solo al crear cada base. No se borra ni se reinicia por cambiar límites o etiquetas. Cambios de identidad bloquean el historial. Un resultado incierto queda **pending** y no vuelve a enviarse, incluso al reiniciar. `MONITOR_V3.py` muestra los conteos y las mediciones. La recuperación automática de una orden incierta se limita a detener esa cuenta; para resolverla se debe comparar posición e historial en MT5 con el journal, corregir la causa y revisar el estado con soporte. No borres SQLite ni los archivos de estado para intentar desbloquearla.

El historial de aperturas, parciales y ajustes se libera para sincronización solo cuando se confirma el cierre de esa copia. El hilo de sincronización envía lotes en segundo plano. Una caída de Supabase conserva todos los pendientes. Si se pierde la respuesta después de guardar, la repetición usa la misma clave `(group_id, account_id, event_id)` y Supabase la ignora; no ejecuta otra orden. Los spools de modos/receptoras retirados también se siguen intentando sincronizar, conservando la pertenencia original. No se envían contraseñas ni tokens en el historial o las métricas.

## Mediciones sin alterar

| Medición | Definición |
| --- | --- |
| Master Detection | Estimación entre el timestamp de apertura/cambio del bróker y lectura en la VPS. Depende de sincronización de relojes. Sin timestamp de cierre o con diferencia negativa: sin dato. |
| Ventana de detección | Intervalo monotónico entre lecturas sucesivas; orienta sobre cuánto puede tardar la detección local, sin atribuir un instante exacto al cierre. |
| Engine Latency | Detección del evento hasta comenzar `order_send`; incluye IPC, cola, validaciones, `order_check` y persistencia previa. |
| Broker Execution | Solo duración bloqueante de `order_send`, incluida la comunicación MT5/bróker. No se afirma que mida exclusivamente el servidor del bróker. |
| Copy Execution | Detección local hasta devolver el resultado del envío. |
| Supabase Latency | RTT de la solicitud de telemetría asíncrona. Se informa por separado del motor. |

Se presentan última, promedio, máximo, jitter y conteo de las últimas 256 muestras de cada medición/receptora. Jitter es la media de diferencias absolutas entre valores consecutivos. Se incluyen los `order_send` fallidos o inciertos; las validaciones que bloquean antes del envío no generan una ejecución de bróker. No se quitan outliers, no se pone un techo al número ni se sustituye una ausencia por 0. Un informe viejo aparece marcado como histórico. En simulación, Broker Execution permanece sin dato y la ejecución simulada tiene su propia fila.

El objetivo local de menos de 100 ms es un objetivo a comprobar, no una garantía. Los benchmarks de Linux o del bróker simulado no describen la latencia de XeroHost. No hay mediciones demo reales hasta ejecutar los pasos siguientes.

## Pruebas en XeroHost antes de cualquier evaluación de ejecución real

1. Simulación: una Master y una receptora habilitada. Verifica BUY/SELL, SL/TP, parcial y cierre; repetir la misma lectura no añade copias. Reinicia V3 y comprueba que las posiciones previas no se abren otra vez.
2. Pausa local/remota y membresía revocada: comprueba el bloqueo y el vencimiento de 15 s. Durante las pruebas no cambies membresías existentes sin autorización del propietario; usa una identidad de prueba.
3. Red de Supabase caída manteniendo red al bróker: comprueba que el permiso caduca y el historial queda pendiente; al regresar, verifica una sola fila por evento. No desconectes el bróker con una orden activa para crear artificialmente una latencia favorable.
4. Demo: pausa el grupo, autoriza la contraseña principal de la **receptora demo** con `AUTORIZAR_DEMO_V3.py`, elige Demo en el portal y guarda. El adaptador comprueba demo/hedging y permisos algorítmicos. Usa operaciones pequeñas nuevas con SL válido. Prueba BUY, SELL, SL/TP, Break Even, parcial y cierre total.
5. En el directorio de la aplicación ejecuta su Python con `validate_local_v3.py --demo-verify --output demo-validation.json`. Además, compara manualmente las operaciones con el historial del bróker: una confirmación del journal no reemplaza esa comparación. La herramienta falla si faltan casos o hay solicitudes pendientes. **Esta verificación no habilita cuentas reales.**
6. Comprueba la carga CPU/RAM y todas las filas de latencia con 2 receptoras, incluyendo una lenta. Conserva el reporte completo de la ventana. No habilites real como parte de esta instalación.

## Reversión

Pausa y detén V3; confirma que no quedan procesos del copiador. Conserva todas las bases V3 y su backup. Restaura el XML de la tarea anterior desde `%LOCALAPPDATA%\OLFXCopy\backups` solo si no hubo ejecución V3 posterior. Si hubo operaciones demo, NO arranques el motor anterior con un JSON viejo: primero reconcilia todas las posiciones y journals, pues ese JSON no contiene las órdenes nuevas. La reversión no necesita borrar cuentas, emparejamientos, membresías ni la columna/tabla aditiva de Supabase.


## Forex y CFDs: separación de servicios

El motor trabaja en la VPS con un proceso y una conexión MT5 persistente por cuenta. La detección y las colas entre maestra y receptoras son locales. SQLite conserva el diario; el historial cerrado sale en segundo plano. El aviso de presencia se envía en un hilo independiente, para que una respuesta lenta de ese aviso no se coloque delante de las renovaciones de permiso.

El ping VPS–portal es una medición de control. Engine, Broker Execution y Copy Execution son mediciones diferentes; la simulación no produce una ejecución de bróker. No se añade integración de futuros ni se habilita ejecución real. MT4 requiere un adaptador adicional, no incluido en este instalador.

Se conserva el permiso temporal máximo de 15 segundos, la revocación y los límites de riesgo. Este cambio no hace al motor independiente de la autorización remota y no incorpora Kubernetes ni replica el backend privado de Traders Connect.

Instala únicamente con los grupos pausados. El instalador conserva la vinculación de OLFX Connect, crea una copia de seguridad y permanece pausado. Una publicación del portal no actualiza por sí sola el programa de Windows. Verifica en la VPS las pruebas de simulación y demo antes de habilitar cualquier grupo; no se promete una latencia inferior a 100 ms.

## Conexión y latencia de copia

V3 compara en un hilo independiente la ruta automática y us-west-2 al iniciar y cada seis horas. Usa ocho sondas autenticadas sin enviar órdenes: una de calentamiento y tres muestras por ruta. Conserva la mediana y solo fuerza Oregón si la mejora supera 10 ms o el 10 %. Las conexiones HTTPS son persistentes. Una falla de red no reenvía una petición incierta ni cambia los permisos de hasta 15 segundos.

El portal muestra última latencia de copia, promedio y máximo por receptora. Simulación local y MT5 demo están identificados por separado. Las medidas corresponden a intentos de envío (también fallidos), desde detección local hasta resultado; no incluyen todo el tiempo desde que se abrió la orden en el servidor maestro. Las muestras se conservan con fecha y no representan un ping continuo. Sin muestras se muestra —. No se promete una reducción hasta medir en la VPS.
