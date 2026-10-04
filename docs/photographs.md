# Fotografías de Sacrum Manager

## Estructura

- `src/components/photos/PhotoGallery.tsx`: una galería para Cotizador, Proyectos, Órdenes de trabajo, Moldes, Fichas técnicas, Modelos y obras e Inventario. Cámara (`capture="environment"`), galería múltiple, miniaturas, ampliación, edición de descripción/categoría/fecha, principal y confirmación al eliminar.
- `src/lib/photos/model.ts`: tipos, categorías y validación de archivos.
- `src/lib/photos/image.ts`: decodificación y optimización a JPEG, máximo 2400 px; elimina metadatos EXIF. Entrada máxima 20 MB. HEIC/HEIF depende del decodificador del dispositivo; mensaje explícito para exportar a JPEG si no se puede leer.
- `src/lib/photos/repo.ts`: carga a Supabase Storage, metadatos y URLs firmadas de una hora. Actualización de URLs al enfocar la ventana o a los 50 minutos. No se almacena base64 ni archivos en las tablas operativas.
- `drizzle/migrations/0012_photographs.sql`: bucket privado `work-photos`, tabla `work_photos`, permisos por propietario, principal única por galería y funciones de transferencia.

## Uso y conservación

Guardar primero el registro. Abrir su detalle y pulsar Agregar fotos o Tomar foto. En cotizaciones guardadas, también se encuentra dentro de Editar. Órdenes de trabajo consulta la galería del proyecto; no crea otra copia.

La conversión de cotización copia las referencias y los metadatos al proyecto dentro de la misma transacción. No duplica archivos. Las fotos agregadas posteriormente a una cotización convertida también se vinculan al proyecto. Las descripciones y las principales se pueden modificar independientemente después de convertir.

Eliminar confirma la acción y quita la foto solo de esa galería. El archivo se borra de Storage únicamente cuando no quedan referencias activas. Si hay fallo de limpieza, puede quedar un objeto privado sin uso (no un enlace visible roto); su purga administrativa queda pendiente. Borrar un registro padre no purga automáticamente sus archivos. No se alteran enlaces/imágenes antiguas ni el módulo existente de documentos.

## Verificaciones

- `node --test tests/*.test.mjs`
- `node node_modules/typescript/bin/tsc --noEmit`
- `node node_modules/vite/bin/vite.js build`
- `tests/photos-conversion.sql`: prueba de conversión real, principal, descripción, borrado independiente y fotos posteriores. Termina con ROLLBACK, sin datos de prueba persistentes.
- Se comprobó con rol authenticated que otro propietario no lee ni inserta metadatos ajenos.

## Prueba manual móvil pendiente

Tras fallos del navegador integrado, la vista previa del build abrió correctamente en el puerto 5180, pero requiere iniciar sesión. La carga desde la interfaz y la captura física no se han certificado en iPhone/Android. Las 93 pruebas automatizadas, TypeScript y build pasaron.

1. Abrir una cotización guardada en Safari iPhone y Chrome Android.
2. Agregar dos JPEG/PNG desde galería; comprobar miniaturas y persistencia tras recargar.
3. Tomar foto con cámara tras conceder el permiso del dispositivo.
4. Ampliar, editar descripción y fecha, marcar principal.
5. Convertir una cotización de prueba aceptada y verificar en Proyecto y Órdenes de trabajo.
6. Cancelar eliminación; luego confirmar una foto de prueba, comprobando que la referencia en cotización se mantiene.
7. Probar PDF, foto vacía, archivo demasiado grande y HEIC sin decodificación: error legible, sin carga de documentos.
