# Seguimiento automático de WhatsApp (CRM › Seguimientos)

Estado: **implementado en simulación obligatoria, pausado por defecto.** Ningún mensaje se envía.

## Etiquetas y tipos
- Etiqueta automática por conversación (sin IA), corregible a mano en CRM › Interesados: «Solo consultó», «Interesado» (≥2 mensajes con contenido), «Listo para comprar» (menciona pago/reserva/envío/factura sin negación, o pase por intención de compra), «Cliente» (venta confirmada). Una segunda pregunta no es compra.
- Tipo A → «Solo consultó»; tipo B → «Interesado». Textos de la propietaria por defecto. Un solo seguimiento por oportunidad por defecto.
- «Listo para comprar»: sin seguimiento automático; una vez se marca la oportunidad prioridad Alta, próximo paso de atención prioritaria para hoy (datos de factura solo si hacen falta).
- Clasificación y programación quedan activas al aplicar 0041 (en simulación); el envío real sigue bloqueado.

## Qué hace
- Base del plazo = último mensaje ENTRANTE del cliente (`latest_at`); las respuestas del agente no lo reinician.
- Política editable en Seguimientos: «Solo consultó» día 3 (con imagen del medallón) y día 7 si no respondió; «Interesado» día 3 y día 7 opcional; máximo 2 por oportunidad. Si responde, lo pendiente se recalcula desde su último mensaje. Conversación activa espera 24 h de silencio. Solo plantillas aprobadas por Meta, nunca texto libre. «Listo para comprar» = tarea prioritaria; «Cliente» = tarea de entrega. Sin aprobación individual: el envío real requiere plantillas APPROVED verificadas, revisión de consentimiento, prueba controlada y un cambio aparte que quite el modo simulación. Horario de Guayaquil 09–19 h (configurable): fuera de horario se aplaza a la siguiente apertura.
- Se cancela si el cliente responde, si se toma control manual, si pide no recibir mensajes, si se gana/pierde la venta o se archiva. Si el cliente respondió tras un seguimiento, la secuencia termina.
- Regla Meta: ≥24 h desde el último mensaje del cliente ⇒ solo plantilla aprobada; si no hay, queda **Bloqueado** (nunca texto libre).
- Conversaciones anteriores a la primera activación solo entran si se marcan en «Conversaciones anteriores».
- Idempotencia: `UNIQUE(conversation_id, base_at, attempt)`, bloqueo por propietaria y `FOR UPDATE SKIP LOCKED`; reintentos limitados (`tries ≤ 3`).

## Pruebas
`PGLITE_TEST_MODULE=<ruta pglite> node --test tests/crm-follow-up-database.test.mjs tests/crm-client-link.test.mjs tests/crm-follow-ups.test.mjs`

## Falta para envío real
1. Aplicar `docs/pending-migrations/0041_crm_client_link_followups.sql` (revisado; el diario antiguo no se reproduce).
2. Crear en WhatsApp Manager las plantillas sugeridas (categoría Marketing) y esperar su aprobación.
3. Nueva migración revisada que permita `dry_run = false`, y un emisor de servidor que envíe la plantilla vía `/messages`, guarde el id de Meta y trate respuestas inciertas sin reenviar.
4. Programar la ejecución periódica (por ejemplo cada hora) de `crm_follow_up_tick` para la propietaria.
5. Autorización explícita de la propietaria antes de publicar y antes del primer envío real.
