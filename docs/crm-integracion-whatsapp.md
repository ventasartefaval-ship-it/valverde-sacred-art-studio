# CRM y atención de WhatsApp de Valverde

Implementación del 1 de noviembre de 2026. Estado: código y pruebas locales aprobados; conexión y envío reales aún no activados. Ningún mensaje real se ha enviado durante las pruebas.

## Comportamiento aprobado

El anuncio de Sagrada Familia se muestra en Instagram y dirige al WhatsApp Business del taller. La primera versión automatiza únicamente las conversaciones atribuidas por Meta al anuncio aprobado; conserva la conversación al continuar sin referencia publicitaria. Otros remitentes no reciben respuestas automáticas de esta versión.

Guion aprobado (cambio del 10 nov 2026, para los dos anuncios): primer mensaje con la foto de Fabricio Valverde y el texto «Hola, soy Fabricio Valverde, autor del Sagrado Corazón de Jesús que se encuentra en la Catedral de Guayaquil. Hoy te presento mi nuevo proyecto: un relieve de la Sagrada Familia, hecho 100 % a mano en un proceso artesanal. Tiene un valor de $245. ¿Te gustaría que te dé más información sobre cómo adquirirlo?». Si acepta: «Mide 60 cm de diámetro y está elaborado en fibra de vidrio. Es apto para interior y exterior, es para colgar y pesa 6 libras. El relieve está listo en 10 días a partir de la confirmación de tu pedido. Para separarlo solicitamos un anticipo del 40 %: $98. ¿Deseas que te envíe mis datos para la transferencia y me pasas tus datos para la factura?». Si acepta ese cierre, una persona del taller envía los datos de transferencia y los de la factura: la app no los inventa y todavía no hay datos guardados. Ya no se menciona resina ni se pregunta la ciudad. La foto sale como imagen con el mismo texto al pie; si Meta la rechaza, se envía el texto solo. Si preguntan el peso, responde «Pesa 6 libras y mide 60 cm de diámetro.» (aprobado 10 nov 2026); si preguntan solo la medida, «Mide 60 cm de diámetro.».

Plazo de entrega (cambio del 7 nov 2026): «El relieve está listo en 10 días a partir de la confirmación de tu pedido». No se usa fecha fija. No promete material irrompible, disponibilidad, envío ni precios no aprobados. Pintura y peticiones especiales requieren atención personal.

Si el cliente ya nombra otra pieza, el agente responde «Claro, con gusto realizamos obras sobre pedido. Te paso con la persona del taller para que revise contigo los detalles». Conserva el contacto, la conversación y el anuncio original; crea una oportunidad separada sin arrastrar el precio del medallón y deja de contestar. Si solo pregunta si se hacen otras obras, pregunta una vez «¿Qué tipo de pieza buscas?» y deriva al responder. No pregunta de nuevo por una pieza ya nombrada.

También deriva pedidos de reserva o compra, comprobantes de pago, solicitudes de hablar con una persona, audios, fotos y preguntas fuera del guion. Una consulta no equivale a venta y una captura no confirma un abono. La petición de no recibir respuestas detiene el agente. La propietaria puede tomar la conversación y mantenerlo en pausa.

## Bandeja y revisión inicial

La pantalla CRM incluye oportunidades y Conversaciones de WhatsApp. Presenta mensajes recibidos y respuestas preparadas, con «Aprobar esta respuesta» y «Tomar conversación». Las primeras dos respuestas aceptadas por WhatsApp requieren aprobación previa de la propietaria; luego las nuevas respuestas elegibles se envían automáticamente. WhatsApp aceptó no significa entregado o leído.

Por aprobación expresa, una consulta nueva que menciona «medallón escultórico» también es elegible sin referencia del anuncio. En ese caso conserva `original_ad_id = NULL`, origen WhatsApp y nombre del anuncio vacío. Otros mensajes sin referencia siguen con atención manual. No se deduce Instagram del contenido del mensaje.

Un borrador antiguo se cancela si el cliente añade información antes de aprobarlo. El pase se guarda antes de intentar comunicarlo. Un envío ambiguo no se reintenta automáticamente: se conserva para revisión personal. Los datos de demostración son ficticios y no envían mensajes.

## Persistencia y configuración

Aplicar solo las migraciones revisadas `0038_crm_sales.sql` y `0039_crm_whatsapp_inbox.sql`, en ese orden y separadas del diario Drizzle antiguo. Son aditivas, con lectura por propietario, RPC autenticadas para edición/revisión y recepción privada de servidor. No escriben pagos, ventas operativas ni contactos existentes. No reproducir migraciones históricas.

Endpoint público: `/api/crm/whatsapp/webhook`. Verificación GET con token; POST con firma HMAC de Meta, cuenta y número exactos. Almacenar antes de reconocer la recepción; los reenvíos conservan el mismo mensaje y borrador. Despacho mediante claim atómico y una sola petición a la API; caducidad de ventana de atención de 24 horas y política del guion.

Variables privadas de servidor (no usar prefijo VITE para secretos):

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`: almacenamiento privado.
- `WHATSAPP_OWNER_USER_ID`: usuario autenticado propietario de la bandeja.
- `WHATSAPP_BUSINESS_ID`: cuenta WABA real, no el business portfolio ni la cuenta de prueba.
- `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APPROVED_AD_IDS`, `WHATSAPP_PUBLIC_ORIGIN`.
- `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_GRAPH_VERSION`.
- `WHATSAPP_RECEIVE_ENABLED=true` habilita recepción después de verificar la cuenta.
- `WHATSAPP_SEND_ENABLED=true`, `WHATSAPP_APPROVED_POLICY=medallion-2026-11-01-15nov`, `WHATSAPP_AUTOMATION_APPROVED_AFTER` (instante de activación ISO) habilitan el despacho. No despachar borradores anteriores a la activación.
- `WHATSAPP_INITIAL_REVIEW_ENABLED` se mantiene en `true` para las dos primeras aprobaciones.

La cuenta real aparece Conectado en Meta, pero aún debe verificarse el acceso API/coexistencia, el vínculo de la aplicación, los permisos y la suscripción del webhook. No volver a registrar ni migrar el número de WhatsApp Business sin comprobar su modalidad. No exponer claves en código, navegador, registros ni archivos de entrega.

## Validación y límites

51 pruebas pasaron: modelo CRM, guardado incierto, SQL/RLS, dictado existente, reglas comerciales, firma del receptor, derivación, revisión y transporte sin duplicados. Compilación de cliente y servidor, TypeScript estricto y ESLint del CRM aprobados. La integración también compila sobre la instantánea actual de GitHub (91f189b), conservando las notas existentes. Bandeja probada con conversaciones ficticias; faltan una prueba real controlada y la activación de Meta/servidor.

La primera versión usa reglas y respuestas fijas, sin llamadas a modelos de IA por mensaje. El token de WhatsApp es una credencial, no saldo. Alojamiento, base de datos y posibles cargos de Meta dependen de sus planes; no se compraron créditos ni se cambió el presupuesto de anuncios o el límite de IA.

El propósito comercial recordado es conservar cada oportunidad para la meta base de noviembre de USD20.000 y aspiración USD30.000, separando proyección, reservas y ventas confirmadas. Esta documentación no modifica la nota real Metas nov ni Notion.
