# Registro auditado de comandos de voz de Valverde

Fecha: 13 de octubre de 2026, America/Guayaquil.

## Conclusión comprobada

Hay dos versiones diferentes. La carpeta local prepara abonos, pagos a proveedores, clientes y proyectos. La versión más reciente obtenida de Lovable usa otro flujo: costos/gastos y comandos comerciales de venta/meta. Por eso una bandera local en true no equivale a una función publicada y operativa.

Fuente remota: proyecto Lovable aa069363-17df-4b83-9c65-189e1b7bf54c, commit más reciente informado 80e80b24fd1cdf9989995c0b64642cb4fd69b22f. Lovable informa is_published=true. Eso NO identifica el commit efectivamente desplegado. Leí archivos de ese commit; no hice una prueba de micrófono o guardado desde la web publicada. El aviso observado por el usuario coincide exactamente con el parser de costos de este commit.

Fuente local: /Users/clarajaime/Documents/valverde-sacred-art-studio. Hay cambios sin commit y archivos nuevos de comandos. No los modifiqué. El historial local accesible muestra 8dcda86, del 3 de octubre, incorporando conversación documental, entrada de voz y acceso al asistente. La consulta git con --all falla por la referencia defectuosa refs/heads/main 2; no puede considerarse una auditoría exhaustiva de todas las ramas.

## Qué significa «por voz»

VoiceInput usa SpeechRecognition o webkitSpeechRecognition del navegador, idioma es-EC. La voz se convierte en texto; después hay que pulsar Enviar. Si falta soporte o permiso, ofrece escribir o usar el dictado del teclado. No encontré reproducción hablada de respuestas en los componentes auditados. Las respuestas se presentan por escrito. No se certificó un iPhone físico ni la calidad del micrófono.

No hay una frase mágica universal: son familias de expresiones reconocidas por reglas. Los ejemplos siguientes sirven de guía; no constituyen pruebas de todas sus variantes.

## Consultas sin escritura

Estas familias están implementadas en el asistente y/o en los módulos enlazados por ValverdeChat. Su presencia en código no certifica una respuesta correcta para cada dato o frase en producción.

| Familia | Ejemplos | Fuente funcional / límites |
|---|---|---|
| Proyectos | Resumen de proyectos; ¿qué proyectos tengo? | Datos del taller / Proyectos. |
| Cobros y saldos de clientes | Resumen de cobros; cuentas por cobrar por cliente; cuentas por cobrar por proyecto; ¿cuánto debe cada cliente? | Proyectos, clientes y cobros registrados. No confundir con pagos a proveedores. |
| Pagos y deudas | Resumen de pagos; cuentas pendientes; cuentas por pagar | Flujo de caja / Proveedores. Solo registros disponibles. |
| Vendedores | Resumen de vendedores; ¿quiénes son mis vendedores? | Vendedores y comisiones. |
| Comisiones | Resumen de comisiones; comisiones históricas pendientes; comisiones pendientes de proyectos; históricas y proyectos: comisiones pendientes; ¿cuánto debo a Chiara en comisiones? | Distingue históricas y proyectos. Anticipos históricos sin fecha no prueban pagos de un período. |
| Costos y gastos | ¿Cuánto ha costado San Sebastián?; gastos operativos; costos de mano de obra; desglose por proyecto, persona, categoría, etapa o tipo de obra | financial.ts / financial-query.ts. Costos, importes acordados, pagados y pendientes son métricas diferentes. Se rechazan filtros no disponibles o ambiguos. |
| Períodos financieros | Consultas con hoy, ayer, mes o rango compatible con el parser; ¿muéstrame los pagos? como seguimiento | No todos los resúmenes aceptan filtros temporales. Hay controles que rechazan un período no soportado. |
| Inventario | Resumen de inventario; ¿qué materiales están en stock bajo? | Inventario. |
| Producción | Resumen de producción; ¿en qué etapa va cada obra? | Producción y etapas registradas. |
| Proveedores | Resumen de proveedores; ¿cuánto debo a proveedores y qué compras están vencidas? | Proveedores y cuentas por pagar. |
| Cotizaciones | Resumen de cotizaciones | Cotizador. |
| Seguimientos | Seguimientos de hoy; ¿qué clientes debo contactar hoy? | Clientes / CRM. |
| Caja y rentabilidad | Resumen de flujo de caja; resumen de rentabilidad; ¿cuál es mi proyecto más rentable? | Fórmula actual de la aplicación; no demuestra que todos los costos estén completos. |
| Entregas | Entregas de este mes; ¿qué obras debo entregar este mes? | La versión Lovable añade delivery-query.ts: consulta fechas prometidas y períodos; no modifica entregas. |
| Gestión de proyectos | Bocetos pendientes de aprobación; producción propia; proyectos atrasados; trabajos pendientes/asignados/terminados; ¿qué trabajos tiene Tulio?; ¿cuánto costó la etapa…? | projects/assistant.ts. Coincidencias y costos vinculados por ID. |
| Fotografías | Muéstrame fotos de ESCULTURAS DE SAN SEBASTIAN | Busca proyecto único y fotos existentes; ofrece enlaces a galería. |
| Datos de una ficha | Nombre o código de obra/cliente/material; medidas o dimensiones | Búsqueda de evidencia en fichas. No inventa dimensiones. |
| Documentos | Busca la cotización de…; la última; la anterior; ¿cuál era la forma de pago?; plazo, valor, variante/color o medidas | Documentos consultables y contexto de sesión. Puede leer originales; usa búsqueda semántica opcional. Crear cotización o guardar archivo se deriva al módulo y no se ejecuta automáticamente. |
| Cerebro Valverde | Procedimiento de resina; errores de policromía; reglas de precios | Solo entradas validadas de conocimiento; no inventa procedimientos. |
| Ventas y metas (Lovable) | ¿Cuánto vendí este mes?; ¿cuánto falta para alcanzar la meta?; cobros del período | sales-query.ts. Separa ventas cerradas, cobros con fecha, saldos y anticipos históricos sin fecha. |
| Préstamos (Lovable) | ¿A quién le debo dinero?; ¿quiénes me deben dinero?; préstamos pendientes; abonos/devoluciones del período | loan-query.ts. Capital e intereses separados; no reconstruye un saldo histórico inexistente. |

Lista exacta de sugerencias locales de QUESTIONS: Resumen de vendedores; Resumen de pagos; Resumen de proyectos; Cuentas pendientes; Cuentas por pagar; Cuentas por cobrar por cliente; Cuentas por cobrar por proyecto; Resumen de cobros; Resumen de inventario; Resumen de producción; Resumen de proveedores; Resumen de cotizaciones; Resumen de comisiones; Comisiones históricas pendientes; Comisiones pendientes de proyectos; Históricas y proyectos: comisiones pendientes; Seguimientos de hoy; Resumen de flujo de caja; Resumen de rentabilidad; Entregas de este mes.

## Escrituras encontradas en la versión Lovable más reciente

| Acción | Ejemplo | Activación y confirmación |
|---|---|---|
| Costo de producción | Registra un costo de 80 dólares por resina para San Sebastián | parseCostIntent prepara ficha. Requiere revisar importe, concepto, fecha, obra y etapa. confirmCost guarda y consulta el ID para comprobarlo. No probado de extremo a extremo en esta auditoría. |
| Mano de obra | Registra mano de obra de 80 dólares a Tulio por lijado de San Sebastián | Ficha de labor_entries; requiere persona y tipo de trabajo. Puede clasificar un costo como mano de obra según persona y actividad. No es un abono a una cuenta pendiente. |
| Gasto operativo | Registra un gasto operativo de 25 dólares en transporte | Ficha de cost_entries, sin proyecto; requiere categoría. |
| Venta cerrada | Registra una venta de un óleo por 1500 al señor José Pérez con anticipo de 750 | SalesCommandDialog revisa cliente, obra, importe, anticipo, fecha, tipo y método; exige cuenta administradora y Confirmar y guardar. SALES_COMMAND_WRITES_ENABLED=true en el archivo remoto; register_confirmed_sale existe en la base real. No ejecuté venta de prueba. |
| Meta de ventas | Establece la meta de este mes en $5000 | Formulario de meta y período, revisión y confirmación, cuenta administradora. Puede reemplazar meta del mismo período. No ejecuté cambios de meta. |

Fechas de costos: el parser remoto usa hoy en Guayaquil por defecto; reconoce ayer y fechas día/mes[/año]. «martes 13» por sí solo no es un reconocimiento específico de esa fecha: puede acabar usando hoy. Siempre revisar la ficha.

## Escrituras preparadas localmente, sin activación remota demostrada

| Acción | Ejemplo | Estado real encontrado |
|---|---|---|
| Ingreso/abono de cliente | Registra un abono de 85 | voice-commands.ts lo clasifica income. Selección explícita de proyecto, fecha, método y concepto; revisión y Confirmar y guardar. Función confirm_voice_command ausente en producción. |
| Pago a proveedor | Registra un pago de 85 | supplier_payment; exige proyecto y cuenta pendiente existente. Misma función ausente. No crea otra deuda. |
| Cliente | Crea al Padre Juan de la Parroquia San José como cliente | Prepara nombre/institución, revisión y confirmación; misma función ausente. |
| Gasto | Registra un gasto de 85 | expense: costo, no acredita pago. Misma función ausente. |
| Crear proyecto | Crea un proyecto San José para [cliente existente], con precio 1500, inicio 2026-10-13, entrega 2026-11-13 | project-command.ts prepara sessionStorage y abre /proyectos?voz=1. Reutiliza formulario completo; Confirmar y crear proyecto. Coincidencia única de cliente; fechas ISO explícitas; verificación local de duplicado nombre/cliente, sin garantía concurrente entre dispositivos. No encontré este encaminamiento en ValverdeChat remoto leído. |

VOICE_COMMAND_WRITES_ENABLED=true existe localmente. Pero voice-commands.ts, VoiceCommandReview.tsx, project-command.ts y la migración 0025 están sin seguimiento en Git; ValverdeChat local está modificado. La base real no contiene confirm_voice_command. No apliqué migraciones ni publiqué cambios.

El parser local deja proyecto, fecha y método vacíos: mencionar «efectivo hoy» en la frase no garantiza su extracción. Los campos se deben completar en la revisión. El formulario manual de pagos del proyecto usa todayISO(), basado en UTC; eso puede diferir de Guayaquil cerca del cambio de día.

## Discrepancia del aviso y error de clasificación

En Lovable, ValverdeChat importa parseCostIntent. Este devuelve expresamente: «Por ahora solo puedo registrar costos y gastos. Los pagos y abonos se registran desde Proveedores y Pagos o Proyectos». Coincide con la pantalla informada por el usuario. No demuestra un fallo de conexión: es una restricción programada de ese flujo.

El parser local distinto evalúa «cliente», después «abono/ingreso/cobro», después «pago», después «gasto». Por ello «registra un abono al proveedor» se clasifica income, aunque sea salida de dinero. Incluso una frase con «pago» y «abono» prioriza income. No debe usarse sin corregir la clase en la operación; no se ha reparado código en esta auditoría.

En los archivos remotos auditados no hay un comando independiente para guardar abonos de proveedores, clientes o crear proyecto por voz. Los anticipos incluidos en ventas son otro flujo y no sustituyen el pago de una cuenta de proveedor.

## Evidencia de pruebas y consumo

El documento local docs/voice-commands.md relata un primer límite de diez comprobaciones con fallos y una continuación del 11 de octubre con cinco comprobaciones satisfactorias en entorno aislado. También relata seis pruebas unitarias del borrador de proyectos. Es historial documental, no pruebas repetidas por esta auditoría. El documento conserva párrafos antiguos de guardado deshabilitado y luego indica habilitación local: hay que leer su continuación para entender el estado.

No hay evidencia disponible para cuantificar tokens gastados ni atribuirlos a activar comandos. Los parsers de costos y de comandos locales usan reglas de código; el dictado usa el navegador. La búsqueda semántica documental es un servicio aparte y opcional. Implementar código, pasar pruebas aisladas, habilitar una bandera y desplegar son hitos diferentes.

## Pago real solicitado: guardado y verificado

Salida de dinero al proveedor registrado como Tulio. Cuenta COM-2026-0005, concepto Moldes, proyecto PRO-2026-0004 ESCULTURAS DE SAN SEBASTIAN.

- Fecha real: 2026-10-13.
- Importe: USD 85, efectivo.
- Total de cuenta: USD 500.
- Pagado anterior: USD 200. Pagado final: USD 285.
- Saldo pendiente final: USD 215.
- Movimiento: c257f111-b32f-42a2-9729-db33501ad0b4, kind=payment.
- Efectivo consta en la nota porque la tabla de movimientos no tiene campo method.

Se registró desde la conexión SQL operativa de Lovable, con bloqueo transaccional, saldo esperado y comprobación de duplicado por cuenta/fecha/importe. Se utilizó el disparador existente que crea el movimiento al incrementar paid y se comprobó posteriormente el movimiento persistido y el saldo. No fue un guardado por voz. No se creó un ingreso de cliente ni otro costo; no se modificó código ni se desplegó nada.
