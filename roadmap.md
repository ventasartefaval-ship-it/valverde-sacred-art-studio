# Roadmap

- [x] Incorporar el parche de notas, adjuntos privados y papelera preservando el trabajo actual
- [ ] Aplicar 0033/0034: bloqueado por historial antiguo que intenta recrear valverde_knowledge; resolver sin modificar módulos ajenos
- [x] Ejecutar 29 pruebas aisladas y comprobar la interfaz en escritorio y celular sin escribir datos reales

- [x] Acceso real (registro / inicio de sesión) en lugar del ingreso demo
- [ ] Prueba de guardado real: crear, recargar, editar y borrar un cliente ficticio
- [ ] Valverde IA: registrar costos y gastos por conversación (ficha previa, Confirmar/Editar/Cancelar, sin pagos, sin duplicados, interpretación local)
- [ ] Pruebas de interpretación + nota de prueba en docs

## Notas: tareas + Notion (en curso)
- [x] SQL revisable 0035 (estado, prioridad, proyecto/cliente propios, estado de sincronización, ajustes Notion privados) en docs/pending-migrations — sin aplicar
- [x] Reglas puras: fechas Guayaquil, filtros Hoy/Vencidas/Próximas/Sin fecha, resumen, avisos; mapeo Notion, conflictos, errores
- [ ] Probar 0035 en base aislada (PGlite) y pruebas unitarias de las reglas
- [ ] notes.ts: leer/guardar estado, prioridad y vínculos con compatibilidad
- [ ] /notas: filtros, resumen, avisos, casillas, selección de proyecto/cliente
- [ ] Servidor Notion (solo propietaria verificada), panel Conectar/Sincronizar/Conflictos
- [ ] Bloqueado: la propietaria debe crear la conexión Notion (https://lovable.dev/connectors/notion/connect?workspace=6ccd6b1e6afa09fe20c6) y compartir solo la base de Valverde
- [ ] Docs de resultados y prueba móvil
