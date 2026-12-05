# Portal del Trader — revisión del 5 de diciembre de 2026

## Correcciones y optimizaciones

- Market Data conserva su permiso y su iframe cuando se abre o cierra el menú. El observador diferencia cambios de visibilidad de cambios de presentación.
- Las comprobaciones simultáneas de permiso comparten una solicitud; las renovaciones del token de la misma cuenta conservan la vista durante la verificación. La suspensión, denegación, error de base de datos, cambio de usuario y cierre de sesión siguen revocando el acceso.
- Macro Intelligence pausa sus consultas y contadores cuando la pestaña está oculta y cancela las solicitudes al salir de la sección. Una respuesta tardía de autenticación no inicia otra consulta después de navegar.
- OLFX Charts aplica el tema una sola vez por cambio real, evitando redibujos por otras clases del portal.
- El diseño adaptable evita retirar y reinsertar el formulario y las acciones cuando su distribución ya es correcta.
- El conector de TradingView acepta versiones mayores compatibles para indicadores adicionales y usa una sola comprobación de versión al retirar accesos. Se conserva la verificación externa antes de confirmar una activación o retirada.

## Pruebas

- JavaScript: 314 aprobadas; cero fallos.
- Backend, historial del conector, Charts Gateway e Institutional Flow: 37 aprobadas.
- Copy Trade: 92 aprobadas; 6 omitidas por requisitos del entorno.
- Total: 443 aprobadas y 6 omitidas.
- 113 archivos JavaScript comprobados sin errores de sintaxis.
- Sin referencias locales rotas ni IDs estáticos duplicados en las páginas HTML. Las variables de la plantilla de correo son referencias dinámicas esperadas.
- Auditoría npm de dependencias de producción: cero hallazgos. Esto no audita bibliotecas de CDN, proveedores externos ni configuración del servidor.
- Prueba visual local a 390 px y 800 px: abrir y cerrar el menú dos veces conserva una sola carga de Charts.

Los 13 fallos anteriores de JavaScript se debían a fixtures desactualizados: la antigua página de indicadores, catálogo sin representar, solicitudes sin script_id, una expectativa de texto anterior de Macro y la suposición de que la página Market Data no contenía el iframe interno de OLFX Charts. Se actualizaron las fixtures y las aserciones al contrato actual, conservando las verificaciones de permisos y contenido externo.

## Límites de la revisión

Las pruebas usan cuentas y respuestas sintéticas locales. No se ejecutaron operaciones reales, cambios en cuentas de trading, cobros ni altas/bajas reales en TradingView. Las seis pruebas omitidas y los servicios externos requieren validación en su entorno correspondiente. Los resultados no constituyen una garantía de ausencia total de errores ni un porcentaje de mejora de latencia medido en la VPS.
