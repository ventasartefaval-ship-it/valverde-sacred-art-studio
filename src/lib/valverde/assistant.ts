import { customerPaymentAnswer, isCustomerPaymentQuestion } from "./customer-payments-query";
import { deliveryAnswer } from "./delivery-query";
import { commissionAnswer } from "./commission-query";
import { financialAnswer, isFinancialQuestion, type FinancialQuery } from "./financial";
import type { StoreData } from "../supabase-repo";
import { normalize, searchKnowledge, type KnowledgeEntry } from "./knowledge";

export interface EvidenceTable {
  title?: string;
  columns: string[];
  rows: string[][];
}
export interface Evidence {
  dimensionReference?: string;
  dimensionContent?: string;
  tables?: EvidenceTable[];
  notes?: string[];
  id: string;
  title: string;
  module: string;
  href: string;
  text: string;
  searchText: string;
  commissionGroup?: "historical" | "projects" | "both";
  sellerName?: string | undefined;
}
export interface Answer {
  financialQuery?: FinancialQuery;
  text: string;
  sources: Evidence[];
  kind: "records" | "knowledge" | "missing";
}
export interface QueryContext {
  previousFinancialQuery?: FinancialQuery | undefined;
  today?: string | undefined;
  financialData?: StoreData | undefined;
  scope: "taller" | "cerebro";
  records: Evidence[];
  knowledge: KnowledgeEntry[];
  loading: boolean;
  error: string | null;
}
function normalizeOperationalQuestion(question: string): string {
  return normalize(question)
    .replace(/[¿?!.]/g, "")
    .replace(/\bctas?\b/g, "cuentas")
    .replace(/\bx\s+(?=cobrar\b|pagar\b|proyectos?\b|clientes?\b)/g, "por ")
    .replace(/\s+/g, " ")
    .trim();
}
/** Las preguntas sobre saldos y operaciones no dependen del selector de conocimiento. */
export function resolveQueryScope(
  question: string,
  selected: QueryContext["scope"],
): QueryContext["scope"] {
  const q = normalizeOperationalQuestion(question);
  if (/\b(procedimiento|criterio|regla|reglas|politica|como calcular|como se calcula)\b/.test(q))
    return selected;
  if (isFinancialQuestion(question) || isCustomerPaymentQuestion(question)) return "taller";
  if (/\b(medidas?|dimensiones?|formato|tamano)\b/.test(q)) return "taller";
  const topic =
    /\b(costos?|gastos?|pagado|pague|debo|mano de obra|proveedores?|comisiones?|pagos?|vendedores?|clientes?|proyectos?|cuentas?|cobros?|saldo|saldos)\b/.test(
      q,
    );
  const operation =
    /\b(cuant[a-z]*|debe|debo|debemos|pendientes?|historicas?|atrasad[aos]*|pagado|pague|registrad[aos]*|resumen|tengo|tenemos|realizados)\b/.test(
      q,
    );
  return (topic && operation) || /\bcuentas? por (pagar|cobrar)\b/.test(q) ? "taller" : selected;
}
export const QUESTIONS = [
  "Resumen de vendedores",
  "Resumen de pagos",
  "Resumen de proyectos",
  "Cuentas pendientes",
  "Cuentas por pagar",
  "Cuentas por cobrar por cliente",
  "Cuentas por cobrar por proyecto",
  "Resumen de cobros",
  "Resumen de inventario",
  "Resumen de producción",
  "Resumen de proveedores",
  "Resumen de cotizaciones",
  "Resumen de comisiones",
  "Comisiones históricas pendientes",
  "Comisiones pendientes de proyectos",
  "Históricas y proyectos: comisiones pendientes",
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
  const q = normalizeOperationalQuestion(question);
  if (ctx.financialData) {
    const customerPayments = customerPaymentAnswer(question, ctx.financialData, ctx.today);
    if (customerPayments) return customerPayments;
    const deliveries = deliveryAnswer(question, ctx.financialData, ctx.today);
    if (deliveries) return deliveries;
    const commissions = commissionAnswer(question, ctx.financialData, ctx.today);
    if (commissions) return commissions;
    const financial = financialAnswer(question, ctx.financialData, {
      today: ctx.today,
      previous: ctx.previousFinancialQuery,
    });
    if (financial) return financial;
  }
  const aliases: Record<string, string> = {
    "cuanto debe cada cliente": "cuentas por cobrar por cliente",
    "cuanto me debe cada cliente": "cuentas por cobrar por cliente",
    "cuanto deben los clientes": "cuentas por cobrar por cliente",
    "que clientes me deben": "cuentas por cobrar por cliente",
    "total de cuentas por cobrar": "cuentas por cobrar por cliente",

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
  const payableWords = new Set(
    "hola por favor hazme haz dame dime muestra muestrame mostrar necesito quiero ver saber determinar cuales son que cuanto debo debemos tengo tenemos un una el la los las de del mis todas todos lista listado detalle cuentas cuenta por pagar pendientes proveedores servicios y total".split(
      " ",
    ),
  );
  const payableQuery =
    /\bcuentas? por pagar\b/.test(q) &&
    (q.match(/[a-z0-9]+/g) || []).every((t) => payableWords.has(t));
  const receivableWords = new Set([
    ...payableWords,
    "cobrar",
    "proyecto",
    "proyectos",
    "cada",
    "cliente",
    "clientes",
  ]);
  const receivableQuery =
    /\bcuentas? por cobrar\b/.test(q) &&
    (q.match(/[a-z0-9]+/g) || []).every((t) => receivableWords.has(t));
  const resolved = receivableQuery
    ? /\bproyectos?\b/.test(q)
      ? "cuentas por cobrar por proyecto"
      : "cuentas por cobrar por cliente"
    : payableQuery
      ? "cuentas por pagar"
      : (aliases[q] ?? q);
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

  const historical = /\bhistoric[aos]+\b/.test(q);
  const projectCommissions = /\b(proyectos?|nuevas?|nuevos?)\b/.test(q);
  if (/\bcomisiones?\b/.test(q) && (historical || projectCommissions)) {
    const group =
      historical && projectCommissions ? "both" : historical ? "historical" : "projects";
    const options = ctx.records.filter((r) => r.commissionGroup === group);
    // Alias explícito; no se aplica coincidencia difusa a otros vendedores.
    const tokens = q.match(/[a-z0-9]+/g) || [];
    const sellerKey = (name: string) => normalize(name).replace(/\bchiara\b/g, "kiara");
    const keyedQuestion = ` ${sellerKey(tokens.join(" "))} `;
    const named = options.filter(
      (r) => r.sellerName && keyedQuestion.includes(` ${sellerKey(r.sellerName)} `),
    );
    if (named.length > 1)
      return missing(
        "Hay varios vendedores mencionados; consulte uno por vez o pida el total general.",
      );
    let rest = keyedQuestion;
    if (named[0]?.sellerName) rest = rest.replace(` ${sellerKey(named[0].sellerName)} `, " ");
    const allowed = new Set(
      "busca buscar buscame buscamelas buscalas busquelas busquemelas busqueme busque buscarme dame damelas damelos dar darme delas deme mostrar muestra muestrame muestramelas muestralas muestre muestreme mostrarme ensena ensename ensenamelas ver quiero quisiera necesito puedes puede podrias podria favor ayudame consulta consultar consultame revisa revisame revisar traer traeme traelas listado lista informacion info acerca ahora aqui favor vendedor vendedora hola por favor dame dime cuanto cuantos cuanta cuantas se le les me nos debo debe debes deben debemos de del la las el los a al en y e o mis mi tus sus que cuales son total general todas todos comision comisiones historica historicas historico historicos atrasada atrasadas atrasado atrasados pendiente pendientes nuevos nuevo nuevas nueva proyecto proyectos cada especificando detalle detallado desglosado desglose resumen separadas separados".split(
        " ",
      ),
    );
    if ((rest.match(/[a-z0-9]+/g) || []).some((t) => !allowed.has(t)))
      return missing(
        "Reconocí la consulta de comisiones, pero no pude identificar el vendedor o algún filtro. Pruebe «Búscame las comisiones históricas de Kiara» o «Dame las comisiones de proyectos de Kiara». No mostraré el total de todos como si fuera de un vendedor.",
      );
    const source = named[0] ?? options.find((r) => !r.sellerName);
    if (source)
      return {
        kind: "records",
        text: "Saldos pendientes separados por origen, con el detalle de cada obra. Las históricas se mantienen como importes manuales.",
        sources: [source],
      };
  }
  if (/\b(medidas?|dimensiones?|formatos?|tamano)\b/.test(q)) {
    const filler = new Set(
      "hola por favor busca busque buscar buscame dime dame muestra muestrame quiero necesito saber cuales cual son es las los la el de del al un una que tiene tienen tenia cuadro cuadros obra obras contrato contratado senor senora cliente medidas medida dimensiones dimension formato formatos tamano me puedes podria puede decir cuanto mide".split(
        " ",
      ),
    );
    const identifiers = (q.match(/[a-z0-9]+/g) || []).filter((t) => !filler.has(t));
    const matches = identifiers.length
      ? ctx.records.filter(
          (r) =>
            r.dimensionReference &&
            identifiers.every((t) =>
              new Set<string>(normalize(r.dimensionReference!).match(/[a-z0-9]+/g) || []).has(t),
            ),
        )
      : [];
    const supported = matches.filter(
      (r) =>
        r.dimensionContent &&
        /\d\s*(?:[x×]|cm\b|mm\b|m\b|metros?\b)|medidas o formato:/i.test(r.dimensionContent),
    );
    if (!supported.length)
      return missing(
        "No encontré medidas explícitas para esa referencia. Indique el nombre o código de la obra o del cliente; también puede registrarlas en Medidas o formato.",
      );
    return {
      kind: "records",
      text: "Encontré estos textos registrados. Las notas de cliente se muestran como fuente original; si hay varias obras, confirme a cuál corresponden.",
      sources: supported.slice(0, 8).map((r) => ({
        id: r.id,
        title: r.title,
        module: r.module,
        href: r.href,
        searchText: r.searchText,
        text: r.dimensionContent!,
      })),
    };
  }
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
              "cliente",
              "clientes",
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
