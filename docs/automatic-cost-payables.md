# Cuentas por pagar vinculadas a costos

Migración 0014 aplicada. Los costos y la mano de obra nuevos crean una cuenta al tener importe positivo y proveedor/persona identificable. Se reutiliza el proveedor por nombre/empresa (sin distinguir mayúsculas) o se crea con el nombre registrado; no se inventan otros datos. Nombres ambiguos bloquean el guardado.

`source_cost_id` / `source_labor_id` únicos identifican el costo. Los triggers operan en la misma transacción y sincronizan importe/proyecto/concepto, conservando `paid`. Las cuentas manuales coincidentes por acreedor/proyecto/importe bloquean la creación para evitar duplicados y requieren revisar el vínculo. No se fusionan automáticamente registros históricos.

Las cuentas vinculadas permiten modificar pagado, vencimiento y notas desde Proveedores. Sus datos de costo se editan desde el origen. No se permite reducir un costo por debajo de lo pagado, eliminar un costo con pagos, eliminar una cuenta vinculada directamente ni eliminar su proveedor. Eliminar un costo sin pagos elimina su cuenta.

No cambia el cálculo de rentabilidad: la cuenta por pagar no añade otro costo. Los registros anteriores conservan `payable_auto=false`; no se infieren deudas de costos históricos. Única activación histórica de esta intervención: FABRICIO SORIANO, costo 700, confirmado por la usuaria como pendiente completo, vinculado con pagado 0.

El campo Valor pagado conserva el comportamiento acumulado existente. No se creó un historial de fechas de abonos. Los costos sin acreedor no generan una cuenta hasta que se complete ese dato. Los costos anteriores no vinculados requieren confirmar su deuda antes de habilitarles automatización.

Verificación: pruebas SQL dentro de transacción revertida con rol authenticated, creación, actualización conservando abonos, unicidad, protecciones, exclusión histórica y aislamiento de cuentas. 102 pruebas automatizadas, TypeScript y build correctos.
