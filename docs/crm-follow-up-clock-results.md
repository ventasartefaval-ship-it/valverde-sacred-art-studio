# Revisión automática en simulación — 4 de noviembre de 2026

- Las cuatro plantillas exactas A1/A2/B1/B2 aprobadas por Meta quedaron vinculadas a las reglas guardadas mediante el panel privado existente.
- La migración `0010_crm_follow_up_simulation_clock.sql` instala registros privados y una función de reloj que rechaza reglas sin simulación. No elimina `CHECK (dry_run)`.
- Un trabajo SQL cada hora ejecuta el reloj, sin navegador ni publicación y sin acceso al emisor de WhatsApp. Cadencia: 24 revisiones diarias; demora máxima aproximada de una hora frente a la fecha prevista, además del horario permitido de Guayaquil.
- Primera ejecución: 2026-11-04 23:24:58 UTC. Resultado: 10 seguimientos nuevos programados, cero enviándose, cero simulados, sin errores. Las 11 filas previas no fueron borradas; la selección previa se conserva.
- Verificados: trabajo activo, resultado persistido, reglas enabled=true/dry_run=true, panel privado en escritorio y celular, sin desbordamiento horizontal. La siguiente ejecución horaria aún no se observó.
- `node --test tests/crm-follow-up-database.test.mjs tests/crm-follow-up-send.test.mjs tests/crm-follow-ups.test.mjs tests/crm-client-link.test.mjs`: 40 pruebas pasan. La compilación automática reporta build OK.
- No se publicó ni se enviaron mensajes reales.

## Antes de una prueba o activación real

La aprobación de Meta no basta para activar el emisor. Faltan la cabecera de imagen A1, comprobaciones atómicas en el momento de reclamar el envío, autorización limitada para un emisor sin sesión y confirmaciones persistentes de entrega. El receptor y las respuestas actuales no se modificaron.

Una futura activación debe revisar también las oportunidades ya simuladas, sin borrar el historial ni repetirlas automáticamente, confirmar consentimiento de los contactos y pedir número/autorización explícita para la prueba y permiso separado antes de publicar o habilitar mensajes reales.