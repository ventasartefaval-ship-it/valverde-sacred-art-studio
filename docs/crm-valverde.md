# CRM de Valverde Sacrum

Primera versión preparada el 1 de noviembre de 2026. Implementación local probada; no incorporada todavía al repositorio conectado, no publicada y sin aplicar la migración a producción.

## Uso

Cada oportunidad guarda un contacto, obra, acabado, importe previsto, origen, anuncio o referencia, prioridad y próximo paso con fecha. Un contacto puede tener varias oportunidades para obras diferentes. Se puede vincular a una ficha de cliente existente o empezar sin crear otra ficha.

Las etapas son Consulta, Interesado, Cotización enviada, Reserva con abono, Venta confirmada y No concretado. Las consultas con precio no cuentan como ventas. La reserva necesita importe, fecha y confirmación del anticipo; una venta requiere precio, fecha de aceptación y confirmación del pedido. Las ventas se agrupan por mes de aceptación, no por fecha de consulta. Los importes desconocidos permanecen visibles como por definir.

La pantalla permite buscar por nombre, teléfono, obra o anuncio, ver seguimientos de hoy y vencidos, filtrar etapas, alternar tarjetas y tablero, registrar conversaciones y consultar el historial. Archivar conserva datos e historial, permite restaurar y no elimina las ventas históricas.

El dictado llena las notas de la oportunidad para revisar y guardar. No crea oportunidades al escuchar. La disponibilidad del micrófono depende del navegador; el micrófono real del celular aún no está verificado.

WhatsApp abre una conversación con un mensaje preparado para revisión. No importa mensajes de Instagram/WhatsApp ni envía respuestas automáticamente. No hay avisos con la aplicación cerrada ni consumo de IA para este CRM. Los abonos son referencias comerciales: registrar uno aquí no crea otro pago y los cobros oficiales siguen en Proyectos. El CRM no convierte automáticamente cotizaciones, proyectos o notas de metas en oportunidades.

## Protección y guardado

Las tres tablas nuevas tienen RLS de lectura por propietario. Solo una función estrecha puede escribir desde la sesión autenticada; verifica el dueño y cualquier cliente vinculado. El guardado de oportunidad, historial y comprobante de operación es atómico. Una clave de operación evita duplicados y una versión evita sobrescribir cambios de otro dispositivo. Ante respuesta incierta se consulta la misma operación; no se repite una escritura automáticamente. La ficha permanece disponible mientras no se pueda confirmar.

La migración `docs/pending-migrations/0038_crm_sales.sql` es exclusivamente de revisión. Se ejecuta una sola vez como transacción independiente después de la aprobación, nunca a través del historial antiguo de Drizzle. Si falla, la transacción revierte. No modifica clientes, cotizaciones, proyectos ni pagos y no migra registros existentes.

## Validación

21 pruebas automáticas aprobadas: estados, importes y fechas; totales mensuales; paginación sin duplicados al llegar otra oportunidad; guardado incierto; dictado; y PostgreSQL aislado con roles, RLS, versiones, reintentos, archivo/restauración y conservación de clientes y pagos.

TypeScript estricto y ESLint del código del CRM y navegación aprobados. La compilación completa de cliente y servidor pasó. El componente de voz reutilizado ya existe en el borrador remoto y tiene avisos de formato/fast refresh anteriores; no se cambia al incorporar el parche.

Se probó la interfaz real con datos ficticios: crear consulta, reservar con anticipo, registrar conversación, cerrar venta, consultar historial, archivar y restaurar conservando el total de ventas. La demostración no escribe en producción ni envía mensajes. Se revisó la adaptación del componente a un contexto de 390 píxeles; no sustituye la prueba física del celular.

Resultados completos en el paquete de entrega. No se han validado todavía el RPC desplegado en el servidor real ni la sesión de producción, porque la migración está pendiente de aprobación.

## Incorporación pendiente

Repositorio conectado: ventasartefaval-ship-it/valverde-sacred-art-studio. Fuente publicada usada como base: b64734f7994c9af60ddd30983929043f016d491d. Último borrador remoto revisado: 91f189b15b2d79898df8b3da1f2ced63352b1b1a. Conservar los cambios de notas/lluvia de ideas del borrador y cualquier trabajo posterior.

1. Recuperar el acceso de escritura al repositorio y crear una rama `codex/crm-valverde` desde su HEAD real. El conector figura instalado y habilitado, pero sus herramientas devolvieron Unknown tool; el CLI no tiene credenciales y la alternativa de control de Safari no respondió. No es necesario volver a instalar GitHub sin diagnosticar esa conexión.
2. Aplicar el parche CRM, revisando conflictos en AppShell y regenerando routeTree si el borrador tiene rutas nuevas. No subir la historia raíz de la copia reconstruida ni reemplazar el repositorio completo. `VoiceInput.tsx` se usó exactamente desde el borrador remoto 91f189b y no forma parte del parche.
3. Repetir pruebas y compilación sobre el HEAD real. No copiar el lockfile resuelto localmente: la base publicada ya tenía @lovable.dev/vite-tanstack-config 2.26.5 en package.json y 2.25.3 en pnpm-lock. El CRM no agrega dependencias de producción; revisar el desajuste existente por separado.
4. Mostrar esta entrega a la propietaria y obtener su aprobación antes de ejecutar la migración o publicar, según su instrucción previa. Comprobar primero el esquema real de clients y que los nombres crm_* no estén ocupados. No reejecutar el historial de migraciones antiguo.
5. Después de la aprobación, activar almacenamiento, comprobar con una sesión autorizada la pantalla sin crear datos falsos y publicar. Mostrar el enlace de /crm únicamente cuando esté comprobado en la aplicación publicada.

## Ejecutar pruebas

Con Node 22 o posterior y dependencias de desarrollo instaladas:

```sh
node --test tests/crm.test.mjs tests/crm-dictation.test.mjs
```

La prueba de PostgreSQL requiere @electric-sql/pglite 0.5.14 como dependencia temporal de pruebas; también acepta `PGLITE_TEST_MODULE` con una URL file: absoluta de una instalación aislada. No necesita una base de producción ni variables secretas.

```sh
node --test tests/crm-database.test.mjs
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js src/lib/crm src/components/crm src/routes/crm.tsx src/components/AppShell.tsx
pnpm run build
```
