# OLFX Copy VPS — cuentas conectadas

Descomprime el ZIP completo y ejecuta **INSTALAR_VPS.cmd** en tu VPS, con el mismo usuario de Windows que tiene OLFX Connect configurado. Se necesita Python 3.12 de 64 bits y MT5 instalado, como en el conector existente.

El instalador reutiliza el emparejamiento y la clave local originales. No pide rutas ni tokens. Crea un entorno Python independiente y la tarea **OLFX Copy VPS**, que arranca al iniciar sesión, reintenta cada minuto si el proceso se detiene y no tiene límite de duración. El supervisor reconecta con el portal, mantiene un proceso independiente por grupo y recupera procesos que dejan de responder.

Puedes cerrar el navegador y desconectar Escritorio Remoto. **Conserva abierta la sesión de Windows**: desconectar RDP no es cerrar sesión. Después de reiniciar la VPS, inicia sesión para que MT5 pueda trabajar. El instalador no configura inicio automático de Windows ni guarda su contraseña. Si Windows, Internet o el bróker están caídos, no puede garantizar una conexión activa; el portal mostrará la falta de confirmación y el copiador detendrá sus envíos.

## Uso desde el portal

1. Conecta al menos dos cuentas MT5 mediante **OLFX Connect** en el Portal del Trader. Las cuentas de MetaApi y MT4 requieren su propia integración y no se convierten automáticamente.
2. En Copy Trade selecciona la maestra y las receptoras conectadas, configura el lotaje y guarda en **Simulación**.
3. La VPS prepara automáticamente un terminal MT5 por cuenta, separado del terminal de estadísticas. No reemplaza ni altera el lector de historial.
4. Espera la conexión y la pausa confirmadas antes de pulsar **Iniciar copia**. Puedes cerrar el portal después.

El servicio central solo atiende los grupos asignados a ese equipo y a miembros activos con Copy Trade habilitado por administración. El portal nunca recibe los accesos descifrados. Las claves de inversor se abren exclusivamente en la VPS con la clave privada que ya conserva OLFX Connect.

## Simulación y ejecución demo

La clave de inversor permite lectura y simulación; no autoriza órdenes. Para una receptora **DEMO**, pausa primero el grupo y ejecuta **AUTORIZAR_DEMO.cmd**. Selecciona la receptora e introduce allí su contraseña principal. La utilidad comprueba que la cuenta sea demo, hedging y tenga permiso algorítmico antes de guardar la autorización con DPAPI del usuario Windows. No envíes esa contraseña por mensajes. Nunca se habilitan cuentas receptoras reales con este paquete.

MT5 puede requerir que habilites el trading algorítmico y el acceso de la API Python en sus opciones. La utilidad mostrará que no se pudo autorizar si esos permisos faltan.

## Reconexiones y controles

- Se verifica autorización antes de cada envío: una pausa, una cuenta revocada, un acceso desactivado o un fallo del portal bloquean el envío siguiente. Una orden aceptada por el bróker puede finalizar antes de recibir la pausa.
- El estado de operaciones se conserva en `%LOCALAPPDATA%\OLFXCopy`. No lo borres: evita duplicar operaciones al reiniciar. Un resultado incierto queda bloqueado para revisión.
- Las posiciones abiertas conservan sus SL/TP en el bróker. Pausar o detener el servicio no cierra esas posiciones.
- El supervisor admite hasta 8 grupos simultáneos y 20 receptoras por grupo; el rendimiento depende de los recursos de la VPS. Los grupos que excedan la capacidad quedan esperando, sin falsa confirmación.
- Las rutas MT5 solo existen localmente. Cambiar la maestra o migrar configuraciones antiguas con operaciones abiertas requiere revisar el estado; el motor bloquea identidades incompatibles.
- Este instalador no actualiza automáticamente su código desde Internet mientras está operando. Para una nueva versión, pausa los grupos y vuelve a instalar el ZIP publicado por OLON.

**DIAGNOSTICO_VPS.cmd** comprueba el acceso local y al servidor sin mostrar tokens. Los registros rotan en `%LOCALAPPDATA%\OLFXCopy\logs`. **DETENER_VPS.cmd** detiene y desactiva únicamente la tarea del copiador, sin borrar cuentas, claves ni operaciones.

Validación de desarrollo: pruebas con intermediario simulado, controles de acceso, cifrado y paquetes. La conexión efectiva a tus terminales Windows debe confirmarse al ejecutar el instalador; este paquete no puede instalarse a distancia desde ChatGPT ni certificar disponibilidad ininterrumpida del bróker.

## Conexión en vivo
El portal muestra la latencia HTTPS de ida y vuelta medida por el servicio Windows hacia el servidor OLFX, incluyendo red y procesamiento del servidor. No es una medición de Mbps ni del tiempo de ejecución del bróker. Cada 5 segundos se toma una muestra; verde: menos de 100 ms, chinita: 100–250 ms, rojo: más de 250 ms. Una muestra con más de 15 segundos no muestra milisegundos. Un agente anterior muestra «Medición pendiente» hasta instalar esta actualización.

Pausa tus grupos, descomprime el paquete actualizado y ejecuta INSTALAR_VPS.cmd con el usuario habitual. Conserva emparejamiento, claves y estado de operaciones. El instalador comprueba la conexión antes de confirmar. Después vuelve a iniciar los grupos que quieras utilizar.

## Optimización de conexión
El motor reutiliza sesiones HTTPS independientes por hilo para el supervisor, la medición y los grupos. Mantiene los controles de autorización en cada solicitud y no reenvía automáticamente solicitudes con resultado incierto. El instalador compara la ruta automática con la región del servidor mediante tres muestras después del calentamiento. Solo elige la región del servidor si la mediana mejora más del 10% y al menos 10 ms; conserva la ruta automática cuando la diferencia es pequeña. La preferencia queda localmente sin claves. Un fallo de transporte o del servidor permite que el siguiente ciclo use la ruta automática; la solicitud fallida no se repite.

La mejora real depende de la ubicación y la red de la VPS y se confirma después de actualizarla. El indicador sigue midiendo solicitudes autenticadas reales con los mismos umbrales de colores.

## Rutas adaptativas y HTTP/2
Esta versión negocia HTTP/2 cuando está disponible y conserva HTTP/1.1 como alternativa. Compara las rutas automática, costa este (Virginia) y región del servidor (Oregón) con tres muestras autenticadas intercaladas después del calentamiento. Mantiene la ruta actual cuando la diferencia no supera 10 ms o el 10%. La comparación vuelve a ejecutarse por separado cada cinco minutos; no pausa los grupos ni sustituye las mediciones reales del indicador.

Un fallo de red bloquea esa solicitud; los siguientes ciclos pueden usar la ruta automática durante un minuto. No se repite ninguna solicitud con resultado incierto. Las mediciones de comparación tienen un presupuesto de tiempo y se cancelan al detener el supervisor. No se cambia la ubicación de la base de datos ni se compra infraestructura. La reducción real depende de la ruta y se confirma en la VPS después de instalar esta versión.

La selección también comprueba solicitudes autenticadas de control (consulta de grupos): una ruta que reduce solo el ping pero empeora el control no se elige por ese motivo. Las medianas de ambas clases de solicitudes quedan en el diagnóstico local.
