# Correo comercial en la aplicación publicada

Gestión comercial conserva el directorio existente y añade fichas de correo, borradores de
presentación y seguimientos manuales. Las fichas se guardan por usuario en el navegador;
no se sincronizan entre el celular y la computadora.

Desde «Correo comercial» se puede abrir Zoho Campaigns para consultar envíos y Zoho Mail
para leer las respuestas de info@valverdesacrum.online. Estos accesos requieren iniciar
sesión en Zoho. El Manager todavía no importa respuestas ni el detalle de destinatarios.

Los controles OAuth y el agente experimental solo se muestran en desarrollo. El servidor
mantiene el bloqueo de esas rutas fuera de localhost/127.0.0.1 y requiere habilitación
explícita y sesión autenticada. Publicar la interfaz no activa envíos ni copia credenciales.
Los tokens en memoria y el registro de intentos de un equipo no son persistencia de producción.

La publicación no aplica migraciones ni cambia los permisos de clientes o parroquias.
La campaña de presentación de octubre de 2026 ya fue enviada a 90 direcciones el
12 de octubre a las 21:04, hora de Ecuador, según Zoho Campaigns. No volver a lanzarla.
El estado «Enviado» no confirma entrega ni lectura de cada destinatario.

Antes de activar OAuth en la aplicación publicada hacen falta un callback HTTPS, secretos
del servidor y almacenamiento privado duradero compatible con varias instancias, además
de una autorización del usuario para los permisos correspondientes.
