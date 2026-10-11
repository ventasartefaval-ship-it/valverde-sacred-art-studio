# Ventas por texto/voz y metas — versión local, sin publicar

## Implementación
- ValverdeChat reutiliza VoiceInput y reconoce instrucciones comerciales. Abre borrador editable y confirmación; no escribe directamente desde la transcripción.
- Panel Ventas mantiene componentes actuales; agrega períodos personalizados, ventas cerradas, cobros fechados, acumulado de las ventas seleccionadas, pendientes, cantidad, cumplimiento y venta diaria necesaria.
- Las consultas cargan los registros actuales. Solo sales_dates confirma una venta. No se cuentan cotizaciones ni proyectos sin fecha de venta.
- commercialReport centraliza cálculos del panel y la IA. Los cobros del período se filtran por customer_payments.date, independientemente del mes de venta. El anticipo legado se usa solo si no hay pagos, conforme a projectCollected existente; sin fecha no se atribuye a un período.
- Metas mensuales reutilizan sales_targets y su control de administrador; una confirmación reemplaza la meta del mismo mes.
- Migración 0023 preparada, NO aplicada. Añade metas personalizadas y registro transaccional de venta/cliente/proyecto/anticipo, con bloqueo por propietario, comprobaciones de dueño y admin, recibo idempotente y rechazo de proyectos ya vendidos o con cobros existentes.
- Los importes dictados en palabras que no se puedan interpretar quedan para corrección manual; no se infieren importes. Los comandos incompletos abren un formulario vacío.

## Bloqueos deliberados
SALES_COMMAND_WRITES_ENABLED=false bloquea tanto UI como repositorio para nuevas ventas y metas personalizadas. Falta verificar la migración en una base de pruebas antes de habilitar. No instalar servicios de pago ni activar esta bandera solo porque compile. Las metas mensuales ya existentes reutilizan su vía actual.

No se cambió ningún dato real ni se publicó/pushó código. Vista previa: http://127.0.0.1:5182/ventas y /valverde-ia (requiere inicio de sesión local). No existe sesión autenticada en ese origen; no se pudo completar la comprobación visual ni probar el micrófono real.

## Límite de pruebas: 10 ejecuciones
1–6. tests/sales-commands.test.mjs: seis casos aprobados (interpretación, separación financiera, históricos, fechas/metas, moneda/coincidencias, bloqueo y estructura SQL).
7. TypeScript: detectó índices opcionales.
8. TypeScript tras corrección: aprobado.
9. Build Vite: aprobado.
10. Comprobación local en navegador: servidor y página de acceso cargan; flujo autenticado bloqueado por falta de sesión. No se guardaron datos de prueba.
No se repitieron los seis casos exitosos. La prueba estructural SQL no sustituye una ejecución real ni acredita atomicidad en producción.

## Antes de una publicación autorizada
Verificar RPC y RLS en entorno de prueba: reintento idéntico, reintento con payload diferente, operación concurrente, reversión total tras error, permisos, proyecto previamente cobrado y meta personalizada. Después aplicar migración y habilitar bandera. Solicitar autorización de publicación al usuario; no publicar esta versión automáticamente.


## Actualización autorizada posterior
El usuario autorizó continuar con cuatro comprobaciones adicionales y aplicar la migración, manteniendo la prohibición de publicar.
- Migración 0023 aplicada después de una prueba transaccional con ROLLBACK: importes, reintento idempotente, payload cambiado, cliente duplicado, reversión tras error, meta personalizada y rechazo de no administrador.
- SALES_COMMAND_WRITES_ENABLED=true. Guardado habilitado en la versión local; no se publicó frontend.
- Se añadieron lectura independiente de campos, importes dictados en palabras y VoiceInput dentro del formulario. Los campos no mencionados se conservan.
- Las cuatro comprobaciones adicionales: transacción DB reversible; regresión de dictado; TypeScript y build; flujo visual autenticado hasta Confirmar y guardar, sin pulsarlo ni crear ventas reales.
- Ejemplo visual: venta 1500, cobrado 750, pendiente 750. Cancelado después de comprobar. El micrófono físico no se simuló: se verificó el texto equivalente que entrega el reconocimiento del navegador.
- No hay pruebas de concurrencia multisesión; la operación serializa escrituras del propietario mediante advisory lock.
Las notas de bloqueo anteriores corresponden a la primera versión y quedan superadas por esta actualización.
