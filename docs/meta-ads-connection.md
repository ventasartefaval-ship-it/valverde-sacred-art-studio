# Conexión privada de Meta con Valverde

Aplicación existente comprobada: **VALVERDE SACRUM ASISTENTE**. Se añadió el caso de uso «Crea y administra anuncios con la API de marketing»; Meta mostró `ads_read` y `ads_management` listos para pruebas. Esto no equivale a una cuenta publicitaria autorizada.

Implementación: `/api/meta-ads/start`, `/callback`, `/status`, `/accounts`, `/select`, `/campaigns` y `/disconnect`. Los endpoints privados exigen POST, origen HTTPS exacto, sesión Supabase auténtica y propietario configurado. El callback consume un estado persistente una sola vez, ligado al navegador. Verifica aplicación, vigencia y permisos del token en Meta; comprueba lectura de cuentas antes de guardarlo cifrado con AES-GCM y contexto del propietario. No se devuelve ningún token al navegador. No hay endpoints de modificación de campañas.

## Configuración del alojamiento

Guardar valores privados directamente en Lovable Cloud → Secrets, nunca en el chat, Git ni campos públicos de la aplicación. Esta entrega no configura ni lee sus valores:

| Variable | Valor o procedencia |
| --- | --- |
| `META_APP_ID` | `1381549200851626` |
| `META_PUBLIC_ORIGIN` | `https://valverde-atelier-hub.lovable.app` |
| `META_OWNER_USER_ID` | `9e526108-f263-4b94-bca8-50fd3ec7ef0e` (propietario del sistema comprobado en la base) |
| `META_GRAPH_VERSION` | `v26.0` |
| `META_APP_SECRET` | Secreto de la aplicación existente, introducido privadamente por su propietario |
| `META_TOKEN_ENCRYPTION_KEY` | Clave aleatoria privada de 32 bytes, representada por 64 caracteres hexadecimales; conservarla para descifrar futuras conexiones |
| `SUPABASE_SERVICE_ROLE_KEY` | Credencial privada de servidor del proyecto, si no está ya configurada |
| `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` | Configuración existente del proyecto; se admiten equivalentes `VITE_` |
| `META_LOGIN_CONFIG_ID` | Opcional: configuración de Facebook Login for Business, si ese flujo es requerido por Meta para la aplicación |

Registrar en la aplicación Meta, en la configuración de inicio de sesión empresarial, la URI de redireccionamiento OAuth exacta:

`https://valverde-atelier-hub.lovable.app/api/meta-ads/callback`

Habilitar la configuración OAuth web que Meta exija para esa aplicación. No cambiar dominios ni callbacks de WhatsApp. Si Meta requiere configuración de inicio de sesión empresarial, usar un token de usuario con los permisos adecuados, verificar los activos seleccionados y guardar su identificador en `META_LOGIN_CONFIG_ID`. No enviar la aplicación a revisión ni publicarla en Meta sin comprobar los requisitos concretos: las cuentas propias administradas por un usuario con rol en la aplicación pueden tener requisitos distintos de las cuentas de terceros.

## Activación y comprobación

1. Aplicar una vez `0029_meta_connection.sql` y verificar que el navegador no tiene permisos sobre la tabla ni la función privada.
2. Configurar los valores privados y la redirección oficial. Volver a publicar para aplicar los bindings del alojamiento si es necesario.
3. En Valverde → Agente Meta Ads → Conexión, comprobar configuración y pulsar **Conectar con Meta**.
4. El propietario autoriza en Facebook, vuelve a Valverde, consulta las cuentas y elige explícitamente la cuenta correcta y su moneda.
5. Consultar campañas existentes y comprobar nombres y estados reales. No crear anuncios de prueba ni generar gasto.

La lista de cuentas se limita a 100 y la de campañas a 50; se señala si existen más. La autorización caduca según los datos reales de Meta y debe renovarse. Desconectar elimina la copia privada en Valverde; el usuario también puede revocar la autorización en Integraciones empresariales de Meta.

Esta entrega permite autorización y lectura de campañas; no incluye aún ejecución aprobada, estadísticas automáticas, extracción de leads, lectura de Instagram ni datos de campañas suministrados automáticamente al modelo de IA. El chat conserva orientación local mientras no se habilite el proveedor de IA por separado.

Referencia primaria de la versión: [SDK oficial de Meta](https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/src/api.js), comprobado el 13 de octubre de 2026. No se usa el SDK como dependencia; se utiliza la API oficial mediante peticiones de servidor.
