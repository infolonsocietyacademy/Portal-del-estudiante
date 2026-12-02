# OLFX TradingView Connect 1.1

Esta extensión conecta la aprobación del Portal del Trader con la pantalla real Manage access de TradingView. Necesitas Chrome o Edge en una computadora y mantener la sesión de la cuenta autora en TradingView.

1. Descarga y descomprime OLFX_TradingView_Connect.zip.
2. Abre chrome://extensions (Chrome) o edge://extensions (Edge).
3. Activa Modo de desarrollador, pulsa Cargar descomprimida y elige la carpeta que contiene manifest.json.
4. Inicia sesión en TradingView con la cuenta OlonFX, completa su verificación y cierra los anuncios que cubran la página.
5. Recarga el Portal del Trader. En Admin → Accesos TradingView pulsa Comprobar conexión.
6. Elige una fecha y pulsa Aceptar y activar en TradingView. Para una solicitud ya aprobada, pulsa Activar en TradingView.

Se abre una pestaña de TradingView, se busca el usuario exacto, se configura el vencimiento y se vuelve a consultar el permiso guardado. El portal solo lo marca activo después de esa verificación. Si hay un error, queda aprobado y pendiente de activación; puedes reintentar sin crear otra solicitud. La aprobación manual sigue disponible.

La extensión valida tu sesión de administrador y la solicitud aprobada contra el Supabase del portal. El token se utiliza para esa validación, no se guarda. No lee ni exporta contraseñas o cookies de TradingView. Solo puede ejecutar este flujo para el indicador eREVvTkW y este portal. Los comandos se conservan temporalmente en la sesión local de la extensión.

Es una automatización de la interfaz del navegador, no la API oficial de TradingView. Necesita el navegador abierto y puede detenerse si TradingView cambia su interfaz, solicita iniciar sesión o muestra un aviso. No desactives tu verificación de dos factores. Configura la misma fecha mostrada en el portal y comprueba el vencimiento en Manage access.

## Actualizar desde 1.0

Reemplaza los archivos de la carpeta ya instalada con los de este ZIP. En edge://extensions o chrome://extensions pulsa Reload/Recargar en OLFX TradingView Connect y luego recarga el portal. La versión 1.1 corrige la comprobación del calendario en accesos existentes, admite editar sus fechas y permite recuperar una confirmación guardada si se recarga el portal.
