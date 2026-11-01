# Fotos y videos de la Última Cena en WhatsApp

## Estado

Implementación preparada para el canal de WhatsApp Business del CRM. El envío real requiere completar el acceso de Meta y recibir los archivos concretos aprobados por la propietaria. No confundir código preparado con una conexión activa.

## Comportamiento

- Solo se aplica a conversaciones admitidas por la conexión y el anuncio aprobados.
- Ante una consulta por la Última Cena, comparte hasta cinco fotos o videos aprobados para esa categoría. No inventa precios, existencias ni plazos.
- La oportunidad se guarda como Última Cena, manteniendo el origen del anuncio. La conversación queda visible para atención personal mientras el cliente elige.
- Pregunta cuál le interesa. Si responde «ninguna de estas», permanece bajo atención personal; no continúa enviando opciones ni vuelve al guion del medallón.
- Conserva la revisión manual de las primeras cinco respuestas. La bandeja identifica cada archivo por el título y el tipo aprobados.
- Un mensaje nuevo, la toma de control por la propietaria o un fallo de envío detiene el resto del grupo. Un resultado parcial o incierto no se reenvía automáticamente.

## Configuración privada del servidor

No se añaden tablas, migraciones, permisos ni enlaces públicos de fotografías.

1. Recibir y revisar los archivos exactos autorizados para enviar a clientes.
2. Usar `uploadApprovedWhatsAppMedia` con el acceso privado de Meta. Acepta JPEG/PNG de hasta 4 MB y MP4 de hasta 10 MB; la validación final de video corresponde a Meta. No envía nada a un destinatario.
3. Guardar los identificadores devueltos en `WHATSAPP_LAST_SUPPER_CATALOG`, únicamente en el servidor. Nunca usar una URL o un identificador proporcionado por el cliente.
4. El manifiesto requiere `version: 1`, `category: "ultima_cena"`, `revision`, `ownerUserId`, `phoneNumberId`, `approvedAt`, `expiresAt` y `items`. Cada elemento lleva `key`, `title`, `type: "image" | "video"` y `mediaId`. La vigencia explícita no puede superar 30 días.
5. Activar `WHATSAPP_CATALOG_ENABLED=true` solo después de verificar los archivos, el propietario y el número. Las condiciones generales de envío y aprobación del CRM siguen siendo obligatorias.
6. Probar el recorrido completo con una conversación controlada antes de darlo por atendiendo clientes.

El grupo aprobado se conserva en la bandeja de salida existente. Cambiar o revocar el catálogo impide enviar borradores de otra revisión. Los archivos privados no se publican en el sitio web.
