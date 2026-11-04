# Roadmap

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
- [x] Foto del medallón subida; 4 plantillas enviadas a Meta (todas «En revisión»)
- [x] Emisor real preparado y probado: migración 0042 (sin aplicar) + src/lib/crm/follow-up-send.server.ts + 12 pruebas
- [ ] Aplicar 0042 en producción — espera permiso de la propietaria
- [ ] Reloj automático (pg_cron + pg_net disponibles, sin instalar) — espera permiso de la propietaria
- [ ] Migración 0043 para apagar la simulación + autorización final de envío real
- [ ] Pendiente de Meta: aprobación de A1/A2/B1/B2
- [ ] Falla antigua sin tocar: tests/voice-commands.test.mjs (9) solo carga drizzle/migrations y no encuentra las tablas del CRM; tests/crm-whatsapp-send.test.mjs (1) espera «failed» donde el código devuelve «uncertain» a propósito
