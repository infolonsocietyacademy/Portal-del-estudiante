# Correo OLFX Institutional · Resend + Supabase

## Estado y alcance

Integración aditiva del Portal del Trader real: `Portal-del-estudiante`, proyecto Supabase `xanhhfashgkyrvphprts`. El repositorio de vista previa 2.0 queda separado.

El despliegue inicial crea tablas privadas, RPC restringidos, cola, cron y funciones. `private.olfx_email_settings.enabled` y `pin_enabled` comienzan en `false`: no envía correos, no exige PIN y no procesa pagos históricos. No se migran ni modifican usuarios, contraseñas, códigos ni vencimientos existentes.

- PIN de solicitud: seis dígitos criptográficamente aleatorios; vence en 300 segundos. Reenvío mínimo 60 segundos, cinco intentos por código, cinco envíos por IP en 15 minutos. Se guarda HMAC del PIN, nunca el PIN. Verificación devuelve prueba aleatoria de un solo uso ligada al correo, válida 10 minutos. Cambiar el correo invalida la prueba en la interfaz; el servidor también comprueba la vinculación.
- Registro: conserva solicitud y aprobación administrativa. Verificar correo **no** concede membresía, no crea otro usuario y no equivale a autenticarse en Supabase. Las cuentas actuales ya confirmadas permanecen intactas. Administración puede seguir usando su flujo autenticado para añadir alumnos.
- Bienvenida: al habilitar una cuenta de estudiante, una vez por usuario. Sin contraseñas en los mensajes. La aprobación actual continúa mostrando las credenciales temporales al administrador.
- Pagos VIP: el origen de verdad actual es el RPC existente de revisión de comprobantes. Solo transición a `confirmed` encola pago + licencia. Subir un archivo o declarar un pago en el navegador no emite licencia. Se envían juntos en un correo para ahorrar cuota.
- Licencia: una por comprobante confirmado. Duración = próxima fecha de pago menos fecha de revisión en Puerto Rico, 1–365 días. Usa el formato, hash y AES-GCM del administrador de licencias actual. Se entrega disponible para canjear; no reemplaza ni extiende una licencia vigente. El alumno la activa cuando corresponde. Duraciones fuera de rango quedan pendientes de revisión. No crea facturas ni modifica registros contables.
- Vencimientos: 3 días antes, 1 día antes y el día del vencimiento; preferencia a `olon_license_terms`, con fecha heredada como respaldo. Si la fecha cambia, se omiten avisos obsoletos. No hay cobro ni renovación bancaria automática.
- Whop/Stripe: esta entrega **no instala un webhook de un proveedor externo**. Cuando se elija el proveedor, validar firma y evento de pago liquidado, deduplicar su identificador y conciliar producto/importe/usuario en servidor antes de confirmar un comprobante. Nunca usar el retorno del checkout como prueba de pago.

## Configuración pendiente antes de activar

### Verificación actual del dominio

Estado confirmado en Resend: `STATUS Verified`, `RESEND FORGE Ready`, DKIM y los dos CNAME `rsend`/`send` figuran `Verified`. El DNS público confirma los dos destinos `*.forge.rmta.net` y la clave DKIM nueva. No quedan cambios DNS pendientes para habilitar este dominio.

Pendiente: crear la clave restringida (`Sending access`, dominio `olonsocietyacademy.com`), guardarla en secretos privados, configurar SMTP y probar entrega. El formulario de creación quedó preparado, sin pulsar Add ni generar una clave. El panel web de Supabase sigue sin sesión; el cliente devolvió que no soporta autenticación segura y solicita actualizar la app de ChatGPT. No se han activado flags de envíos ni publicado el frontend de la PR.

El TXT de propiedad `resend-domain-verification=699a8914a7d6a9e9df1f83aca3785a78` ya se observa públicamente. Resend muestra “You've proven ownership of olonsocietyacademy.com”. Esto acredita propiedad, pero el flujo de transferencia y habilitación de envíos aún requiere los registros siguientes. El propietario autorizó la transferencia y revocación del equipo anterior; no volver a solicitar esa autorización.

La cuenta nueva solicita:

| Tipo | Nombre | Valor |
| --- | --- | --- |
| TXT | resend._domainkey | Clave pública DKIM que muestra el asistente actual de Resend; sustituir la anterior, no duplicar el selector. |
| CNAME | rsend | rsend.forge.rmta.net |
| CNAME | send | send.forge.rmta.net |

Comprobación anterior (resuelta): el selector DKIM contenía la clave anterior, `rsend` no existía y `send` contenía un TXT `v=spf1 include:amazonses.com ~all` y un MX `10 feedback-smtp.us-east-1.amazonses.com.`. Un CNAME no puede coexistir con esos registros en el mismo nombre. Antes de sustituir los registros del subdominio `send`, conservar sus valores para reversión y verificar que corresponden al emisor antiguo cuya transferencia se autorizó. No cambiar el SPF, MX, A ni CNAME del dominio raíz o de `www`.

GoDaddy rechazó el navegador remoto incluso tras enviar el formulario seguro: “Your browser is a bit unusual...”. El propietario puede efectuar los cambios desde su sesión normal; comprobar después DNS público y Resend. No insistir con métodos alternos para evadir el bloqueo. Los permisos y claves de Resend no se han creado; no hay correos enviados ni flags activados. La creación de clave restringida al dominio espera a que el dominio termine de verificarse.


Observado al iniciar sesión mediante GitHub con `infolonsocietyacademy@gmail.com`: Resend informa que `olonsocietyacademy.com` pertenece a otro equipo. El formulario ofrece reclamarlo con DNS y advierte que eso revocaría el acceso del equipo actual. **No se ha reclamado ni modificado el DNS.** Localizar primero la cuenta/equipo propietario y usar su configuración existente. No completar una transferencia como parte de esta instalación sin una decisión explícita del propietario.

1. Acceder a Resend y conservar el plan Free. Referencia: https://resend.com/pricing (3,000 correos/mes y 100/día; comprobar la cuota de la cuenta al activar). Sin compra ni actualización automática.
2. Añadir `olonsocietyacademy.com` en Resend. Copiar **los registros DNS que muestre esa cuenta**, incluidos DKIM y SPF/Return-Path; verificar el dominio. No sustituir los MX de correo entrante ni inventar un DKIM. Revisar el DMARC existente y mantener un único registro SPF por hostname.
3. Crear una clave Resend con permiso de envío restringido al dominio. Guardarla solamente en los secretos de Edge Functions como `RESEND_API_KEY`. Remitente: `OLON Society Academy <no-reply@olonsocietyacademy.com>`.
4. Generar dos secretos aleatorios independientes (mínimo 32 bytes) en un gestor seguro. Guardar `OLFX_EMAIL_PIN_SECRET` y `OLFX_EMAIL_WORKER_SECRET` como secretos de Edge Functions. No guardarlos en GitHub, código del navegador, archivos públicos o chat.
5. Guardar el mismo valor del worker en Supabase Vault con nombre `olfx_email_worker_secret`. `pg_cron` ejecuta una vez por minuto una función privada que lee Vault y llama al worker. Sin ese secreto o con el rollout apagado, no llama a la red. La clave Resend no se almacena en Vault ni se envía desde cron.
6. Conservar `OLON_LICENSE_ENCRYPTION_KEY` actual, si existe. El worker utiliza la misma derivación que `olon-license-manager`, incluido el respaldo actual a la service role. **No rotar esa clave como parte de esta instalación.**
7. Configurar SMTP de Supabase Auth usando Resend: host `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña = clave Resend; remitente anterior y nombre OLON Society Academy. Desactivar seguimiento de enlaces para autenticación. Referencia: https://resend.com/docs/send-with-supabase-smtp.
8. Aplicar `supabase/email-templates/recovery.html` en la plantilla Recovery de Supabase. Conserva `{{ .ConfirmationURL }}`; la recuperación sigue a cargo de Supabase Auth y la página `recuperar.html`. Verificar la URL de retorno ya usada por esa página, incluyéndola en la lista de redirecciones autorizadas; no cambiar el dominio del portal sin mover su hosting. El dominio solicitado es el remitente, no una migración de la web.
9. El PIN de solicitud es independiente del OTP nativo de Auth. Opcionalmente ajustar los códigos nativos de correo a 6 dígitos, 300 segundos y frecuencia 60 segundos si se habilitan otros flujos nativos. Estos parámetros no sustituyen el control del PIN implementado aquí.

## Prueba y activación gradual

Primero probar SMTP con una cuenta propia y la recuperación de contraseña sin cambiar su contraseña. Confirmar en Resend remitente, DKIM/SPF, entrega y cuota. No enviar mensajes de prueba a estudiantes ni generar comprobantes de pago ficticios en producción.

Con secretos y dominio comprobados, habilitar la cola:

```sql
update private.olfx_email_settings set enabled=true where singleton;
```

Después activar PIN y probar una solicitud propia: envío, reenvío antes/después de 60 s, código incorrecto, vencimiento a 5 min y consumo único. No aprobar ni asignar membresía solo por confirmar un correo.

```sql
update private.olfx_email_settings set pin_enabled=true where singleton;
```

La API y SMTP comparten el límite de Resend. La reserva local limita envíos de API a 100/día y 3,000/mes UTC; no incluye SMTP ni otros sistemas conectados a la cuenta. Resend aplica la cuota total. Dejar margen para recuperación. Los errores 429/5xx se reintentan; los rechazos permanentes requieren revisión. La cola procesa como máximo un mensaje por minuto. El PIN se envía directamente y no espera a la cola.

## Operación, fallos y reversión

```sql
select kind,status,count(*) from private.olfx_email_outbox group by kind,status;
select id,kind,status,attempts,last_error from private.olfx_email_outbox
where status='review' order by created_at;
select jobname,schedule,active from cron.job where jobname='olfx-transactional-email';
```

`sent` significa aceptado por Resend, no entrega confirmada. Esta versión no instala webhook de entregas/rebotes; revisar Resend para conocer la entrega. Los destinatarios deben seguir activos, coincidir con su correo actual confirmado en Auth y con el perfil. No se envían licencias revocadas. No se registran PIN, pruebas, códigos ni claves en logs.

La cola usa claves de idempotencia estables y lease de cinco minutos. Un reintento recupera la licencia creada, no genera otra. Después de 23 horas desde el primer intento pasa a revisión para evitar duplicar un correo fuera de la ventana de idempotencia del proveedor. Antes de reencolar manualmente, comprobar Resend. Una renovación también puede dejar obsoleto un recordatorio, que se retira a revisión sin enviarlo.

Apagar ambos flags es reversible; los usuarios y licencias permanecen. Puede terminar un envío que ya esté en curso. No borrar tablas ni rotar claves para apagar el servicio.

```sql
update private.olfx_email_settings set enabled=false,pin_enabled=false where singleton;
```

## Validación

Pruebas: `node --test tests/email-*.test.cjs`. Cubren HMAC/formato de PIN, expiración, reenvío, intentos, cuota, prueba ligada al correo, solicitud atómica, acceso restringido, bienvenida, confirmación de pago, emisión única, recordatorios y recuperación tras fallos. Suite completa: `npm test`. Comparar fallos preexistentes de indicadores/Macro Intelligence contra el commit base; no atribuirlos al correo.

La activación y las pruebas de entrega real requieren acceso autenticado a Resend y configuración SMTP/secretos en Supabase. Un despliegue con flags apagados no demuestra envío real.
