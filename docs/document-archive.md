# Documentos / Asistente Documental Valverde

## Estado de entrega

Pantalla `/documentos` integrada en el menú. Lectura local de PDF, DOCX e imágenes (OCR), clasificación por reglas, vínculos únicos detectados automáticamente, revisión editable y guardado con archivo y título. Buscador de nombre/archivo/metadatos y filtros por categoría, cliente, proyecto, persona, proveedor, fecha, tipo y expediente. Formularios de expediente de contratación pública/persona. Referencias de factura con adjunto opcional. Sin altas automáticas en clientes, proyectos, proveedores o personal.

**Migración 0015 autorizada y aplicada el 2026-10-03.** Tablas, RLS y bucket privado verificados. Inserción autenticada sin campos opcionales y protección de documentos sensibles verificadas en una transacción revertida, sin registros de prueba persistentes.

## Almacenamiento y estructura propuesta

- Supabase Storage, bucket privado `sacrum-documents`, ruta `<usuario>/<UUID>.<extensión>`. Se conserva el archivo original completo, sin base64 en tablas.
- `public.documents`: título, nombre/path/MIME/tamaño, categoría, tipo, fecha, valor, vínculos a clientes/proyectos/proveedores, persona por nombre (la app no tiene tabla independiente de trabajadores), expediente, privacidad, consentimiento IA, metadatos confirmados y marcas temporales.
- `public.document_dossiers`: expediente, categoría, persona, vínculos y ficha de contrato (institución, proceso, número, monto, fecha, objeto, plazo, estado, responsable).
- RLS por propietario, verificación de propiedad de vínculos y bucket privado. Normal y Privado son ambos privados respecto a otras cuentas; Normal solo permite autorizar una futura incorporación a IA.
- Los documentos de identidad, laborales, bancarios y categorías oficiales sensibles se fuerzan a Privado / IA No. Los nuevos documentos no sensibles empiezan en Normal / IA Sí. Los sensibles permanecen Privado / IA No. La privacidad del expediente se propaga a sus documentos.
- Archivar quita del listado y bloquea nuevas descargas; conserva el objeto físico. Los enlaces firmados ya emitidos duran hasta cinco minutos.
- Si falla la creación de metadatos tras subir el archivo se intenta limpiar el objeto. Un fallo simultáneo de red puede dejar un objeto huérfano privado; requerirá limpieza administrativa futura.

## Lectura automática y límites

No se conectó IA generativa externa. PDF.js y Mammoth extraen texto; Tesseract reconoce imágenes. Reglas conservadoras proponen clasificación y campos explícitamente rotulados. Los datos ambiguos no se completan. La ficha permite corregir todo antes de guardar.

PDF: máximo 20 páginas de texto, hasta 5 páginas escaneadas con OCR; 60.000 caracteres de análisis. El archivo completo se conserva. Máximo por archivo: 20 MB. DOCX admite lectura; DOC antiguo solo archivo/manual (convertir a DOCX/PDF para extracción). PNG/JPEG/WebP admiten OCR; XML solo como factura de referencia. El análisis tiene cancelación y un límite de 120 segundos, sujeto a finalización del lector en curso.

Los archivos no se envían a OpenAI ni a servicios de OCR. El OCR descarga inicialmente el modelo público de español desde el servidor de idiomas de Tesseract; el reconocimiento corre en el dispositivo. Workers/código PDF y núcleo OCR se sirven desde la app. `scripts/document-assets.mjs` prepara sus recursos al ejecutar los scripts dev/build. Esta versión añade `pnpm-lock.yaml`; instalar con pnpm para reproducir las dependencias.

## Biblioteca IA posterior

`use_in_ai` y `indexing_status=not_indexed` dejan explícito que autorización e indexación son cosas distintas. `indexableAttributes` prepara tipo, categoría, proyecto, cliente, persona, obra y fecha, pero no realiza llamadas.

Para conectar: configurar una credencial OpenAI exclusivamente en servidor, crear vector stores aislados por cuenta, implementar la carga/indexación solo con consentimiento y documentos no privados, permisos de recuperación, retiro de índices al revocar consentimiento y citas al documento. Mantener aparte la validación de conocimientos de Cerebro Valverde. No confundir revisión documental con validación técnica de conocimiento.

Referencia oficial: https://developers.openai.com/api/docs/guides/tools-file-search (File Search, vector stores y filtros de atributos).

## Archivos

- `src/routes/documentos.tsx`, `src/components/documents/DocumentWorkspace.tsx`: pantalla y revisión.
- `src/lib/documents/model.ts`: tipos, validación, privacidad, búsqueda e interfaz de atributos.
- `src/lib/documents/extract.ts`, `analyze.ts`: lectura y sugerencias.
- `src/lib/documents/repo.ts`: operaciones de almacenamiento y metadatos, independientes del store operativo.
- `drizzle/migrations/0015_document_archive.sql`: estructura aplicada, sin modificar tablas operativas.
- `scripts/document-assets.mjs`, `package.json`, `pnpm-lock.yaml`, `.gitignore`: lectores y recursos.
- `src/components/AppShell.tsx`, `src/routeTree.gen.ts`: enlace y ruta.
- `tests/documents.test.mjs`: extracción, privacidad, archivos, búsqueda y fallo de persistencia simulado.

Actualización del formulario: campos principales reducidos a título, tipo, fecha y cliente; resto colapsado en Información adicional. Sin casilla obligatoria de revisión ni bloqueo por errores del listado. El OCR es auxiliar, no se persiste como conocimiento.

Verificación previa: lectura en navegador de PDF/DOCX/PNG de prueba (fecha 02/10/2026, valor 1950), sin guardarlos. TypeScript y build correctos. Pruebas de persistencia simuladas; verificación real de guardado/RLS pendiente de autorizar migración. No publicado.

Estado actual: formulario simplificado publicado. Migración aplicada sin cambios en los conteos de clientes (10), proyectos (7), costos (19) ni cuentas por pagar (6).
