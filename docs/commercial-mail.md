# Correo institucional — borradores y agente de envío

Acceso: Gestión comercial → Correo comercial · Borradores y seguimiento.

## Acceso desde teléfono — implementación preparada el 13 de octubre de 2026

El panel de campañas usa las mismas rutas autenticadas desde computadora y teléfono. La restricción a loopback tiene ahora un modo de producción explícito; publicar los archivos por sí solo **no activa la conexión**. Sin configuración privada o sin la migración, la pantalla indica «pendiente de configurar» y deshabilita la conexión; no muestra una conexión inventada.

En producción, estados OAuth, tokens cifrados, revisiones y el registro de intentos se guardan en Supabase y sobreviven a reinicios y a servidores concurrentes. La migración **0028_mail_agent_runtime.sql está pendiente de aplicar**. Sus tablas y RPC solo admiten service_role: anon y authenticated no tienen acceso, aunque conozcan sus nombres. La clave service role y la de cifrado permanecen exclusivamente en el servidor. El propietario de cada operación procede de la sesión Supabase verificada; nunca se toma del cuerpo de la solicitud.

La cookie HttpOnly y el estado OAuth se consumen una sola vez y caducan a los diez minutos. Cada revisión autoriza un solo intento por diez minutos. Antes de enviar se vuelve a consultar el contenido revisado; la campaña se reclama atómicamente por región y clave antes de llamar a Zoho. Incluso un timeout o una pérdida de respuesta conservan el bloqueo y **no provocan reintentos automáticos**. Desconectar no borra los intentos previos. No existe un proceso autónomo programado: se envía únicamente la campaña que el usuario revisa y autoriza.

Las conexiones de producción se conservan cifradas hasta 90 días, desconexión o revocación del proveedor; el modo local mantiene su caducidad de una hora y su registro de archivos anterior. Un cambio de región no reutiliza conexiones de otra región. Las respuestas individuales se siguen leyendo en Zoho Mail; su importación y la sincronización de fichas/borradores entre dispositivos siguen pendientes. Esta actualización habilita el agente de Campaigns, sin reconstruir el editor, las plantillas ni las listas del proveedor.

### Configuración de publicación

Valores no secretos del servidor:

- `ZOHO_RUNTIME_MODE=production`.
- `ZOHO_PUBLIC_ORIGIN`: un único origen HTTPS exacto de la aplicación publicada, sin barra final, rutas, comodines ni subdominios alternativos.
- `ZOHO_REDIRECT_URI`: ese mismo origen seguido de `/api/commercial-mail/zoho/callback`, registrado exactamente en la aplicación Server-based de Zoho API Console.
- `ZOHO_REGION`: región real de la cuenta (`us`, `eu`, `in`, `au`, `jp` o `ca`).
- `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` (la última puede reutilizar `VITE_SUPABASE_PUBLISHABLE_KEY`).

Secretos privados exclusivamente del servidor, nunca `VITE_*`, Git ni navegador:

- `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET` de la aplicación registrada.
- `ZOHO_TOKEN_ENCRYPTION_KEY`: 32 bytes en hexadecimal; conservar respaldo privado para descifrar conexiones existentes. No reemplazarla durante una publicación normal.
- `SUPABASE_SERVICE_ROLE_KEY`: permite al servidor usar las tablas privadas y la RPC; no se transmite al navegador.

Aplicar la migración 0028 y configurar estos valores antes de realizar una nueva autorización OAuth desde el panel publicado. Antes de habilitar envíos remotos, conservar en `commercial_campaign_attempts` los intentos previos del registro `.commercial-campaigns.local/`, en especial los resultados `sending` o `unknown`: publicar código no transfiere ese registro. No borrar ni volver a lanzar la campaña anterior para probar la conexión. La sesión OAuth local anterior no se transfiere automáticamente. El despliegue Cloudflare debe exponer sus bindings privados a `process.env` mediante `nodejs_compat` y `nodejs_compat_populate_process_env` (este último predeterminado desde la fecha de compatibilidad 2025-04-01). No basta con configurar variables durante el build: deben existir en el runtime del worker. [Documentación oficial de Cloudflare](https://developers.cloudflare.com/workers/configuration/environment-variables/).

Verificación de implementación: **28 pruebas focalizadas aprobadas**, con proveedor simulado y PostgreSQL local (PGlite). Comprueban aislamiento y permisos, origen y callback exactos, consumo único, concurrencia, persistencia, bloqueo de resultados ambiguos y conservación del registro local anterior. No ejecutan envíos reales ni activan migraciones o secretos de producción. El estado de publicación y la prueba real desde teléfono deben verificarse por separado después de configurar el servidor.

Las secciones siguientes conservan el historial de la fase local y sus comprobaciones; las referencias a memoria/loopback corresponden a ese modo, no al modo de producción explícito.

## Disponible

- Fichas de correo enlazadas a clientes o iglesias existentes, sin duplicar el directorio.
- Se recuperó en la copia local la actualización de correos publicada desde Lovable: lectura del campo `commercial_places.email`, visualización debajo del nombre, edición y búsqueda. El directorio incluye los mismos 92 correos publicados y 71 pendientes entre 163 parroquias; no se volvió a importar ni escribir en la base de datos. La columna ya existe en la base conectada.
- Elegir una parroquia rellena el correo del borrador o abre su ficha existente. Al cambiar de destinatario no se trasladan consentimiento, respuestas ni conversación del anterior; se conservan las bajas y se impiden fichas duplicadas para un correo compartido.
- Diócesis, dirección institucional, consentimiento con fuente/fecha, baja, estado del correo y fecha de seguimiento.
- Separación de fichas individuales y campañas; un correo tiene una única ficha para conservar su baja global.
- Presentación y seguimiento mediante plantillas con servicios introducidos por el usuario. No hay llamadas a modelos ni consumo de créditos IA.
- Respuestas registradas manualmente y función preparada para coincidencia por remitente y conversación exactos. Las coincidencias ambiguas no se vinculan.
- Persistencia de prueba en localStorage por usuario. No se escribe en Supabase, no hay sincronización entre equipos, ni se actualizan automáticamente el historial o las etapas del cliente. No introducir datos sensibles en un navegador compartido; el almacenamiento local no es una barrera de acceso entre usuarios del mismo equipo.
- Los borradores individuales y el adaptador Zoho Mail siguen sin enviar. El agente independiente de Zoho Campaigns dispone de envío con autorización explícita por campaña.

## Agente de envío de campañas (12 de octubre de 2026)

Acceso: Gestión comercial → Correo comercial → Agente de envío · Zoho Campaigns.

El agente consulta las campañas existentes, muestra remitente, asunto, listas y cantidad de destinatarios, y solicita el envío de una campaña después de revisar sus datos y pulsar el botón de envío en el Manager. El proveedor decide si admite el lanzamiento o exige revisión previa. Reutiliza el mensaje y la lista ya preparados en Campaigns; no vuelve a importar contactos ni duplica sus bajas o su editor. No utiliza un modelo de IA para ejecutar envíos. Es una ejecución local por autorización, sin procesos programados ni seguimiento autónomo continuo.

La conexión requiere OAuth separado de la lectura del buzón. Reutiliza las credenciales privadas y la dirección de retorno registradas; añade `ZohoCampaigns.campaign.READ` y `ZohoCampaigns.campaign.UPDATE`, junto con `ZohoMail.accounts.READ` para comprobar la cuenta institucional. La pantalla de Zoho describe UPDATE como edición de campañas; ese es el permiso requerido por su API `sendcampaign`. No se solicitan borrado ni escritura de contactos. Las conexiones de Mail y Campaigns permanecen separadas y los tokens no salen del servidor. En esta fase ambas son efímeras: una hora o hasta reiniciar el proceso.

Las rutas POST `/api/commercial-mail/zoho/campaigns/start`, `/status`, `/list`, `/prepare`, `/send` y `/disconnect` requieren la misma sesión y origen comprobados en el flujo existente. Cada revisión autoriza un único intento y caduca en diez minutos. Se vuelve a consultar la campaña antes de enviar; cambios en los datos revisados la invalidan. El agente admite solicitudes para `Draft` y `Reviewed`, con remitente y respuesta institucionales, listas asignadas y entre 1 y 2000 destinatarios. No modifica el estado en Zoho ni omite sus controles. Incluye la fecha de modificación de contenido en la huella de revisión para invalidar autorizaciones cuando cambia la campaña. Zoho sigue siendo responsable de validar el contenido, los cambios posteriores a su revisión, las bajas, las cuotas y la entrega. La API de esta fase no importa el cuerpo ni el historial de destinatarios al Manager.

Un registro local duradero en `.commercial-campaigns.local/` (excluido de Git; directorio 0700, archivos 0600) reclama la campaña antes de enviarla. Evita un segundo intento incluso con solicitudes concurrentes o reinicios. Un timeout queda como resultado sin confirmar y nunca provoca reintento automático. No borrar este registro para reintentar: comprobar primero la campaña en Zoho. Este almacenamiento corresponde a un solo equipo y no constituye una cola distribuida de producción.

Estado real: presentación y lista de 90 direcciones únicas preparadas en Zoho Campaigns; usuario confirmó permiso para esa presentación. SPF y DKIM verificados por Zoho. DMARC publicado como `v=DMARC1; p=none`, pendiente de que el panel de Zoho actualice su comprobación. El consentimiento OAuth del agente está concedido. La API rechazó el lanzamiento con 6611 (revisión pendiente); ese intento está registrado como rejected. A continuación, por la autorización expresa del usuario para esta presentación, se completó «Revisión y lanzamiento → Enviar ahora → Send» en la interfaz oficial de Zoho Campaigns. La campaña quedó «Bajo revisión» con 90 contactos aptos y 0 excluidos. Zoho indica que la enviará al completar su revisión favorable. No se confirma todavía entrega a destinatarios; no volver a lanzarla.

Verificación: 24 pruebas locales con proveedor simulado aprobadas, TypeScript sin errores y panel visible en la aplicación. Incluyen aislamiento por usuario, origen, caducidad, cambios después de revisar, doble clic, bloqueo duradero entre procesos y resultados ambiguos. No se enviaron correos de prueba. No se aplicaron migraciones ni se desplegó código.

Fuentes oficiales:

- [Permisos OAuth de Campaigns](https://www.zoho.com/campaigns/help/developers/access-token.html)
- [API de envío](https://www.zoho.com/campaigns/help/developers/send-campaign.html)
- [Detalles de campaña](https://www.zoho.com/campaigns/help/developers/campaign-details.html)
- [Estados y revisión del proveedor](https://www.zoho.com/campaigns/help/developers/schedule-campaign.html)
- [API incluida en Forever Free](https://www.zoho.com/campaigns/comparison.html)

### Comprobación real de Campaigns — 12 de octubre de 2026

OAuth y la consulta de campañas funcionaron con la cuenta institucional. La respuesta real de `getcampaigndetails` de Campaigns 3.0 contiene `total_subscribers_count: 90`, mientras que el ejemplo de la documentación usa `total_contacts_count`. El adaptador ahora admite ambos y `campaign_contacts_size`, sin aceptar valores vacíos o no enteros. Se añadieron pruebas de regresión (23 pruebas locales aprobadas).

La campaña continúa en `Draft`. La interfaz de Zoho muestra 90 contactos aptos y ningún excluido. «Revisión y lanzamiento» lleva a «Enviar ahora»; no se encontró una opción independiente para dejarla en `Reviewed` sin activar el envío. Se corrigió el bloqueo local que exigía `Reviewed` antes de poder solicitar el envío. La API oficial `sendcampaign` decide si acepta la solicitud o devuelve un rechazo como `6611` (falta revisión). Los rechazos explícitos quedan registrados como `rejected`, distintos de un timeout (`unknown`); ninguno causa un reintento automático. Comprobación real: la API devolvió 6611 y no inició envío; el lanzamiento posterior desde la interfaz oficial quedó «Bajo revisión». No se hizo un segundo intento API ni se borró el registro de rechazo. La entrega final depende de la aprobación de Zoho y todavía no está confirmada.

## Zoho: preparado, sin conectar

`src/lib/commercial/mail/zoho.server.ts` contiene construcción de autorización OAuth, intercambio de código, renovación de token, cifrado AES-GCM ligado al propietario y consulta de mensajes con permisos de lectura. Solo se importa en el servidor. El flujo local se atiende en `/api/commercial-mail/zoho/start`, `/callback`, `/status` y `/disconnect`. El inicio, la consulta de estado y la desconexión requieren sesión Supabase válida y POST del mismo origen. El callback exige state aleatorio de un uso, caducidad de diez minutos y cookie HttpOnly vinculada al navegador. Verifica que la cuenta principal sea exactamente `info@valverdesacrum.online`; los alias y grupos requieren revisión. Los tokens de actualización se guardan cifrados únicamente en memoria de un proceso, aislados por propietario, durante una hora. No es almacenamiento de producción. El reinicio pierde la conexión local, pero no revoca el permiso remoto: tras reiniciar o caducar la sesión, revocar desde las aplicaciones conectadas de Zoho. El botón Desconectar y revocar actúa mientras la sesión está disponible. No hay importación de mensajes habilitada en la interfaz.

Configuración pendiente, exclusivamente en secretos del servidor (nunca VITE_*):

- ZOHO_REGION: región confirmada del buzón; no deducirla por el país del usuario.
- ZOHO_CLIENT_ID y ZOHO_CLIENT_SECRET: aplicación Server-based en Zoho API Console.
- ZOHO_REDIRECT_URI: `http://127.0.0.1:3000/api/commercial-mail/zoho/callback` para las pruebas en este equipo.
- ZOHO_LOCAL_TEST_ENABLED: `true` únicamente en el proceso local de pruebas. Las rutas rechazan cualquier host diferente de localhost o 127.0.0.1; la dirección de retorno debe coincidir exactamente con el origen de la petición.
- ZOHO_TOKEN_ENCRYPTION_KEY: 32 bytes aleatorios en hexadecimal, con respaldo y rotación controlados.

Para activar lectura real faltan: confirmar plan y disponibilidad API, región y naturaleza de la dirección (buzón/alias/grupo); configurar credenciales y autorizar personalmente OAuth; conectar sincronización manual con paginación, deduplicación por messageId y revisión de coincidencias ambiguas. Para producción se requiere almacenamiento privado duradero de tokens y un diseño compatible con múltiples procesos, además de autorización separada de publicación. No utilizar valores accounts-server recibidos del callback como destinos de red arbitrarios.

La migración 0026 se entrega SIN aplicar. Antes de activarla completar repositorio autenticado y pruebas RLS. La interfaz de esta fase continúa usando almacenamiento local. No se incluye tabla de tokens accesible desde el navegador.

## Límites

Zoho Mail no autoriza campañas, marketing, promoción ni correos automatizados. Un envío individual también puede ser promocional. Las campañas utilizan ahora Zoho Campaigns con consentimiento documentado y las bajas gestionadas allí. El alta se inició mediante la opción gratuita; Zoho muestra un período de prueba que, según su documentación, vuelve a Forever Free al finalizar. No se introdujeron datos de pago ni se contrató un plan de pago. La API está incluida en Forever Free; el proveedor aplica sus cuotas. La autorización de la presentación actual no implica consentimiento para campañas futuras.

Fuentes oficiales consultadas:

- https://www.zoho.com/mail/help/api/using-oauth-2.html
- https://www.zoho.com/mail/help/api/get-emails-list.html
- https://www.zoho.com/mail/help/usage-policy.html

No se aplicaron migraciones ni se publicaron cambios. La presentación real a 90 contactos quedó lanzada y pendiente de la revisión de Zoho; no se confirma todavía su entrega.

## Verificación

node --test tests/commercial-mail.test.mjs tests/commercial-mail-oauth.test.mjs tests/commercial.test.mjs
npx tsc --noEmit

Doce pruebas aprobadas con cifrado local y datos simulados; no realizan peticiones a Zoho. Incluyen reutilización de correos sin trasladar consentimiento o conversaciones, conservación de bajas, reconexión con consentimiento y fallos del proveedor que consumen el estado sin conectar ni revelar datos sensibles. TypeScript sin errores. La comprobación HTTP inicial del callback en loopback devolvió 503 con conexión deshabilitada y 400 para una autorización ausente. El estado del buzón real debe comprobarse por separado desde la interfaz.

## Reconexión de la prueba local

El 12 de octubre se observó un error genérico al volver a autorizar después de una conexión anterior. Se corrigió una incompatibilidad del flujo: exigía `refresh_token`, pero no solicitaba `prompt=consent` para obtener otro cuando el anterior ya no estaba en memoria. La solicitud local incluye ahora `access_type=offline` y `prompt=consent`, conserva exclusivamente los permisos de lectura y necesita una nueva aceptación del usuario. No se reutiliza el código fallido. El callback diferencia intercambio, verificación de cuenta y cifrado mediante mensajes fijos, sin mostrar respuestas privadas del proveedor.

La falta del parámetro está verificada en el código y cubierta por pruebas; la causa exacta de la respuesta anterior de Zoho no se guardó y el resultado real de la corrección sigue pendiente de una nueva autorización. En producción deben conservarse los tokens de forma segura para evitar consentimientos repetidos y revocarse las autorizaciones que ya no se utilicen.

Fuente: https://help.zoho.com/portal/en/kb/accounts/faqs-troubleshooting/faqs/oauth/articles/i-m-unable-to-find-the-refresh-token-in-the-http-response-i-received

## Corrección del arranque local

Gestión comercial usa `ssr: false`: sus datos privados ya se cargan en el navegador tras la autenticación. Esto evita el bloqueo observado al cargar componentes de esa ruta mediante el transporte SSR de Vite. La ruta respondió HTTP 200 tras el cambio. Se descartó un alias experimental de dependencias; `vite.config.ts` quedó intacto. La compilación local y la comprobación visual automática no pudieron completarse; no se afirma validación de producción ni autorización del buzón.
