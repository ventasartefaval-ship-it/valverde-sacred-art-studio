# Valverde IA — primera versión

## Alcance

- `/valverde-ia`: consulta de solo lectura de los datos del taller y, por separado, del conocimiento validado.
- `/cerebro-valverde`: panel de administración con creación, edición, eliminación confirmada, validación y retirada de validación; filtros por categoría y estado.
- No incorpora ejemplos, costos de respaldo, selección arbitraria de fichas ni recomendaciones técnicas generadas.
- Las respuestas muestran referencias y contenido registrado. No hay un modelo generativo conectado ni se envían datos a un proveedor de IA.
- El historial del chat es temporal. Las preguntas de seguimiento deben identificar de nuevo la obra o el tema.

## Arquitectura

- `src/lib/valverde/assistant.ts`: contrato de consulta/respuesta, fuentes y tratamiento explícito de datos ausentes, errores y ambigüedad.
- `src/lib/valverde/taller.ts`: proyecciones de solo lectura; reutiliza los cálculos de los módulos actuales.
- `src/lib/valverde/knowledge.ts`: tipos, validación y búsqueda de conocimiento.
- `src/lib/valverde/knowledge-repo.ts`: acceso tipado a una tabla independiente mediante la sesión existente de Supabase.
- `src/lib/valverde/use-knowledge.ts`: carga aislada con protección frente a respuestas tardías y desmontaje.
- `src/components/valverde/KnowledgeWorkspace.tsx`: gestión de conocimientos, confirmación de guardado y control de ediciones concurrentes mediante `updated_at`.

Cada conocimiento contiene título, categoría (Procedimiento, Error, Precios, Calidad, Ventas o Clientes), descripción/regla, fuente, fecha, autor y estado de validación. El autor y la fecha son editables; las nuevas entradas proponen la cuenta actual y la fecha local de Ecuador. La fuente es obligatoria para validar; autor, fecha, título, categoría y descripción son obligatorios para guardar.

El buscador documental usa términos normalizados y solo recupera entradas validadas y completas. Cada pregunta a Cerebro Valverde vuelve a consultar Supabase con filtro `status = Validado`, sin reutilizar la lista de conocimientos anterior en caso de fallo. Las respuestas históricas del chat mantienen su fecha de consulta; desvalidar o eliminar excluye la entrada de las consultas nuevas, incluso desde otra pestaña. Presenta extractos íntegros y su contexto, sin sintetizar procedimientos ni elegir entre fuentes discrepantes. Las consultas operativas ofrecen resúmenes conocidos o registros relacionados por nombre/código; si una pregunta no está soportada, lo indican. Las entradas se presentan como texto, no como instrucciones ejecutables ni HTML.

El cálculo de rentabilidad conserva la fórmula existente (incluido su 12% de indirectos). La respuesta identifica expresamente esa fórmula como comportamiento de la aplicación; no la convierte en conocimiento validado de Cerebro Valverde.

## Base de datos

Migraciones: `drizzle/migrations/0002_valverde_knowledge.sql` y `drizzle/migrations/0003_valverde_knowledge_admin.sql`.

Crea exclusivamente `public.valverde_knowledge` con propietario, título, categoría, contenido, contexto, etiquetas, fuente, estado y fechas. No modifica tablas operativas. Incluye RLS, permisos explícitos y actualización de fechas. El propietario identificado por la sesión es responsable del conocimiento; las validaciones son manuales. El borrado requiere confirmación en el panel y respeta el propietario y la versión `updated_at` del registro. Una edición concurrente bloquea el borrado o guardado hasta actualizar el panel. También se puede retirar una entrada de las consultas pasando a borrador.

Las migraciones 0002 y 0003 fueron aplicadas al proyecto conectado mediante la herramienta de base de datos de Lovable durante esta implementación. No deben ejecutarse manualmente de nuevo en esa base. En otros entornos se aplican en orden después de las migraciones 0000 y 0001. La base permanece sin contenido de ejemplo. Las pruebas SQL se ejecutan dentro de una transacción que se revierte.

La migración 0003 conserva el contenido y las categorías históricas si existiesen en otro entorno; no inventa autores. Los registros incompletos o de categorías anteriores quedan excluidos del asistente y deben completarse y recategorizarse desde Editar antes de validarse.

Los permisos siguen el aislamiento por usuario de la aplicación actual; esta versión no crea una biblioteca compartida entre cuentas diferentes.

## Verificación

```sh
node --test tests/valverde-assistant.test.mjs tests/quote-summary.test.mjs tests/quote-conversion.test.mjs
npx tsc --noEmit
npx eslint src/lib/valverde src/components/valverde src/routes/valverde-ia.tsx src/routes/cerebro-valverde.tsx
npm run build
```

`tests/valverde-knowledge.sql` verifica acceso del propietario, aislamiento entre usuarios, rechazo de validaciones sin fuente, autor y categoría vigentes, borrado por el propietario y bloqueo anónimo. Ejecutar en una conexión que permita `SET LOCAL ROLE authenticated`; revierte sus datos.

## Conexión futura a un modelo

Se mantiene un límite claro entre recuperación de fuentes y presentación de respuestas. Una siguiente versión puede añadir interpretación y síntesis mediante un servicio autenticado en el servidor, conservando consultas de solo lectura, credenciales del proveedor en el servidor, fuentes verificables y abstención ante información insuficiente. El modelo no debe escribir registros ni validar su propio conocimiento automáticamente.
