# OLFX TradingView Connect 1.2

Esta extensión conecta la aprobación del Portal del Trader con la pantalla real Manage access de TradingView. Necesitas Chrome o Edge en una computadora y mantener la sesión de la cuenta autora en TradingView.

1. Descarga y descomprime OLFX_TradingView_Connect.zip.
2. Abre chrome://extensions (Chrome) o edge://extensions (Edge).
3. Activa Modo de desarrollador, pulsa Cargar descomprimida y elige la carpeta que contiene manifest.json.
4. Inicia sesión en TradingView con la cuenta OlonFX, completa su verificación y cierra los anuncios que cubran la página.
5. Recarga el Portal del Trader. En Admin → Accesos TradingView pulsa Comprobar conexión.
6. Elige una fecha y pulsa Guardar y sincronizar con TradingView. Para retirar un permiso, pulsa Eliminar acceso y confirma el usuario.

Se abre una pestaña de TradingView, se busca el usuario exacto, se configura el vencimiento y se vuelve a consultar el permiso guardado. El portal solo lo marca activo después de esa verificación. Si hay un error, queda aprobado y pendiente de activación; puedes reintentar sin crear otra solicitud. La aprobación manual sigue disponible.

La extensión valida tu sesión de administrador y la solicitud aprobada contra el Supabase del portal. El token se utiliza para esa validación, no se guarda. No lee ni exporta contraseñas o cookies de TradingView. Solo puede ejecutar este flujo para el indicador eREVvTkW y este portal. Los comandos se conservan temporalmente en la sesión local de la extensión.

Es una automatización de la interfaz del navegador, no la API oficial de TradingView. Necesita el navegador abierto y puede detenerse si TradingView cambia su interfaz, solicita iniciar sesión o muestra un aviso. No desactives tu verificación de dos factores. Configura la misma fecha mostrada en el portal y comprueba el vencimiento en Manage access.

## Actualizar desde 1.0 o 1.1

Reemplaza los archivos de la carpeta ya instalada con los de este ZIP. En edge://extensions o chrome://extensions pulsa Reload/Recargar en OLFX TradingView Connect y luego recarga el portal. La versión 1.2 añade la eliminación verificada de accesos, corrige la comprobación del calendario en accesos existentes, admite editar sus fechas y permite recuperar una confirmación guardada si se recarga el portal.

## Eliminar acceso

En Admin → Accesos TradingView, busca al usuario y pulsa Eliminar acceso → Sí, eliminar acceso. El conector busca el usuario exacto en Access granted, pulsa Remove access y vuelve a abrir Manage access para comprobar que ya no aparece. Solo entonces se revoca su acceso en el portal. Se conserva el historial y la cuenta del estudiante. Si ya no tiene permiso en TradingView, se comprueba su ausencia y se concilia el portal.

Si TradingView bloquea el cambio o modifica su interfaz, el portal muestra el error sin afirmar que se eliminó. Revisa la pestaña abierta y reintenta. Si se recargó el portal después de una eliminación verificada, Comprobar conexión recupera su confirmación mientras la sesión de la extensión siga abierta.
