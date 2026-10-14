# Estado y activación del asesor

La ruta `/agente-meta-ads` ofrece conversación temporal, organización de datos manuales, orientación local explícitamente identificada y simulación del impacto de un presupuesto. La lectura de campañas reales se ofrece en Conexión cuando se configura y autoriza Meta; no hay escritura de la cuenta Meta; aprobar una propuesta en esta versión no ejecuta cambios. Los contactos recibidos, con contacto validado y con interés confirmado son estados diferentes; no se marca automáticamente un formulario como verificado.

El servidor permite activar opcionalmente un asesor de IA para el propietario configurado. No hace llamadas al proveedor mientras falte algún requisito. No se guardan conversaciones en el proveedor (`store: false`). No hay reintentos automáticos. No se incluyen herramientas para modificar anuncios, facturación o presupuestos.

Configuración privada, exclusivamente en el servidor:

- `META_ADS_AI_ENABLED=true`
- `META_ADS_OWNER_USER_ID`: propietario autorizado
- `OPENAI_API_KEY`: clave privada de API
- `META_ADS_MODEL`: modelo compatible elegido explícitamente
- `META_ADS_WEB_ENABLED=true`: búsqueda opcional en fuentes oficiales, con gasto adicional según proveedor

Estos valores no se configuran desde el navegador ni se incluyen en Git. La suscripción de Codex no demuestra que exista una cuenta de API configurada para la aplicación. Antes de activar, confirmar proveedor, modelo y límite de gasto con el usuario. La búsqueda requiere una prueba real y enlaces visibles; no se presenta como verificación continua. La configuración del alojamiento debe exponer los bindings privados al runtime del servidor.

La autorización y lectura de Meta están implementadas y pendientes de activación y prueba real según meta-ads-connection.md. Siguen pendientes las estadísticas para análisis, propuestas conectadas, aprobación y registro de ejecución. La pantalla y el prompt no sustituyen esa integración. No se han creado campañas ni generado gasto publicitario con esta entrega.
