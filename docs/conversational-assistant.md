# Conversación de Valverde IA

Implementado: acceso flotante desde módulos, conversación en memoria durante navegación de la misma cuenta (se borra al recargar/cerrar sesión), dictado Web Speech con alternativa de teclado, documentos autorizados y cotizaciones del sistema, aproximación de nombres, sinónimos explícitos, fechas por mes/año, selección última/anterior y preguntas de condiciones. Los datos se vuelven a consultar, y nunca se atribuye el total de un documento a una variante sin evidencia.

La lectura de originales es local y auxiliar; no se guarda en Cerebro Valverde. Se limita a un original seleccionado o cinco originales cuando los metadatos no dan resultados, con aviso de alcance. OCR no equivale a conocimiento validado. Los documentos con IA No quedan excluidos; la privacidad se elige de forma independiente. Los archivos se abren mediante enlaces firmados vigentes obtenidos al pulsar Ver documento original.

Semántica externa preparada pero DESACTIVADA: requiere OPENAI_API_KEY, VALVERDE_SEMANTIC_ENABLED=true y opcional VALVERDE_MODEL_GENERAL en secretos de servidor. La persona usuaria confirmó que aún no tiene cuenta API. El endpoint autenticado usa RLS y selección estricta de IDs de hasta 100 documentos autorizados, sin cargar originales y sin respuestas financieras generadas. No confundir búsqueda aproximada local con búsqueda semántica activa. No se han probado llamadas reales al proveedor.

Pendientes: búsqueda semántica activa hasta configurar cuenta, extracción inteligente de relaciones/variantes complejas, búsqueda completa de archivos extensos, acciones de creación/edición por conversación con revisión. Las solicitudes de escritura no mutan datos y remiten a los módulos correspondientes. No hay Astra activo.

Voz: el servicio lo proporciona el navegador; soporte y permisos dependen del dispositivo. Se transcribe al cuadro y la persona revisa/envía. La aplicación no inicia grabación sin tocar Hablar. Es necesaria una prueba en un teléfono físico para certificar el micrófono de ese dispositivo.
