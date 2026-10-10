# Integración de Proyectos — estado local

Actualización del informe inicial, 10 de octubre de 2026. Las instrucciones posteriores «haz todo» y «continua» autorizaron la implementación local de las fases restantes. No se ha publicado ni aplicado SQL a la base real.

## Reutilización y fases implementadas

1. Proyectos comparte ProductionWorkspace con Órdenes de Trabajo. Se mantienen el acceso independiente, sus registros y las plantillas históricas. La galería existente (`work_photos`, mismo bucket) sigue siendo única por proyecto. Los documentos se consultan por identificadores y abren el original.
2. Versiones de boceto, aceptación con evidencia obligatoria, documento imprimible, «No aplica» justificado y alerta roja. Nueva versión invalida la aceptación anterior. La base protege evidencias y aprobaciones registradas.
3. Clasificación explícita de producción propia, controles técnicos según obra, órdenes con responsable/materiales/fechas/presupuesto/avance y costos reales vinculados. Los pagos siguen usando el sistema financiero existente.
4. Obras terminadas dentro de Inventario, costo acumulado, disponibilidad/reserva/venta y comprador real. La venta enlaza el proyecto original y permite registrar cobros desde su flujo existente; no genera pagos duplicados. No se creó otro sistema de obras a prueba.
5. Expediente del cliente, alertas agrupadas e IA para fotografías, aprobaciones, trabajos por responsable, retrasos y producción propia. Enlaces directos y aclaración ante coincidencias. Las futuras escrituras por voz quedan como propuestas que requieren confirmación.

## Base de datos y despliegue pendiente

`drizzle/migrations/0023_project_management.sql` añade campos y tablas para versiones, inventario de obras y auditoría. Reutiliza proyectos, etapas, costos, clientes, documentos y fotos. Conserva las clasificaciones históricas sin modificar; los valores predeterminados afectan solo altas futuras. No modifica porcentajes ni movimientos financieros anteriores.

La migración debe aplicarse antes de publicar el frontend: las nuevas escrituras y la detección de fotos duplicadas necesitan esos campos. Revisar previamente copia de seguridad y estado de migraciones, incluida 0016 (cambio documental preexistente ajeno a esta tarea). No eliminar columnas/tablas para revertir después de registrar datos nuevos; conservarlos y corregir hacia adelante.

Riesgos controlados: evidencia eliminada o ajena, cambio de cliente después de aprobar, nueva versión sin aceptar, costos asociados a otra obra, venta repetida, cambios concurrentes de inventario y sustitución de etapas históricas. Las restricciones y pruebas cubren estos casos centrales. La carga de fotos históricas no calcula hashes retroactivamente, por lo que la deduplicación por contenido cubre nuevas cargas con hash, no todo el archivo antiguo.

## Validación realizada

- TypeScript: sin errores. Compilación Vite de cliente y servidor: correcta.
- ESLint de los componentes y módulos afectados: 0 errores; 26 avisos de hooks/fast-refresh existentes en los archivos revisados.
- Suite general: 125 pruebas, 121 aprobadas, 3 fallidas y 1 omitida (PostgreSQL opcional). Los tres fallos corresponden a expectativas antiguas de privacidad documental frente a cambios preexistentes; se conservaron esos cambios, sin revertir decisiones del propietario.
- PostgreSQL real aislado con PGlite: migraciones completas, aprobación/evidencia/versiones, bloqueo de producción prematura, vinculación financiera sin duplicados, inventario/venta y aislamiento entre usuarios: 6 pruebas aprobadas, contando el contenedor.
- Navegador con base PostgreSQL ficticia: ficha, seis pestañas, alerta roja, fotos existentes, creación de versión y persistencia después de recargar verificadas. El navegador integrado falló al abrir el calendario nativo; no se completó la aceptación por interfaz ni el recorrido móvil. La aceptación sí está cubierta en PostgreSQL.

## Pendiente antes de publicar

Completar recorrido de interfaz autenticada en entorno de pruebas y iPhone: aprobación con fecha/evidencia, impresión, carga de imágenes, órdenes, originales documentales, inventario/venta y cobros. Resolver o acordar las tres expectativas documentales anteriores. Autorizar por separado aplicación de migración y publicación. El código está preparado localmente, pero no se declara validación integral en producción.
