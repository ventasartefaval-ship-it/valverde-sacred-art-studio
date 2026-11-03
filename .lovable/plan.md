# CRM primera etapa: clientes vinculados y Seguimientos

## Objetivo
Cada interesado de WhatsApp queda ligado a una ficha de cliente única por teléfono. Su información se ve en el CRM y en una nueva sección «Seguimientos». Queda preparada la base para seguimientos automáticos, pero apagada. Las respuestas automáticas, el envío y los permisos de Meta no cambian.

## Qué verá la propietaria
1. **CRM → pestaña «Interesados de WhatsApp»**: nombre, teléfono, obra consultada, fecha del último mensaje, estado comercial y enlace a su ficha de cliente.
2. **Nueva sección «Seguimientos»** en el menú, con tres grupos: **Vencidos**, **Hoy / pendientes** y **Próximos** (7 días), además de «Sin fecha». Usa la fecha de Guayaquil. Cada fila abre la oportunidad o la ficha del cliente, o abre el chat directo de WhatsApp (el botón actual, sin envío automático).
3. **Ficha de cliente**: muestra sus oportunidades y conversaciones de WhatsApp.

## Vincular clientes sin duplicados
- Teléfono normalizado a dígitos E.164 (09xxxxxxxx → 5939xxxxxxxx), con la misma regla que ya usa el botón de WhatsApp.
- Nueva columna `phone_normalized` en clientes, con índice único por propietaria cuando no está vacía.
- **Vinculación nueva:** un disparador de base de datos actúa después de crear una oportunidad. Busca el cliente con ese teléfono; si no existe, lo crea con nombre y teléfono, y escribe `client_id` en la oportunidad. **No modifica la función de recepción de WhatsApp** ni el asistente.
- **Datos existentes:** un relleno único en la misma migración vincula las oportunidades y conversaciones actuales. Solo agrega vínculos y clientes faltantes; no borra ni reescribe historial. Si hoy existen dos clientes con el mismo teléfono, no se fusionan: se informan para que tú decidas, y el índice único se crea solo cuando ya no queden duplicados.

## Base para seguimientos automáticos (apagada)
- Nueva tabla privada `crm_follow_up_rules` (por propietaria): activa = **false** fija, días sin respuesta, plantilla de Meta prevista y máximo de intentos. Solo se guarda configuración.
- Nueva tabla `crm_follow_up_queue`, vacía y sin proceso que la lea. Está pensada para registrar en el futuro cada intento: estado, fecha prevista y motivo de cancelación («cliente respondió», «venta ganada»).
- Reglas de detención listas como funciones puras con pruebas (cliente respondió, venta ganada o perdida, pidió no recibir mensajes, atención humana). Por ahora no se conectan a ningún envío.
- No hay tareas programadas, ni rutas nuevas de envío, ni plantillas.

## Archivos
- **Nuevo** `docs/pending-migrations/0041_crm_client_link_followups.sql` (y su registro en drizzle): columnas `client_id` y `phone_normalized`, disparador de vinculación, relleno, índices, las dos tablas con permisos y acceso solo para la propietaria. Es idempotente y se prueba en una base aislada antes de aplicarla. Te muestro el SQL exacto antes de aplicarlo en producción.
- **Nuevo** `src/lib/crm/follow-ups.ts`: agrupación de vencidos, hoy y próximos, y reglas de detención.
- **Nuevo** `src/routes/seguimientos.tsx` y `src/components/crm/FollowUpsBoard.tsx`.
- **Modificados:** `src/lib/crm/repo.ts` e `inbox-repo.ts` (lectura de cliente y último mensaje), `src/components/crm/CrmWorkspace.tsx` (pestaña de interesados), `src/routes/clientes.tsx` (oportunidades del cliente), `src/components/AppShell.tsx` (enlace «Seguimientos»).
- **Nuevas pruebas** `tests/crm-follow-ups.test.mjs` y `tests/crm-client-link.test.mjs`: normalización, sin duplicados, relleno, agrupación por fecha de Guayaquil, detención y aislamiento entre usuarios.
- **No se tocan:** `attention-model.ts`, `whatsapp-webhook.server.ts`, `whatsapp-send.server.ts`, `whatsapp-review.functions.ts`, las funciones de recepción y envío de WhatsApp, los secretos ni los permisos de Meta.

## Verificación
Pruebas, compilación y revisión en pantalla de celular y escritorio con datos ficticios interceptados. No se envían mensajes y no se publica nada.
