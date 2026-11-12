# Roadmap

## CRM: atribución de anuncios (borrador)
- [ ] Capturar referral firmado y conservar primera atribución sin cambiar respuestas ni seguimientos
- [ ] Mapeo privado administrable de IDs conocidos y origen visible en conversación/oportunidad
- [ ] Probar deduplicación, sin referral, asociación y RLS en base aislada; documentar revisión sin migrar/publicar/enviar

- [x] Incorporar el parche de notas, adjuntos privados y papelera preservando el trabajo actual
- [ ] Aplicar 0033/0034: bloqueado por historial antiguo que intenta recrear valverde_knowledge; resolver sin modificar módulos ajenos
- [x] Ejecutar 29 pruebas aisladas y comprobar la interfaz en escritorio y celular sin escribir datos reales

- [x] Acceso real (registro / inicio de sesión) en lugar del ingreso demo
- [x] Prueba de guardado real: crear, recargar, editar y borrar un cliente ficticio
- [x] Valverde IA: registrar costos y gastos por conversación (ficha previa, Confirmar/Editar/Cancelar, sin pagos, sin duplicados, interpretación local)
- [x] Pruebas de interpretación + nota de prueba en docs

## Notas: tareas + Notion (en curso)
- [x] SQL revisable 0035 (estado, prioridad, proyecto/cliente propios, estado de sincronización, ajustes Notion privados) en docs/pending-migrations — sin aplicar
- [x] Reglas puras: fechas Guayaquil, filtros Hoy/Vencidas/Próximas/Sin fecha, resumen, avisos; mapeo Notion, conflictos, errores
- [ ] Probar 0035 en base aislada (PGlite) y pruebas unitarias de las reglas
- [ ] notes.ts: leer/guardar estado, prioridad y vínculos con compatibilidad
- [ ] /notas: filtros, resumen, avisos, casillas, selección de proyecto/cliente
- [ ] Servidor Notion (solo propietaria verificada), panel Conectar/Sincronizar/Conflictos
- [ ] Bloqueado: la propietaria debe crear la conexión Notion (https://lovable.dev/connectors/notion/connect?workspace=6ccd6b1e6afa09fe20c6) y compartir solo la base de Valverde
- [ ] Docs de resultados y prueba móvil

## CRM: seguimiento automático (en curso)
- [x] 0041 aplicada: 28 oportunidades vinculadas por teléfono, reglas y cola creadas, simulación obligatoria
- [x] Panel Seguimientos: cola, etiquetas, pausas, conversaciones anteriores con filtro «una vez / varias veces»
- [x] Foto del medallón subida; Meta confirmó A1/A2/B1/B2 APPROVED el 4 de noviembre de 2026
- [x] Emisor real preparado y probado: migración 0042 + src/lib/crm/follow-up-send.server.ts + 12 pruebas
- [x] Aplicar 0042 en producción — aplicada con permiso de la propietaria
- [x] Vincular los nombres aprobados a los textos e imagen guardados y verificar el panel privado en computadora/celular
- [x] Instalar reloj SQL automático cada hora; primera revisión registrada, dry_run=true y cero envíos; 40 pruebas pasan
- [ ] Envío automático real con app cerrada — espera revisión separada y autorización final: imagen A1, revalidación al reclamar, emisor sin sesión y confirmaciones de entrega; no habilitado en esta etapa
- [ ] Prueba controlada — la propietaria dará mañana su número personal; enviar solo a ese número, no a los 23 programados
- [ ] Migración 0043 para apagar la simulación + autorización final de envío real
- [x] Aprobación Meta de A1/A2/B1/B2 comprobada mediante consulta de solo lectura
- [ ] Falla antigua sin tocar: tests/voice-commands.test.mjs (9) solo carga drizzle/migrations y no encuentra las tablas del CRM; tests/crm-whatsapp-send.test.mjs (1) espera «failed» donde el código devuelve «uncertain» a propósito

## Entrega en celular
- [x] Publicar la versión actual y entregar el enlace para abrirlo desde el celular

- [x] Reconocer el anuncio nuevo del medallón en WhatsApp: ambos anuncios guardados (falta publicar junto con el plazo de 10 días, con permiso de la usuaria)

## Nueva presentación del artista (10 nov 2026)
- [x] Textos nuevos (Fabricio, $245, 40 % = $98, sin resina, sin ciudad) listos y probados; falta publicar con permiso.
- [ ] Foto de Fabricio en el primer mensaje: esperando que la usuaria adjunte la foto. Respuesta inicial con foto de Fabricio Valverde + presentación como autor del Sagrado Corazón de Jesús (Catedral de Guayaquil), "relieve de la Sagrada Familia", $245, 100 % hecho a mano — para ambos anuncios (…320196 y …630196). Bloqueado: esperando confirmación de textos, precio ($245 reemplaza $285) y la foto del artista. Cerrar con «¿Te gustaría que te dé más información de cómo adquirirlo?» en vez de preguntar la ciudad.

## Cierre de venta con datos de pago (10 nov 2026)
- [x] Foto de Fabricio en el primer mensaje (asset publicado; se envía con la presentación en ambos anuncios; si Meta la rechaza, sale solo el texto)
- [x] Pregunta final tras la información: «¿Deseas que te envíe mis datos para la transferencia y me pasas tus datos para la factura?»
- [x] Al preguntar el peso responde «Pesa 6 libras y mide 60 cm de diámetro.» (aprobado 10 nov 2026); la medida suelta sigue «Mide 60 cm de diámetro.» y no se repite dos veces.
- [x] Si responden que sí: «Te paso con la persona del taller para coordinar la transferencia y la factura» — aprobado por la propietaria el 10 nov 2026. Opcional y sin fecha: datos de transferencia para que el asistente los envíe solo.
- [x] Corrección: «qué se ofreció» se deduce del último mensaje realmente enviado; antes se perdía y un «Sí» pasaba a una persona

## Primer mensaje más corto (11 nov 2026)
- [x] Nuevo primer mensaje: «Hola, gracias por tu interés en nuestro relieve de la Sagrada Familia. Mide 60 cm… fibra de vidrio. $245. ¿Te gustaría saber más sobre el proceso de compra?»; el segundo ya no repite medida. Pruebas pasan. Sin publicar.
- [ ] Cambiar la foto de Fabricio por una foto de la Sagrada Familia — esperando que la usuaria la suba al chat.
- [ ] Publicar — esperando permiso de la usuaria.
