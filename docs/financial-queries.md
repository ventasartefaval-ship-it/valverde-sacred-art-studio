# Consultas financieras de Valverde IA

La interfaz vuelve a ejecutar `loadAll()` contra Supabase en cada pregunta, incluidos los desgloses. No calcula importes desde texto de respuestas anteriores. La conversación conserva solamente filtros estructurados para las referencias de seguimiento.

## Estructura

- `src/lib/valverde/financial.ts`: interpretación de intención, resolución de nombres reales y referencias abreviadas únicas, presentación breve y solicitud de precisión para filtros desconocidos.
- `src/lib/valverde/financial-query.ts`: `FinancialQuery`, `queryFinancial`, resolución de fechas en America/Guayaquil y agregación en centavos. Función de solo lectura reutilizable.
- `src/lib/valverde/assistant.ts`: dirige preguntas operativas a los datos del taller, preservando consultas existentes y Cerebro validado.
- `src/routes/valverde-ia.tsx`: nueva lectura de datos y contexto estructurado para «Desglósamelo», «¿De dónde sale?» y consultas relacionadas.
- `tests/cost-financial.test.mjs`: pruebas de filtros combinados, períodos, separación de pagos/costos/saldos, contexto sin reutilizar importes, nombres desconocidos y etapas.

## Semántica

Costos: `cost_entries.amount` más `labor_entries.amount`, con filtros independientes por proyecto, tipo, persona, categoría, etapa y fecha. Mano de obra no se mezcla con materiales. La agrupación Materiales usa un catálogo explícito de categorías de materiales. Los gastos operativos se distinguen por `scope`. Costos por proyecto o tipo excluyen gastos operativos.

Pagado: exclusivamente `purchases.paid`; pendiente: `max(total-paid,0)`; acordado: `purchases.total`. No se suman compras y costos como si fueran pagos diferentes. La categoría en compras se filtra por mención explícita en el concepto porque las compras no tienen categoría estructurada.

Fechas de costos: hoy, ayer, esta semana, este mes, mes pasado, este año, mes con año explícito y fechas/rangos ISO AAAA-MM-DD. Las fechas inválidas, invertidas o no reconocidas requieren aclaración. El período «este mes» termina hoy.

## Límites respaldados por el esquema

Las compras guardan pagado acumulado, no las fechas individuales de los abonos. No se atribuye ese acumulado a la fecha de compra. Las preguntas de pagos por período, saldos históricos, etapa de pago o clasificación operativa de pagos devuelven una explicación de falta de respaldo. Los costos tampoco tienen estado de pago: ese filtro exige consultar pagos/saldos. No se han añadido registros ni modificado el esquema para inventar esa información.

## Verificación

102 pruebas aprobadas; TypeScript y build correctos. En la vista previa se consultó mano de obra de esculturas y se obtuvo $1.200,00; el desglose mostró $700 y $500, leídos de la base. No se modificaron registros. La vista previa local se reinició con esta versión; no se publicó en Lovable.
