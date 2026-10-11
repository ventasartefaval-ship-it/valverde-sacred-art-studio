# Reconciliación para publicar ventas por voz

Autorización: el usuario pidió actualizar el celular y confirmó integrar ambas versiones conservando módulos y publicar.

## Historia y conservación
- Se integró con merge normal el estado remoto 74f0d63 (mejoras de proyectos, producción, documentos, inventario, aprobación de bocetos y WhatsApp). No se seleccionó una versión local vieja para esos archivos.
- El cambio posterior d1be804 eliminó módulos y volvió a cálculos previos de comisiones. Estas regresiones no se incorporan: se conservan Cerebro, Documentos, Ventas, préstamos, fotos, comisiones sobre utilidad y fechas prometidas.
- Se incorporan desde el remoto vigente CostDraftCard y cost-intent; el nuevo chat consume ambos y usa las funciones actuales de guardado confirmado, verificando el registro. Se conserva diferenciación production/operating y no se reemplaza el store financiero por su versión antigua.
- Se conserva el ajuste remoto de almacenamiento de autenticación de vista previa.
- Se conservan dependencias de documentos y el runtime que pasó compilación; no se incorpora la eliminación de PDF/OCR.
- El merge de reconocimiento de historia tiene ambos padres. No hay force-push, reset remoto, rebase ni eliminación de commits publicados. El push es fast-forward desde el remoto actual.

## Evidencia
- TypeScript y build de la versión integrada pasaron.
- Las tablas project_sketches y artwork_stock requeridas por las mejoras remotas existen. También existen las tablas de ventas y metas y el RPC ya fue probado con transacción revertida antes de aplicarlo.
- El formulario de ventas local se verificó con la frase exacta del usuario y autollenó obra 2000 y anticipo 1000, sin guardar.
- Todos los archivos del estado remoto funcional 74f0d63 siguen presentes (ver auditoría de rutas/archivos); el cambio de UI agrega ventas y conserva las rutas publicadas.
- Esta publicación no ejecuta migraciones, modifica importes ni elimina datos de producción.

Limitación: compilación y auditoría de conservación no equivalen a prueba exhaustiva de todas las operaciones. El historial Git completo permite publicar de nuevo una versión anterior si se detecta una regresión.
