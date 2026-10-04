# Costos, gastos y consultas financieras

- `src/lib/cost-config.ts`: configuración extensible de etapas por tipo y relación categoría/etapa de vitral. Escultura conserva su catálogo.
- `src/routes/gastos.tsx`: pestañas producción/operativos, etapa inicialmente vacía, actualización al cambiar proyecto, mano de obra con etapas por tipo, conservación visible de valores históricos.
- `src/lib/types.ts`: Vitral disponible y etapas de costo como texto extensible.
- `src/lib/supabase-repo.ts`: persistencia de scope. Producción omite la columna en escritura por compatibilidad con la base anterior. Los operativos comprueban la disponibilidad de la migración antes de guardar.
- `drizzle/migrations/0013_cost_scope.sql`: columna scope con valor inicial production. Operativos sin proyecto ni etapa. Aplicada el 2026-10-03 tras autorización explícita. Se verificaron 19 registros y la misma huella de contenido antes/después (excluyendo la nueva columna). Ambas restricciones quedaron validadas. Prueba en tabla temporal: permite operativos sin proyecto/etapa y rechaza clasificación inválida, proyecto o etapa en operativos; transacción revertida.
- `src/lib/valverde/financial.ts`: respuestas de importes y detalle solicitado; pagado usa purchases.paid, pendiente usa total menos paid, acordado usa total, costos usan registros de costos/mano de obra. No se suman compras y costos como si fueran lo mismo. No se infieren fechas individuales de abonos, que la estructura actual no guarda. Nombres ambiguos y filtros no reconocidos requieren precisión.
- `src/lib/valverde/assistant.ts` y `src/routes/valverde-ia.tsx`: integración de datos actuales y preguntas de seguimiento. Cerebro conserva conocimientos validados.
- `tests/cost-financial.test.mjs`: separación de importes, configuración de etapas, referencias ambiguas, detalle y gastos operativos.

Sin reclasificación de registros ni cambios a las fórmulas de rentabilidad/comisiones. Los gastos operativos no pueden relacionarse con proyectos. No se publicó esta versión. Pruebas automáticas: 97 aprobadas; TypeScript y build correctos. No se certificó la interfaz en móvil en esta intervención.
