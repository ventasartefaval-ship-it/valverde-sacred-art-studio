# Estado y activación del asesor

La ruta `/agente-meta-ads` ofrece conversación temporal, organización de datos manuales, orientación local explícitamente identificada y simulación del impacto de un presupuesto. La lectura de campañas reales se ofrece en Conexión cuando se configura y autoriza Meta; no hay escritura de la cuenta Meta; aprobar una propuesta en esta versión no ejecuta cambios. Los contactos recibidos, con contacto validado y con interés confirmado son estados diferentes; no se marca automáticamente un formulario como verificado.

El servidor permite activar opcionalmente un asesor de IA para el propietario configurado. No hace llamadas al proveedor mientras falte algún requisito. No se guardan conversaciones en el proveedor (`store: false`). No hay reintentos automáticos. No se incluyen herramientas para modificar anuncios, facturación o presupuestos. El asesor puede adjuntar una lectura de métricas de Meta realizada por el servidor cuando el usuario solicita incluirlas. Las métricas no se aceptan desde el navegador como datos verificados.

Configuración privada, exclusivamente en el servidor:

- `META_ADS_AI_ENABLED=true`
- `META_ADS_OWNER_USER_ID`: propietario autorizado
- `OPENAI_API_KEY`: clave privada de API
- `META_ADS_MODEL=gpt-6.1-sol`: modelo autorizado para esta versión
- `META_ADS_MONTHLY_LIMIT_USD=5`: reserva mensual máxima de este agente; valores mayores a 5 no habilitan la IA

La búsqueda de pago permanece desactivada hasta disponer de su control de gasto. El asesor declara que no verifica novedades en vivo.

Estos valores no se configuran desde el navegador ni se incluyen en Git. La suscripción de Codex no demuestra que exista una cuenta de API configurada para la aplicación. Antes de activar, confirmar proveedor, modelo y límite de gasto con el usuario. La búsqueda requiere una prueba real y enlaces visibles; no se presenta como verificación continua. La configuración del alojamiento debe exponer los bindings privados al runtime del servidor.

La autorización de Meta quedó probada en producción. Se pueden seleccionar hasta dos cuentas autorizadas. Resultados de Meta consulta métricas agregadas por campaña para los últimos 7 o 30 días; conserva moneda, fechas y acciones por tipo. Los datos faltantes son nulos y la paginación se indica como lista parcial. La lista antigua de campañas muestra la cuenta principal. Siguen pendientes propuestas ejecutables, aprobación y registro de ejecución. La pantalla y el prompt no sustituyen esa integración. No se han creado campañas ni generado gasto publicitario con esta entrega.

## Control de gasto

La migración 0030 crea una reserva de gasto exclusivamente accesible por service_role. Antes de enviar cada consulta, el servidor reserva una cota conservadora basada en bytes UTF-8, margen de instrucciones y salida máxima de 900 tokens. Se admiten únicamente Sol estándar y un máximo de USD 5 al mes (mes de Ecuador). La reserva y el límite se comprueban de forma atómica en PostgreSQL, incluso con consultas simultáneas. Ante un fallo ambiguo no se libera la reserva ni se reintenta. Las reservas pueden agotar el límite antes del gasto real, por prudencia; no representan una factura del proveedor. No controlan impuestos, saldo prepago, recargas ni uso de la misma clave en otras aplicaciones. No se permite activar búsqueda web con este límite.

Precios de referencia verificados el 14 de octubre de 2026: https://developers.openai.com/api/docs/pricing. El cálculo de reserva debe revisarse si cambian los precios. La activación requiere configurar la clave privada, modelo, límite y habilitación en el alojamiento. Nunca se copia una clave al chat ni a Git.
