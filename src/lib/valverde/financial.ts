import type { StoreData } from "../supabase-repo";
import { ALL_CATEGORIES, WORK_TYPES } from "../types";
import { costStages } from "../cost-config";
import type { Answer } from "./assistant";
import { normalize } from "./knowledge";
import {
  supplierPaymentSummary,
  financialPeriod,
  localToday,
  queryFinancial,
  type FinancialQuery,
} from "./financial-query";
export { queryFinancial } from "./financial-query";
export type { FinancialQuery } from "./financial-query";

const money = (n: number) =>
  new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(n);
const missing = (text: string): Answer => ({ kind: "missing", text, sources: [] });
const clean = (s: string) =>
  normalize(s || "")
    .replace(/[¿?!.;,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const tokens = (s: string) => clean(s).match(/[a-z0-9]+/g) ?? [];
const filler = new Set(
  "mostrar muestre informacion valores dinero recibidos recibidas recibida recibido ver agrupados agrupadas separados separadas desglosados desglosadas pagar con nombres saldos saldo cuentas hazme abonado abonos abone quienes consulta consultar realizados realizados proveedores hola por favor cuanto cuanta cuantos cuantas cual cuales se le les he hemos han ha a al de del el la los las en y me mi mis que es son un una dame dime saber quiero necesito puedes podria pagado pagados pagada pagadas pague pagamos pagaron pago pagos pagando dado debo debemos deuda deudas pendiente pendientes costo costos costo costado gasto gastos gaste gastado llevo llevamos mano obra acordado acordados total totales todos todas general produccion proyecto proyectos este ese esta esa desglosamelo desglosalo detalle lista listado muestra muestrame cuando fecha fechas desde hasta entre durante categoria etapa estado registrado registrados realizado realizados acumulado suma suman sale donde proveedores proveedor persona personas efectuado efectuados realizadas efectuadas los sin especificar nombre".split(
    " ",
  ),
);
const typeAliases: Array<[RegExp, FinancialQuery["workType"]]> = [
  [/\besculturas?\b/g, "Escultura"],
  [/\boleos?(?: sobre lienzo o tabla)?\b/g, "Óleo sobre lienzo o tabla"],
  [/\bvitrales?\b|\bvitral\b/g, "Vitral"],
  [/\bmurales?\b|\bmural\b/g, "Mural"],
  [/\brestauraciones\b|\brestauracion\b/g, "Restauración"],
  [/\bpaneles de vidrio\b/g, "Paneles de vidrio"],
];
const isDetail = (q: string) =>
  /\b(desglos\w*|detalle|lista|listado|muestra|muestrame)\b|de donde sale|en que proyectos/.test(q);
export function isFinancialFollowup(question: string) {
  return /^(desglosamelo|desglosalo|dame el detalle|de donde sale|en que proyectos|muestrame los pagos|cuando se le pago|cuanto me ha costado)$/.test(
    clean(question),
  );
}
export function isFinancialQuestion(question: string) {
  return /\b(gast\w*|costos?|costado|pag\w*|debo|debemos|deudas?|acordad\w*)\b|le he dado|abonado|abonos|abone|mano de obra/.test(
    clean(question),
  );
}
export function financialAnswer(
  question: string,
  d: StoreData,
  options: { today?: string | undefined; previous?: FinancialQuery | undefined } = {},
): Answer | null {
  const original = clean(question);
  if (
    /\b(comisiones?|cobrar|cotizacion|presupuesto)\b/.test(original) ||
    /\bresumen\b/.test(original)
  )
    return null;
  const combined =
    /\b(debo|debemos|saldo|saldos|pendiente|pendientes)\b/.test(original) &&
    /\b(pague|pagado|pagos|abonos|abonado|abone)\b/.test(original);
  const followup = isFinancialFollowup(original);
  if (!isFinancialQuestion(original) && !followup) return null;
  if (followup && !options.previous)
    return missing("Indique la persona, el tipo de obra o el proyecto al que se refiere.");
  let q = original;
  let filters: FinancialQuery;
  if (followup && options.previous) {
    filters = { ...options.previous };
    if (original === "cuanto me ha costado") filters.metric = "cost";
    if (original === "muestrame los pagos") filters.metric = "paid";
  } else {
    const pending =
      /\b(debo|debemos|deuda|deudas|saldo|saldos|pendiente|pendientes)\b|cuentas por pagar|por pagar/.test(
        q,
      );
    const agreed = /\bacordad[oa]s?\b/.test(q);
    const paid =
      /\b(pagado|pagados|pague|pagamos|pagaron|pago|pagos|pagando|dado|abonado|abonos|abone)\b/.test(
        q,
      );
    filters = {
      metric: combined ? "paid" : agreed ? "agreed" : pending ? "pending" : paid ? "paid" : "cost",
    };
    // State filters are explicit; never infer a payment state from a cost record.
    const state = q.match(/\bestado (pagado|pendiente|parcial)\b/);
    if (state) {
      filters.status =
        state[1] === "pagado" ? "paid" : state[1] === "parcial" ? "partial" : "pending";
      q = q.replace(state[0], " ");
      if (!/\b(pago|pagos|pagado|pague|pagando|debo|acordado)\b/.test(q)) filters.metric = "cost";
    }
    const period = financialPeriod(q, options.today ?? localToday());
    if (period.error) return missing(period.error);
    q = period.rest;
    if (period.from) filters.from = period.from;
    if (period.to) filters.to = period.to;
    if (/\bgastos? operativ[oa]s?\b/.test(q)) {
      filters.scope = "operating";
      q = q.replace(/\bgastos? operativ[oa]s?\b/g, " ");
    }

    // Match project references against actual names/codes. A unique shortened reference is allowed.
    const projectWords = (name: string) =>
      tokens(name).filter(
        (t) =>
          !filler.has(t) && !["escultura", "esculturas", "oleo", "vitral", "mural"].includes(t),
      );
    const questionWords = new Set(tokens(q));
    const exact = d.projects.filter(
      (p) => (p.name && q.includes(clean(p.name))) || (p.code && q.includes(clean(p.code))),
    );
    const partial = d.projects.filter((p) => {
      const words = projectWords(p.name);
      const matched = words.filter((t) => questionWords.has(t));
      return words.length > 0 && (matched.length === words.length || matched.length >= 2);
    });
    const projectMatches = exact.length ? exact : partial;
    if (projectMatches.length > 1)
      return missing("Hay varios proyectos que coinciden. Indique su código o nombre completo.");
    const project = projectMatches[0];
    if (project) {
      filters.projectId = project.id;
      for (const word of tokens(`${project.name} ${project.code || ""}`))
        q = q.replace(new RegExp(`\\b${word}\\b`, "g"), " ");
    }
    for (const [pattern, type] of typeAliases) {
      pattern.lastIndex = 0;
      if (pattern.test(q)) {
        if (filters.workType && filters.workType !== type)
          return missing("Consulte un tipo de obra por vez.");
        filters.workType = type!;
        pattern.lastIndex = 0;
        q = q.replace(pattern, " ");
      }
    }
    if (
      filters.metric === "cost" &&
      (filters.workType || filters.projectId || /costos? de produccion/.test(q))
    ) {
      if (filters.scope === "operating")
        return missing(
          "Los gastos operativos no se asignan a proyectos ni tipos de obra. Consulte esos gastos por separado.",
        );
      filters.scope = "production";
    }
    // Category and stage are separate filters. Longest explicit label wins.
    const stages = [
      ...new Set(
        [
          ...WORK_TYPES.flatMap((t) => costStages(t)),
          ...d.expenses.map((e) => e.stage),
          ...d.laborEntries.map((l) => l.stage),
        ].filter(Boolean),
      ),
    ].sort((a, b) => b.length - a.length);
    if (/\betapa\b/.test(q)) {
      const stage = stages.find(
        (s) => q.includes(clean(s)) || q.includes(clean(s).replace(/^[a-f]\s+/, "")),
      );
      if (!stage)
        return missing("No identifiqué esa etapa de producción. Indique su nombre registrado.");
      filters.stage = stage;
      q = q.replace(clean(stage), " ").replace(clean(stage).replace(/^[a-f]\s+/, ""), " ");
    }
    const categories = [
      ...new Set(
        [
          "Mano de obra",
          "Materiales",
          "Transporte",
          "Instalación",
          ...ALL_CATEGORIES,
          ...d.expenses.map((e) => e.category),
        ].filter(Boolean),
      ),
    ].sort((a, b) => b.length - a.length);
    const category = categories.find((c) =>
      new RegExp(`\\b${clean(c).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(q),
    );
    if (category) {
      filters.category = category;
      q = q.replace(clean(category), " ");
    }

    // Resolve supplier aliases to one ID; normalize case variants of workers.
    const names = [
      ...new Map(
        [
          ...d.suppliers.flatMap((s) => [s.name, s.company]),
          ...d.laborEntries.map((l) => l.person),
          ...d.expenses.map((e) => e.supplier),
        ]
          .filter(Boolean)
          .map((name) => [clean(name), name]),
      ).values(),
    ];
    const remainingWords = tokens(q).filter((w) => !filler.has(w));
    const matchingNames = names.filter((name) => {
      const words = tokens(name);
      return words.some((w) => remainingWords.includes(w));
    });
    const exactNames = matchingNames.filter((name) => q.includes(clean(name)));
    // A full name takes precedence over its shorter aliases (Javier Soldador vs Javier).
    const specificNames = exactNames.filter(
      (name) =>
        !exactNames.some(
          (other) =>
            clean(other) !== clean(name) &&
            tokens(name).every((word) => new Set<string>(tokens(other)).has(word)),
        ),
    );
    const candidates = specificNames.length ? specificNames : matchingNames;
    const suppliers = d.suppliers.filter((s) =>
      candidates.some((name) => [s.name, s.company].some((alias) => clean(alias) === clean(name))),
    );
    if (suppliers.length > 1 || (!suppliers.length && candidates.length > 1))
      return missing(
        "Hay varias personas o proveedores que coinciden. Indique el nombre completo.",
      );
    if (candidates[0]) {
      filters.person = suppliers[0]?.name || candidates[0];
      if (suppliers[0]) filters.supplierId = suppliers[0].id;
      for (const name of candidates)
        for (const word of tokens(name)) q = q.replace(new RegExp(`\\b${word}\\b`, "g"), " ");
    }
    const unknown = tokens(q).filter((w) => !filler.has(w));
    if (unknown.length)
      return missing(
        `Para aplicar «${unknown.join(" ")}», necesito aclarar si se refiere a un proveedor, proyecto o período. Especifica ese dato; no he omitido ese filtro.`,
      );
    if (/\b(este|ese) proyecto\b/.test(original) && !filters.projectId)
      return missing("Indique el nombre o código del proyecto.");
    if (
      filters.metric !== "paid" &&
      !filters.projectId &&
      !filters.workType &&
      !filters.person &&
      !filters.category &&
      !filters.from &&
      !filters.scope &&
      !/\b(total|totales|todos|general|proveedores|cuentas)\b/.test(original)
    )
      return missing(
        "Indique la persona, el proyecto, el tipo de obra o si desea el total general.",
      );
  }
  if (/\b(cuando|fechas)\b/.test(original) && filters.metric === "paid" && !d.supplierPayments)
    return missing(
      "Las cuentas guardan un importe pagado acumulado, pero no las fechas individuales de cada abono.",
    );
  const result = queryFinancial(d, filters);
  if (result.error) return missing(result.error);
  const { from: _from, to: _to, ...currentFilters } = filters;
  const balance = combined ? queryFinancial(d, { ...currentFilters, metric: "pending" }) : null;
  const reportedBalance =
    combined && result.rows.length && d.supplierPayments
      ? supplierPaymentSummary(d, result.rows).reduce(
          (sum, r) => sum + Math.round(r.pending * 100),
          0,
        ) / 100
      : balance?.total;
  const balanceText = balance
    ? balance.error
      ? ` ${balance.error}`
      : ` Saldo pendiente actual: ${money(reportedBalance!)}. El saldo corresponde a todas las fechas de los proveedores consultados.`
    : "";
  if (!result.rows.length)
    return missing(
      `No se encontraron ${filters.metric === "paid" ? "pagos con fecha registrada" : "registros"} para los filtros solicitados.${result.warning ? " " + result.warning : ""}${balanceText}`,
    );
  const project = d.projects.find((p) => p.id === filters.projectId);
  const label =
    filters.metric === "paid"
      ? "Pagado registrado"
      : filters.metric === "pending"
        ? "Saldo pendiente"
        : filters.metric === "agreed"
          ? "Total acordado"
          : filters.scope === "operating"
            ? "Gasto operativo registrado"
            : "Costo registrado";
  const parts = [
    filters.person,
    project?.name,
    filters.workType,
    filters.category,
    filters.stage,
    filters.from ? `${filters.from} a ${filters.to}` : undefined,
  ].filter(Boolean);
  return {
    kind: "records",
    financialQuery: filters,
    text: `${label}${parts.length ? " · " + parts.join(" · ") : ""}: ${money(result.total)}.${result.warning ? " " + result.warning : ""}${balanceText}`,
    sources:
      isDetail(original) || filters.metric === "paid" || filters.metric === "pending"
        ? [
            {
              id: "financial:detail",
              title: label,
              module: filters.metric === "cost" ? "Costos y gastos" : "Proveedores",
              href: filters.metric === "cost" ? "/gastos" : "/proveedores",
              text: "",
              searchText: "",
              tables: [
                ...(/por proyecto|por obra|en que proyectos/.test(original) &&
                filters.metric === "paid"
                  ? [
                      {
                        columns: ["Proyecto", "Total pagado"],
                        rows: (() => {
                          const groups = new Map<string, number>();
                          for (const r of result.rows)
                            groups.set(
                              r.project,
                              (groups.get(r.project) || 0) + Math.round(r.amount * 100),
                            );
                          return [
                            ...Array.from(groups, ([name, cents]) => [name, money(cents / 100)]),
                            ["TOTAL", money(result.total)],
                          ];
                        })(),
                      },
                    ]
                  : []),
                ...(combined && d.supplierPayments
                  ? [
                      {
                        columns: [
                          "Proveedor",
                          "Deuda original de cuentas incluidas",
                          "Abonado acumulado en esas cuentas",
                          "Abonos del período",
                          "Saldo actual por proveedor",
                        ],
                        rows: (() => {
                          const report = supplierPaymentSummary(d, result.rows);
                          const sum = (key: "agreed" | "accruedPaid" | "paid" | "pending") =>
                            money(
                              report.reduce((sum, r) => sum + Math.round(r[key] * 100), 0) / 100,
                            );
                          return [
                            ...report.map((r) => [
                              r.name,
                              money(r.agreed),
                              money(r.accruedPaid),
                              money(r.paid),
                              money(r.pending),
                            ]),
                            [
                              "TOTAL",
                              sum("agreed"),
                              sum("accruedPaid"),
                              sum("paid"),
                              sum("pending"),
                            ],
                          ];
                        })(),
                      },
                    ]
                  : []),
                {
                  columns: [
                    "Persona / proveedor",
                    "Concepto",
                    "Proyecto",
                    filters.metric === "paid" ? "Fecha del pago" : "Fecha del costo",
                    label,
                  ],
                  rows: result.rows.map((r) => [
                    r.person,
                    r.concept,
                    r.project,
                    r.date || "No disponible",
                    money(r.amount),
                  ]),
                },
              ],
            },
          ]
        : [],
  };
}

/** Legacy helper for callers without structured context. No financial amounts are reused. */
export function expandFinancialFollowup(question: string, previous?: string): string {
  return previous &&
    /^(desglosamelo|desglosalo|dame el detalle|en que proyectos|muestrame los pagos|cuando se le pago|de donde sale)$/.test(
      clean(question),
    )
    ? `${previous} ${question}`
    : question;
}
