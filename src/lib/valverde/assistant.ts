import { normalize, searchKnowledge, type KnowledgeEntry } from "./knowledge";

export interface Evidence {
  id: string;
  title: string;
  module: string;
  href: string;
  text: string;
  searchText: string;
}
export interface Answer {
  text: string;
  sources: Evidence[];
  kind: "records" | "knowledge" | "missing";
}
export interface QueryContext {
  scope: "taller" | "cerebro";
  records: Evidence[];
  knowledge: KnowledgeEntry[];
  loading: boolean;
  error: string | null;
}
/** Las preguntas sobre saldos y operaciones no dependen del selector de conocimiento. */
export function resolveQueryScope(
  question: string,
  selected: QueryContext["scope"],
): QueryContext["scope"] {
  const q = normalize(question);
  if (/\b(procedimiento|criterio|regla|reglas|politica|como calcular|como se calcula)\b/.test(q))
    return selected;
  const topic =
    /\b(comisiones?|pagos?|vendedores?|proyectos?|cuentas?|cobros?|saldo|saldos)\b/.test(q);
  const operation =
    /\b(cuant[a-z]*|debe|debo|debemos|pendientes?|atrasad[aos]*|pagado|pague|registrad[aos]*|resumen|tengo|tenemos|realizados)\b/.test(
      q,
    );
  return topic && operation ? "taller" : selected;
}
export const QUESTIONS = [
  "Resumen de vendedores",
  "Resumen de pagos",
  "Resumen de proyectos",
  "Cuentas pendientes",
  "Resumen de cobros",
  "Resumen de inventario",
  "Resumen de producción",
  "Resumen de proveedores",
  "Resumen de cotizaciones",
  "Resumen de comisiones",
  "Seguimientos de hoy",
  "Resumen de flujo de caja",
  "Resumen de rentabilidad",
  "Entregas de este mes",
];
export function answerQuestion(question: string, ctx: QueryContext): Answer {
  const missing = (text: string): Answer => ({ text, sources: [], kind: "missing" });
  if (ctx.loading)
    return missing("Los datos todavía se están cargando. Espere y vuelva a consultar.");
  if (ctx.error)
    return missing(
      "No pude consultar esta fuente. No es posible confirmar si existen registros hasta recuperar la conexión.",
    );
  if (ctx.scope === "cerebro") {
    const found = searchKnowledge(ctx.knowledge, question);
    if (!found.length)
      return missing(
        "No encontré conocimiento validado que respalde esta consulta en Cerebro Valverde. Puede registrar una entrada con su fuente; no completaré la respuesta con suposiciones.",
      );
    return {
      kind: "knowledge",
      text: "Encontré estas entradas relacionadas. Se muestra el contenido registrado, sin añadir procedimientos ni resolver posibles diferencias entre fuentes. Revise su contexto de aplicación.",
      sources: found.map((e) => ({
        id: e.id,
        title: e.title,
        module: `Cerebro Valverde · ${e.category}`,
        href: `/cerebro-valverde#entrada-${e.id}`,
        searchText: "",
        text: `${e.content}\n\nContexto: ${e.context || "No registrado"}\nFuente: ${e.source}\nAutor: ${e.author}\nFecha: ${e.knowledge_date}\nActualizado: ${new Date(e.updated_at).toLocaleString("es-EC")}`,
      })),
    };
  }
  const q = normalize(question.trim()).replace(/[¿?!.]/g, "");
  const aliases: Record<string, string> = {
    "que vendedores tengo": "resumen de vendedores",
    "quienes son mis vendedores": "resumen de vendedores",
    "que comisiones tengo pendientes": "resumen de comisiones",
    "cuanto debo en comisiones": "resumen de comisiones",
    "que pagos se han realizado": "resumen de pagos",
    "que pagos hay registrados": "resumen de pagos",
    "que proyectos tengo": "resumen de proyectos",
    "que cuentas tengo pendientes": "cuentas pendientes",
    "cuanto tengo pendiente por pagar": "cuentas pendientes",

    "cuanto dinero tengo pendiente por cobrar": "resumen de cobros",
    "cuanto tengo pendiente por cobrar": "resumen de cobros",
    "cuanto tengo en comisiones pendientes por pagar": "resumen de comisiones",
    "que clientes debo contactar hoy": "seguimientos de hoy",
    "como va el inventario y que materiales estan en stock bajo": "resumen de inventario",
    "cuanto debo a proveedores y que compras estan vencidas": "resumen de proveedores",
    "como esta el flujo de caja de este mes": "resumen de flujo de caja",
    "en que etapa de produccion va cada obra": "resumen de produccion",
    "cual es mi proyecto mas rentable": "resumen de rentabilidad",
    "que proyectos tienen fecha de entrega este mes": "entregas de este mes",
  };
  const resolved = aliases[q] ?? q;
  const summary = ctx.records.find(
    (r) => r.id.startsWith("summary:") && normalize(r.title) === resolved,
  );
  if (summary)
    return {
      text: "Consulta de los registros disponibles del taller. Los totales reflejan únicamente lo registrado.",
      sources: [summary],
      kind: "records",
    };
  if (
    /\b(ayer|semana|mes pasado|ano pasado|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|20\d{2})\b/.test(
      q,
    )
  )
    return missing(
      "Esta consulta no aplica filtros de fechas. Use Resumen de pagos para revisar las fechas registradas; no presentaré un total general como si correspondiera al período solicitado.",
    );
  // Solo se seleccionan referencias explícitas. Nunca se escoge la primera ficha como respaldo.
  const terms = q.match(/[a-z0-9]+/g) ?? [];
  const dimensions = terms.filter((t) => /^\d+$/.test(t));
  const records = ctx.records.filter((r) => {
    if (r.id.startsWith("summary:")) return false;
    const referenceTokens: string[] =
      normalize(`${r.title} ${r.searchText} ${r.id}`).match(/[a-z0-9]+/g) ?? [];
    return dimensions.every((n) => referenceTokens.includes(n));
  });
  const found = records.filter((r) => {
    const title = normalize(r.title);
    const code = r.id.split(":").slice(1).join(":");
    return (
      (code.length > 3 && q.includes(normalize(code))) || (title.length > 3 && q.includes(title))
    );
  });
  const related = found.length
    ? found
    : records.filter((r) => {
        const useful = terms.filter(
          (t) =>
            (t.length > 3 || /^\d+$/.test(t)) &&
            ![
              "cuanto",
              "cuanta",
              "cuantas",
              "debo",
              "debe",
              "pagado",
              "pague",
              "pago",
              "pagos",
              "pagar",
              "comision",
              "comisiones",
              "pendiente",
              "pendientes",
              "vendedor",
              "vendedores",
              "tiene",
              "tienen",
              "cuales",
              "registros",
              "realizados",
              "realizadas",
              "proyectos",

              "cuesta",
              "tengo",
              "para",
              "como",
              "cual",
              "deberia",
              "vender",
              "esta",
              "este",
              "obra",
              "proyecto",
              "ficha",
              "datos",
              "sobre",
              "quiero",
              "saber",
            ].includes(t),
        );
        return (
          useful.length > 0 &&
          useful.every((t) => normalize(`${r.title} ${r.searchText}`).includes(t))
        );
      });
  if (!related.length)
    return missing(
      "No encontré un registro que identifique con certeza lo que solicita. Indique el nombre o código de la obra, cliente, material o ficha; también puede usar las consultas sugeridas. Para procedimientos y reglas, seleccione Cerebro Valverde.",
    );
  return {
    kind: "records",
    text: `${related.length > 1 ? "Hay varias coincidencias; no he elegido una por usted." : "Encontré este registro."} Estos son los datos disponibles, no una recomendación de precio ni una confirmación de datos faltantes.${related.length > 8 ? " Se muestran las primeras 8 coincidencias; precise el nombre o código." : ""}`,
    sources: related.slice(0, 8),
  };
}
