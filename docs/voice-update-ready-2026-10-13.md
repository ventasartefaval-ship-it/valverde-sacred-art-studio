# Comandos de voz: actualizacion preparada para revision

13 octubre 2026. No publicada, sin push ni migraciones nuevas en produccion.

## Incluido

| Comando | Ejemplo | Confirmacion y estado |
|---|---|---|
| Consultas | Resumen de proyectos; cuentas por pagar; comisiones; fotos; documentos; prestamos; ventas | Conservadas e integradas con el codigo reciente de Lovable. Inventario completo: voice-command-audit-2026-10-13.md. |
| Costo de produccion | Registra un costo de 80 dolares por resina para San Sebastian | Reutiliza ficha de costos existente. No acredita pago. |
| Mano de obra | Registra mano de obra de 80 dolares a Tulio por lijado de San Sebastian | Reutiliza ficha de mano de obra existente. |
| Gasto operativo | Registra un gasto operativo de 25 dolares en transporte | Categoria y revision obligatorias. |
| Pago a proveedor | Registra un pago de 85 dolares al proveedor Tulio hoy en efectivo | Salida. Elegir proyecto y cuenta exactos; revisar; confirmar. Backend nuevo pendiente de activacion. |
| Cobro de cliente | Registra un cobro de 85 dolares del cliente hoy en efectivo | Entrada. Elegir proyecto; revisar; confirmar. Backend nuevo pendiente. |
| Abono ambiguo | Registra un abono de 85 | Exige elegir entrada o salida. No se presupone ingreso. |
| Cliente | Crea un cliente Padre Juan de la parroquia San Jose | Revisar ficha y confirmar; backend nuevo pendiente. |
| Proyecto | Crea un proyecto San Jose para [cliente existente], precio 1500, inicio 2026-10-13, entrega 2026-11-13 | Abre formulario de Proyectos. Revisar y Confirmar y crear proyecto. |
| Venta cerrada | Registra una venta de un oleo por 1500 al senor Jose Perez con anticipo de 750 | Reutiliza SalesCommandDialog y register_confirmed_sale. Total, anticipo y saldo separados; cuenta administradora y confirmacion. |
| Meta mensual | Mi meta de ventas es $5000 para octubre de 2026; Establece la meta de noviembre de 2026 en $6000 | Selector de mes/ano y monto. Revision y confirmacion. Una meta mensual por operacion; dos meses o dos importes requieren precisar. |

Los ejemplos son formatos, no instrucciones para registrar movimientos reales. No se guardaron ventas ni metas reales. Las respuestas son escritas; el dictado llena texto mediante el navegador y requiere pulsar Enviar. No se ha certificado el microfono de un celular fisico.

## Correcciones

- Conservados flujos recientes de costos, ventas, metas, prestamos, comisiones, entregas y documentos de Lovable. Integracion con proyectos por voz, sin reconstruir ventas.
- Pago/abono a proveedor ya no se interpreta automaticamente como ingreso. La ficha muestra sentido del dinero y permite corregirlo.
- Comprobacion real de disponibilidad del backend antes del boton de guardado. Una bandera en true no basta.
- Confirmacion exige un recibo persistido del comando. Los reintentos usan el mismo identificador.
- SQL impide pagos de igual cuenta/fecha/importe incluso si cambia la nota o fueron registrados antes de esta funcion; igual control para cobros. Pagos legitimos identicos requieren revision manual.
- Metas no toman el ano como importe ni eligen arbitrariamente entre octubre y noviembre. No cifra concreta: campo vacio.

## Validacion

Pasaron 57 casos aislados de comandos, finanzas, documentos, comisiones y entregas; 16 casos de integracion de proyectos, estados y ventas; pruebas dirigidas posteriores de ventas/metas (3 finales). Hay solapamiento entre ejecuciones: no sumar como casos unicos. TypeScript final sin errores; git diff --check sin errores. Compilacion Vite/Nitro satisfactoria; ultimas guardas de metas comprobadas con pruebas y tipos. No hubo prueba de microfono, celular fisico ni guardado desde web publicada.

## Para la actualizacion conjunta posterior

El frontend y la migracion 0027_confirmed_voice_commands.sql se deben publicar juntos, aplicando primero solo la migracion pendiente tras revisar estado real. No aplicar nuevamente migraciones ya existentes. La migracion nueva crea confirm_voice_command, voice_command_receipts y voice_command_status. Se probo en PGlite aislado; no se aplico en Supabase real. Sin ella, pagos/cobros/clientes muestran bloqueo y permiten preparar la ficha.

Se reconciliaron copias locales de migraciones con nombres remotos para no aplicar dos veces lo mismo: proyecto 0023 sustituye copia 0017; permisos 0016 independiente sustituye copia anterior; comandos nuevos usan 0027 en vez de 0025 (ocupado por email comercial remoto). No se reescribio historia Git. La referencia local defectuosa main 2 impidio fetch; se leyo el remoto desde clon temporal sin repararla.

## Pago real ya completado: NO repetir

Tulio, Moldes COM-2026-0005, proyecto ESCULTURAS DE SAN SEBASTIAN PRO-2026-0004. USD85 efectivo, 2026-10-13. Movimiento c257f111-b32f-42a2-9729-db33501ad0b4 verificado en base real. Pagado USD285; pendiente USD215 de total USD500. Se registro con conexion SQL autorizada, no mediante voz.

## Ubicacion

Worktree administrado: /Users/clarajaime/.codex/worktrees/voice-command-update/valverde-sacred-art-studio. El trabajo local original se conservo como referencia. Cambios sin commit/push, preparados para revision y una publicacion posterior conjunta.
