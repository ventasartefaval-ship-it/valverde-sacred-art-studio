# Tres comandos de voz — preparado localmente, sin publicar

Se reutilizan VoiceInput (SpeechRecognition/webkitSpeechRecognition, español Ecuador y alternativa de teclado), ValverdeChat, Store, Clientes, Gastos, cobros del proyecto y la función existente de pagos a proveedores. No se cambian consultas financieras ni diseño general.

El dictado sigue completando el campo existente. Al enviarlo se prepara una ficha para pago a proveedor, ingreso/abono o cliente; «registrar gasto» también prepara la ficha de costo. La persona revisa y elige los identificadores reales de proyecto/cuenta, fecha, método y concepto; no se inventan coincidencias. Los importes expresados en palabras y datos ambiguos requieren completarse manualmente. La intención «gasto» no se confunde con un pago.

**Guardado deshabilitado por el límite de pruebas.** Las propuestas pueden prepararse y revisarse, pero el botón final queda deshabilitado y el SQL también rechaza escrituras. No activar todavía. La migración 0025 NO se ha aplicado a producción. Exige las migraciones existentes hasta 0024, incluida la función de pagos a proveedores.

La migración preparada añade comprobación de confirmación, propiedad, saldos, cuentas canceladas, duplicados de cliente, repetición de solicitudes e historial de confirmaciones. Reutiliza los movimientos existentes: pagar una cuenta no crea un segundo costo. Clientes existentes con nombre normalizado o institución coincidente requieren revisión manual. Anticipos históricos sin movimientos desglosados bloquean nuevos cobros para no alterar el saldo.

## Límite consumido: 10 comprobaciones

1–6: seis casos dirigidos; bloqueados por faltar auth.users en el fixture PostgreSQL aislado. No tocaron la base real.
7: TypeScript del conjunto integrado con la versión publicada: correcto.
8–10: escenarios de cobro, pago y cliente, con confirmación/idempotencia; fallaron por una referencia de variable SQL. Se corrigió la referencia mediante una etiqueta explícita del bloque, pero NO se repitieron al agotar el límite. El guardado permanece deshabilitado porque la corrección no quedó verificada.

No se ejecutaron baterías completas ni pruebas adicionales. Antes de activar: verificar el SQL corregido en datos ficticios y comprobar el micrófono/confirmación en iPhone con un nuevo presupuesto de pruebas autorizado.

## Conexiones y costos

Ya existe una integración semántica de documentos de OpenAI en servidor, con autenticación y activación por configuración; no se modificó ni activó. Estos comandos preparados utilizan interpretación local y no requieren OpenAI ni un servicio de transcripción de pago. No se consultaron claves ni se cambiaron servicios o configuración de facturación. Las capacidades de dictado dependen del navegador; no se certificó un iPhone físico.

## Continuación autorizada — 11 octubre 2026
Las cuatro verificaciones pendientes de guardado (gasto, abono, pago de proveedor y cliente) pasaron en PGlite aislado después de corregir la fixture de usuarios y la etiqueta PL/pgSQL. Incluyen reintentos, duplicados, confirmación y aislamiento entre usuarios. Guardado habilitado en código, incluida la rama de gastos. Migración 0025 pendiente de autorización de publicación; no aplicada a producción.

Vista temporal de prueba: /private/tmp/valverde-voice-preview, puerto 5180, con componentes existentes y base ficticia en memoria. Sin conexión a Supabase real. Para iPhone se requiere la misma Wi-Fi y mantener la computadora activa; en HTTP usar dictado del teclado si el navegador no habilita el micrófono. No se ha verificado un iPhone físico.

Quinta comprobación adicional: vista aislada abre en navegador y muestra controles y contadores. Total: 5 comprobaciones adicionales, todas satisfactorias. URL Wi-Fi: http://192.168.1.10:5180/.

## Crear proyecto por voz (sin publicación)
Se reutiliza el diálogo completo de Proyectos y saveProject. Desde Valverde IA se prepara un borrador en sessionStorage y se abre /proyectos?voz=1. Reconoce nombre, cliente existente único (por ID), tipo de trabajo, producción propia, precio numérico y fechas ISO explícitas. Conserva la instrucción en notas. Faltantes y ambigüedades quedan para revisión; no se inventan fechas. Requiere «Confirmar y crear proyecto», impide doble clic y detecta nombre/cliente duplicados en los datos cargados. Esta detección no garantiza exclusión entre dos dispositivos simultáneos.

Validación: seis pruebas unitarias específicas satisfactorias. Primera comprobación TypeScript detectó accesos posiblemente indefinidos; corregidos y segunda comprobación ejecutada. No se realizaron escrituras reales. El servidor aislado del puerto 5180 todavía contiene la interfaz de los tres comandos anteriores; no representa la ruta completa de Proyectos ni valida el nuevo flujo móvil. No se publicó ni se ejecutó migración de producción.


## Actualizacion preparada - 13 octubre 2026

Integrada en worktree con el commit remoto 80e80b24fd1cdf9989995c0b64642cb4fd69b22f y los cambios locales previos. No publicada ni aplicada a produccion. Conserva costos, ventas, metas, prestamos y consultas remotos. Pagos/cobros/clientes usan revision explicita, eleccion de sentido y comprobacion de disponibilidad del servicio; el exito exige recibo persistido.

La migracion pendiente ahora es 0027_confirmed_voice_commands.sql, sin colisionar con 0025_commercial_places_email.sql remota. 0023_project_management.sql remota reemplaza la copia local identica 0017_project_management.sql; 0016_independent_document_permissions.sql reemplaza la copia local anterior de permisos. No aplicar ambas copias. Al publicar, comprobar las migraciones ya aplicadas y ejecutar solamente las pendientes una vez, antes del frontend.

Abono ambiguo pide entrada/salida. El parser reconoce contexto de proveedor y nombres existentes, efectivo y fechas ISO/hoy/ayer explicitas. Otros casos quedan para revision. Proyectos y cuentas se eligen por ID. Backend rechaza pagos de igual cuenta/fecha/importe aunque cambie nota, incluidos pagos previos a estos comandos; aplica control equivalente a cobros. Dos pagos legitimos iguales requieren revision en el modulo.

Informe anterior: voice-command-audit-2026-10-13.md. Sus estados describen el momento anterior a esta actualizacion. Pago real a Tulio USD85 ya registrado; no repetir en pruebas. Validacion aislada PGlite; no hubo mas escrituras reales. No se certifico microfono/iPhone ni despliegue.


### Ventas y metas mensuales
Reutilizado SalesCommandDialog y register_confirmed_sale. Ventas mantienen total separado del anticipo/cobro; no se reconstruyo este flujo. Los comandos de venta requieren un verbo junto a venta para evitar confundir pagos/gastos que la mencionen. Se conserva la interpretacion de importes dictados existente.

Metas: reconoce Mi meta de ventas es $5000 para octubre de 2026 y Establece la meta de noviembre de 2026 en $6000. La ficha muestra selector de mes/ano y monto, fechas alternativas para periodo personalizado, revision y Confirmar y guardar. Si no hay importe concreto queda vacio; si aparecen dos importes no elige uno. No se guardo ninguna meta ni venta real en esta actualizacion.

## Notas y pendientes desde Valverde IA

Órdenes reconocidas al inicio del mensaje: «registra en notas y pendientes: …», «registra/guarda una nota: …», «registra un pendiente: …». El dictado solo llena el cuadro de texto; nada se guarda hasta pulsar Enviar, y enviar la orden autoriza ese guardado. «En notas y pendientes» crea una Nota; solo «un pendiente» crea Pendiente. El contenido se conserva literal (nombres, teléfonos, cifras, saltos de línea, listas) y el título es la primera línea abreviada. No se asignan fechas ni recordatorios. Se reconoce antes que pagos, clientes, ventas, proyectos, costos y préstamos: «Registra en notas y pendientes: pagar 40 dólares a Marco» crea solo un apunte. Sin contenido se pide el dato y no se crea nada. El éxito se muestra solo tras leer la nota guardada, con enlace a /notas; si falla, el texto queda en el cuadro, no se reintenta solo y al reenviarlo se reutiliza el mismo identificador para no duplicar. Es local: no llama a OpenAI ni consume la reserva mensual de IA.


## Notas: dictado, adjuntos y papelera — preparado el 26 de octubre de 2026

Esta ampliación está validada en una copia local, sin publicar. En Valverde IA, dictar «Registra en notas y pendientes: …» o «Registra un pendiente: …», revisar y pulsar Enviar guarda una nota real; no llama a OpenAI. Se conservan listas y cifras, y los reintentos inciertos mantienen su identificador por cuenta en esta pestaña aunque se navegue. No registra un pago cuando ese texto forma parte de una nota.

En Notas y pendientes también se puede crear o editar una nota usando Hablar. El audio se convierte en texto; no se guarda una grabación. El dictado del teclado sigue siendo alternativa cuando el navegador no ofrece reconocimiento. Guardar confirma el contenido.

Después de guardar, abrir la página de la nota permite adjuntar fotos o archivos privados de hasta 20 MB: JPEG, PNG, WebP, HEIC/HEIF compatible con el dispositivo, PDF, Word, Excel, TXT y CSV. Las imágenes reutilizan la preparación existente para optimizar y eliminar metadatos EXIF/GPS. Los documentos se descargan con enlaces temporales y no se envían a IA. La huella del archivo evita duplicados. No hay eliminación física de adjuntos.

Eliminar nota requiere confirmación y la mueve a Papelera. Restaurar conserva el texto, estado, fechas y adjuntos. Archivar conserva su función independiente. No hay purga ni borrado automático. Las notas se muestran como páginas desplegables para evitar tablas recortadas en el celular.

### Incorporación en el proyecto remoto — 27 de octubre de 2026

Código incorporado conservando el estado remoto; no se aplicó el cambio de dependencias del parche, ni se alteró el almacenamiento generado de autenticación. Se prepararon 0033 y 0034; 0034 usa el bucket privado creado mediante Storage API (20 MB), no SQL sobre buckets. Las políticas existentes de notas conservan lectura propia incluso en papelera.

Bloqueo real: el aplicador intenta ejecutar primero 0002_valverde_knowledge, pero esa tabla ya existe. La operación se revirtió: deleted_at y work_note_attachments NO existen todavía. No se comentaron migraciones antiguas ni se cambió el diario para preservar trabajo ajeno. El bucket privado existe sin archivos. Las cuatro notas existentes se conservaron. La lectura mantiene compatibilidad con el esquema anterior; papelera y adjuntos informan que requieren la actualización. Debe resolverse el historial antes de aplicar 0033/0034 y publicar.

Validación: 29 pruebas aprobadas, sin omitidas, incluyendo PostgreSQL PGlite aislado, RLS entre cuentas, papelera, adjuntos persistentes y compatibilidad de lectura durante la actualización. Compilación automática: build OK. No se ejecutó una compilación/typecheck manual adicional porque la plataforma los administra. Interfaz comprobada en 1280×1800 y 390×844 con sesión autenticada y respuestas ficticias interceptadas: página desplegable, editor, alternativa sin voz, cancelación de eliminación y filtro Papelera, sin escrituras reales ni desbordamiento horizontal. No se verificó guardado real de adjuntos/notas nuevas en producción; el esquema lo bloquea. Micrófono real/iPhone pendiente. Los documentos no se analizan como seguros frente a malware y no se envían a IA; una subida incierta puede retener un archivo sin metadatos para evitar borrar un adjunto confirmado.
