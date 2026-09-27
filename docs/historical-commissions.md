# Comisiones históricas

En **Vendedores y Comisiones → Registrar comisión pendiente** se registra un saldo histórico ya generado que aún no figure como comisión automática.

Campos: vendedor obligatorio, cliente y proyecto opcionales, referencias libres para clientes/obras externos, fecha de generación, importe generado, abonos previos y observaciones. El saldo se calcula y no se edita manualmente. No se crean clientes, proyectos, cobros ni pagos ficticios para importar una deuda.

El botón existente **Pagar comisión** selecciona una obligación concreta del vendedor: una obra actual o una comisión histórica. Permite pagos parciales, rechaza importes superiores al saldo y marca Pagada únicamente al quedar en cero (con precisión de centavos). Eliminar un pago registrado restaura el saldo correspondiente. Una obra ya generadora de comisión automática para el mismo vendedor no puede importarse nuevamente como histórica; se paga desde su registro actual.

Los abonos previos constituyen un importe inicial, sin fecha de pago inventada. Se incluyen una vez en el total pagado y se excluyen del flujo de caja por período. Los pagos realizados desde el botón sí se incluyen en caja con su fecha. Los importes compartidos por vendedor, Inicio, Flujo de Caja y Valverde IA proceden de los mismos helpers de cuentas de comisión. La comisión de una obra actual sigue generándose solamente sobre sus cobros; no se altera su precio ni su rentabilidad con referencias históricas.

## Persistencia

La migración `0004_historical_commissions.sql`, aplicada en el proyecto conectado, crea `historical_commissions` y añade `historical_commission_id` a `commission_payments`. El proyecto de referencia permanece en el registro histórico; el pago apunta exclusivamente a una obra actual o a un histórico, nunca a ambos. El saldo y el estado se derivan; no se almacenan copias susceptibles de desincronizarse.

Las funciones de registro devuelven confirmación del servidor antes de actualizar la interfaz y son idempotentes por UUID. Los límites de pago también se comprueban en base de datos bajo bloqueo, incluidos pagos desde otras sesiones. RLS aísla los registros por propietario y se validan las referencias. Los históricos son saldos iniciales inmutables en esta versión; no pueden eliminarse indirectamente al borrar un vendedor.

No se cargaron comisiones reales ni ejemplos. Las pruebas SQL se ejecutan en transacciones que se revierten; las pruebas visuales interceptan las solicitudes de base de datos en un navegador aislado.

## Comprobaciones

- Pruebas de cálculo: `tests/historical-commissions.test.mjs`.
- Abonos iniciales y flujo de caja sin doble conteo: `tests/commission-cashflow.test.mjs`.
- Registro, pagos parciales, sobrepagos, reintentos e aislamiento: `tests/historical-commissions.sql` (termina en ROLLBACK).
- Regresión del cotizador y del asistente: sus pruebas existentes.
- TypeScript, compilación y pruebas de escritorio/móvil.

La interfaz continúa local, sin publicar. El siguiente paso es validar el flujo con el usuario antes de cargar su cartera histórica.
