# OLFX Rebates Bridge V4

Ejecuta en la VPS Windows:

```powershell
py .\OLFX_Rebates_Bridge_V4.py
```

Windows solicitará elevar el instalador. Se reutiliza la sesión cifrada existente de OLFX Rebates Connect: no se solicita otra contraseña del Portal del Trader. En Edge entra a Axi si hace falta; puedes consultar Settled Rebates manualmente. Al cerrar esa ventana arranca el navegador en segundo plano.

El instalador desactiva las tareas antiguas de **rebates**, actualiza únicamente Rebates Connect e instala un único navegador V4 supervisado por el Programador de tareas. Conserva el perfil Edge y la cola SQLite. No detiene ni modifica Connect de cuentas de estudiantes, Copy Engine o Charts. Guarda las tareas y archivos anteriores para recuperación si la actualización falla. Usa un entorno Python independiente con Playwright 1.56.0 y el Edge ya instalado.

El servicio arranca con Windows. El navegador V4 arranca al iniciar la sesión del usuario Windows que instaló V4; requiere esa sesión iniciada para reutilizar sus cookies protegidas de Edge. El Programador reinicia ambos procesos tras fallos. No es posible prometer sesiones permanentes: si Axi revoca su sesión, vuelve a entrar.

Para volver a abrir Axi, sin F12 ni extensiones:

```powershell
py "C:\ProgramData\OLFXRebatesConnect\OLFX_Rebates_Bridge_V4.py" --login
```

Para ver los estados y conteos reales en PowerShell:

```powershell
py "C:\ProgramData\OLFXRebatesConnect\OLFX_Rebates_Bridge_V4.py" --monitor
```

En Portal Admin → OLFX Challenge configura fechas, frecuencia (mínimo 5 minutos), lectura automática con tu sesión y zona de Closed Time con evidencia. El modo automático consulta con tu sesión de Axi. Si la zona horaria aún no está confirmada, recibe las filas con su hora original y conserva el cálculo del Challenge pendiente. El botón Sincronizar ahora solicita una consulta remota en modo automático. Desactivar automático conserva las solicitudes manuales en curso y cancela las automáticas.

Las cuentas se detectan por su identidad completa, comparada con la huella HMAC del servidor y el historial sincronizado de OLFX Connect. No se usa el número enmascarado ni se descifran credenciales. La detección vincula las cuentas de estudiantes registrados en el portal: no se exige una marca de verificación adicional para aceptar sus rebates. Cuentas externas no se importan al Challenge. Las capturas pendientes se conservan hasta confirmar su zona horaria. $1 de rebates Paid USD = 1%.

Conteos de Admin: último lote de hasta 5,000 filas; recibidas, aceptadas, excluidas, duplicadas y filas pendientes de zona horaria. La ausencia de un contacto reciente se muestra como desconocida o desconectada; no se simula un estado verde.

Con el modo automático seleccionado, al iniciar V4 abre el enlace real de Settled Rebate Report del menú, solicita una sincronización y recorre todas las páginas del rango configurado en Admin. La solicitud inicial funciona aunque el interruptor periódico esté apagado; ese interruptor controla las repeticiones posteriores. Si falta la zona confirmada se conserva Closed Time sin convertirlo a UTC, se reciben las filas y el cálculo por fechas sigue pendiente. No se requiere una carta de autorización de Axi para activar este modo.
