import { clientReceivables } from "@/lib/receivables";
import {
  commissionAccounts,
  commissionTotals,
  commissionCurrency as currency,
} from "@/lib/commissions";
import { projectCommissionCosts } from "@/lib/project-costs";
import type { StoreData } from "@/lib/supabase-repo";
import { longDate } from "@/lib/format";
import {
  projectBalance,
  projectCollected,
  projectFinance,
  moldCostPerCopy,
  sellerReport,
  stepsProgress,
  purchaseBalance,
  cashFlow,
} from "@/lib/store";
import type { Evidence } from "./assistant";

// Proyecciones de solo lectura. Los cálculos proceden de los mismos helpers que usa el taller.
export function tallerEvidence(d: StoreData, today: string): Evidence[] {
  const rows: Evidence[] = [];
  const receivables = clientReceivables(d.projects, d.clients);
  const accounts = commissionAccounts(
    d.projects,
    d.commissionPayments,
    d.sellers,
    d.historicalCommissions,
    d,
  );
  const accountLine = (a: (typeof accounts)[number]) =>
    `${a.historicalCommissionId ? "Histórica manual" : "Proyecto"} · ${a.label}: generada ${currency(a.generated)} · pagada/abonos ${currency(a.paid)} · pendiente ${currency(a.pending)}`;
  const add = (
    id: string,
    title: string,
    module: string,
    href: string,
    text: string,
    searchText = "",
  ) => rows.push({ id, title, module, href, text, searchText });
  for (const p of d.projects) {
    const f = projectFinance(p, d.expenses, d.molds, d.laborEntries, d.sellers);
    add(
      `project:${p.code || p.id}`,
      p.name,
      "Proyectos / Rentabilidad",
      `/proyectos?proyecto=${encodeURIComponent(p.id)}`,
      `Código: ${p.code || p.id}\nMedidas o formato: ${p.dimensions || "Sin especificar"}\nObservaciones: ${p.notes || "No registradas"}\nEstado: ${p.status}\nPrecio registrado: ${currency(p.price)}\nSaldo por cobrar: ${currency(projectBalance(p))}\nEntrega: ${longDate(p.dueDate)}\nCosto calculado según Rentabilidad: ${currency(f.totalCost)}\nUtilidad calculada: ${currency(f.netProfit)}\nCosto estimado: ${p.estimatedCost == null ? "No registrado" : currency(p.estimatedCost)}\nEl cálculo actual incluye 12% de indirectos sobre materiales y mano de obra y comisiones generadas. Es la fórmula vigente de la aplicación, no una regla validada en Cerebro Valverde. Los costos pueden estar incompletos.`,
      `${p.code} ${d.clients.find((c) => c.id === p.clientId)?.name || ""}`,
    );
  }
  for (const c of d.clients) {
    const balance = receivables.rows.find((r) => r.id === c.id);
    add(
      `client:${c.code || c.id}`,
      c.name,
      "Clientes",
      "/clientes",
      `Organización: ${c.organization || "No registrada"}\nCiudad: ${c.city || "No registrada"}\nSaldo total por cobrar: ${currency(balance?.pending ?? 0)}\nVenta total: ${currency(balance?.sold ?? 0)}\nCobrado: ${currency(balance?.collected ?? 0)}\nProyectos:\n${balance?.projects.map((p) => `${p.code || p.name}: pendiente ${currency(projectBalance(p))}`).join("\n") || "Sin proyectos registrados"}\nEtapa: ${c.stage}\nPróximo seguimiento: ${longDate(c.nextFollowUp)}\nNotas del cliente: ${c.notes || "No registradas"}\nInterés: ${c.interest || "No registrado"}`,
      `${c.organization} ${c.code || ""}`,
    );
  }
  for (const q of d.quotes)
    add(
      `quote:${q.code}`,
      q.workName,
      "Cotizador",
      "/cotizador",
      `Código: ${q.code}\nEstado: ${q.status}\nMedidas o formato: ${q.dimensions || "Sin especificar"}\nDescripción: ${q.description || "No registrada"}\nFecha: ${longDate(q.date)}`,
      `${q.code} ${d.clients.find((c) => c.id === q.clientId)?.name || ""}`,
    );
  for (const row of rows) {
    if (
      row.module === "Clientes" ||
      row.module === "Cotizador" ||
      row.module === "Proyectos / Rentabilidad"
    ) {
      row.dimensionReference = `${row.title} ${row.searchText}`;
      const p = d.projects.find((p) => row.id === `project:${p.code || p.id}`);
      const q = d.quotes.find((q) => row.id === `quote:${q.code}`);
      const c = d.clients.find((c) => row.id === `client:${c.code || c.id}`);
      row.dimensionContent = p
        ? [
            p.dimensions && `Medidas o formato: ${p.dimensions}`,
            p.notes && `Observaciones del proyecto: ${p.notes}`,
          ]
            .filter(Boolean)
            .join("\n")
        : q
          ? [
              q.dimensions && `Medidas o formato: ${q.dimensions}`,
              q.description && `Descripción de la cotización: ${q.description}`,
            ]
              .filter(Boolean)
              .join("\n")
          : c?.notes
            ? `Notas del cliente: ${c.notes}`
            : "";
    }
  }
  for (const s of d.techSheets)
    add(
      `sheet:${s.id}`,
      `${s.name} ${s.size}`.trim(),
      "Fichas técnicas",
      "/moldes",
      `Costo promedio registrado: ${currency(s.averageCost)}\nJornadas: ${s.workDays}\nPiezas producidas: ${s.producedCount}\nAcabado: ${s.finishing || "No registrado"}\nMateriales:\n${s.items.map((i) => `${i.material}: ${i.quantity} ${i.unit}`).join("\n") || "No registrados"}`,
      s.name,
    );
  for (const m of d.molds)
    add(
      `mold:${m.id}`,
      m.name,
      "Moldes",
      "/moldes",
      `Estado: ${m.status}\nCosto: ${currency(m.cost)}\nCopias previstas: ${m.estimatedCopies}\nCopias realizadas: ${m.copiesMade}\nCosto amortizado por copia: ${m.estimatedCopies > 0 ? currency(moldCostPerCopy(m)) : "No calculable sin copias previstas"}`,
      `${m.sculpture} ${m.size}`,
    );
  for (const m of d.artModels)
    add(
      `model:${m.id}`,
      `${m.name} ${m.size}`.trim(),
      "Modelos y Obras",
      "/modelos",
      `Costo promedio registrado: ${currency(m.averageCost)}\nDías de producción: ${m.productionDays}\nPrecios históricos: ${m.salePrices.map(currency).join(", ") || "No registrados"}\nMateriales:\n${m.items.map((i) => `${i.material}: ${i.quantity} ${i.unit}`).join("\n") || "No registrados"}`,
      m.name,
    );
  for (const i of d.inventory)
    add(
      `material:${i.id}`,
      i.material,
      "Inventario",
      "/inventario",
      `Disponible: ${i.availableQty} ${i.unit}\nStock mínimo: ${i.minStock} ${i.unit}\nCosto unitario: ${currency(i.unitCost)}\nProveedor: ${i.supplier || "No registrado"}\nMovimientos registrados:\n${
        d.movements
          .filter((m) => m.itemId === i.id)
          .map((m) => `${longDate(m.date)}: ${m.type} ${m.quantity} ${i.unit}`)
          .join("\n") || "Sin movimientos registrados"
      }`,
    );
  for (const s of d.suppliers)
    add(
      `supplier:${s.code || s.id}`,
      s.company || s.name,
      "Proveedores",
      "/proveedores",
      `Contacto: ${s.name}\nSuministra: ${s.supplies || "No registrado"}\nSaldo registrado por pagar: ${currency(d.purchases.filter((p) => p.supplierId === s.id).reduce((sum, p) => sum + purchaseBalance(p), 0))}`,
      `${s.name} ${s.code}`,
    );
  for (const s of d.sellers) {
    const r = sellerReport(
      s,
      d.projects,
      d.commissionPayments,
      d.sellers,
      d.historicalCommissions,
      d,
    );
    add(
      `seller:${s.id}`,
      s.name,
      "Vendedores y Comisiones",
      "/vendedores",
      `Porcentaje por defecto registrado: ${s.commissionRate}%\nComisión generada: ${currency(r.generated)}\nPagada: ${currency(r.paid)}\nPendiente: ${currency(r.pending)}\n\nDesglose:\n${
        accounts
          .filter((a) => a.sellerId === s.id)
          .map(accountLine)
          .join("\n") || "Sin comisiones registradas"
      }\n\nPagos de comisión registrados:\n${
        d.commissionPayments
          .filter((p) => p.sellerId === s.id)
          .map((p) => `${longDate(p.date)}: ${currency(p.amount)} · ${p.method}`)
          .join("\n") || "Sin pagos registrados"
      }`,
    );
  }
  for (const e of d.expenses)
    add(
      `expense:${e.id}`,
      e.concept,
      "Costos y Gastos",
      "/gastos",
      `Fecha: ${longDate(e.date)}\nCantidad: ${e.quantity} ${e.unit}\nImporte: ${currency(e.amount)}\nEtapa: ${e.stage}\nProyecto: ${d.projects.find((p) => p.id === e.projectId)?.name || "Sin proyecto identificado"}`,
    );
  const summary = (key: string, title: string, module: string, href: string, lines: string[]) =>
    add(
      `summary:${key}`,
      title,
      module,
      href,
      lines.length
        ? lines.join("\n")
        : "No hay registros disponibles en esta consulta. Esto no confirma que no existan operaciones fuera de la aplicación.",
    );
  summary(
    "cobros",
    "Resumen de cobros",
    "Proyectos",
    "/proyectos",
    d.projects.length
      ? [
          `Saldo registrado por cobrar: ${currency(d.projects.reduce((s, p) => s + projectBalance(p), 0))}`,
          ...d.projects
            .filter((p) => projectBalance(p) > 0)
            .map((p) => `${p.code || p.name}: ${currency(projectBalance(p))}`),
        ]
      : [],
  );
  summary(
    "inventario",
    "Resumen de inventario",
    "Inventario",
    "/inventario",
    d.inventory.map(
      (i) =>
        `${i.material}: ${i.availableQty} ${i.unit}${i.availableQty <= i.minStock ? " · stock bajo" : ""}`,
    ),
  );
  summary(
    "produccion",
    "Resumen de producción",
    "Órdenes de Trabajo",
    "/produccion",
    d.projects
      .filter((p) => p.status !== "Entregado")
      .map(
        (p) =>
          `${p.name}: ${stepsProgress(d.productionSteps, p.id) ?? "Sin etapas registradas"}${stepsProgress(d.productionSteps, p.id) === null ? "" : "%"}\n${d.productionSteps
            .filter((s) => s.projectId === p.id)
            .map((s) => `${s.name}: ${s.status} · ${s.responsible || "Sin responsable"}`)
            .join("\n")}`,
      ),
  );
  summary(
    "proveedores",
    "Resumen de proveedores",
    "Proveedores y Pagos",
    "/proveedores",
    d.purchases.map(
      (p) =>
        `${p.code || p.concept}: saldo ${currency(purchaseBalance(p))} · vence ${longDate(p.dueDate)}${p.dueDate && p.dueDate < today && purchaseBalance(p) > 0 ? " · vencido" : ""}`,
    ),
  );
  summary(
    "cotizaciones",
    "Resumen de cotizaciones",
    "Cotizador",
    "/cotizador",
    d.quotes.map((q) => `${q.code} · ${q.workName}: ${q.status}`),
  );
  summary(
    "comisiones",
    "Resumen de comisiones",
    "Vendedores y Comisiones",
    "/vendedores",
    d.sellers.map((s) => {
      const r = sellerReport(
        s,
        d.projects,
        d.commissionPayments,
        d.sellers,
        d.historicalCommissions,
        d,
      );
      return `${s.name}: generada ${currency(r.generated)} · pagada ${currency(r.paid)} · pendiente ${currency(r.pending)}`;
    }),
  );
  summary(
    "seguimientos",
    "Seguimientos de hoy",
    "Clientes",
    "/clientes",
    d.clients
      .filter((c) => c.nextFollowUp && c.nextFollowUp <= today)
      .map((c) => `${c.name}: ${longDate(c.nextFollowUp)} · ${c.stage}`),
  );
  const flow = cashFlow(
    { from: `${today.slice(0, 7)}-01`, to: today },
    d.projects,
    d.purchases,
    d.commissionPayments,
    d.sellers,
    d.historicalCommissions,
    d,
  );
  summary(
    "caja",
    "Resumen de flujo de caja",
    "Flujo de Caja",
    "/flujo-caja",
    d.projects.length || d.purchases.length || d.commissionPayments.length
      ? [
          `Período: ${flow.from} a ${flow.to}`,
          `Cobros registrados: ${currency(flow.collected)}`,
          `Pagos registrados: ${currency(flow.paidOut)}`,
          `Flujo registrado: ${currency(flow.net)}`,
          "Según el cálculo actual de Flujo de Caja: cobros de clientes menos pagos de compras y comisiones. No equivale a la utilidad.",
        ]
      : [],
  );
  const ranked = d.projects
    .map((p) => projectFinance(p, d.expenses, d.molds, d.laborEntries, d.sellers))
    .sort((a, b) => b.netProfit - a.netProfit);
  summary(
    "rentabilidad",
    "Resumen de rentabilidad",
    "Rentabilidad",
    "/rentabilidad",
    ranked.length
      ? [
          ...ranked.map(
            (f) =>
              `${f.project.name}: venta ${currency(f.project.price)} · costo calculado ${currency(f.totalCost)} · utilidad calculada ${currency(f.netProfit)}`,
          ),
          "Ordenado por utilidad calculada, no por porcentaje de margen. Incluye el 12% de indirectos y las comisiones de la fórmula vigente de Rentabilidad; no confirma que todos los costos estén registrados.",
        ]
      : [],
  );
  summary(
    "entregas",
    "Entregas de este mes",
    "Proyectos",
    "/proyectos",
    d.projects
      .filter((p) => p.dueDate?.startsWith(today.slice(0, 7)))
      .map((p) => `${p.name}: ${longDate(p.dueDate)} · ${p.status}`),
  );

  for (const a of accounts) {
    const p = d.projects.find((p) => p.id === a.projectId);
    const costs = p ? projectCommissionCosts(p, d) : null;
    const seller = d.sellers.find((s) => s.id === a.sellerId);
    add(
      `commission:${a.key}`,
      `Comisión · ${a.label}`,
      "Vendedores y Comisiones",
      "/vendedores",
      `Vendedor: ${seller?.name || "Sin vendedor registrado"}\n${accountLine(a)}\n${p ? (p.commissionBasis === "profit" ? (costs?.pendingCosts ? "Pendiente de costos reales. No hay comisión pagable." : `Venta ${currency(p.price)} − costos reales ${currency(costs!.amount)} = utilidad ${currency(p.price - costs!.amount)}. Porcentaje pactado: ${p.commissionRate ?? seller?.commissionRate ?? 0}%.`) : "Regla anterior: comisión sobre cobros.") : "Importe histórico ingresado manualmente. Los abonos iniciales no implican una fecha de pago registrada."}`,
      `${a.label} ${seller?.name || ""}`,
    );
  }

  for (const seller of [null, ...d.sellers]) {
    const selected = accounts.filter((a) => !seller || a.sellerId === seller.id);
    for (const group of ["historical", "projects", "both"] as const) {
      const historic = selected.filter((a) => a.historicalCommissionId);
      const projects = selected.filter((a) => !a.historicalCommissionId);
      const section = (title: string, list: typeof accounts) => [
        `${title}: pendiente ${currency(commissionTotals(list).pending)}`,
        ...list
          .filter((a) => a.pending > 0)
          .map(
            (a) =>
              `${d.sellers.find((s) => s.id === a.sellerId)?.name || "Sin vendedor"} · ${accountLine(a)}`,
          ),
        ...(list.some((a) => a.pending > 0) ? [] : ["Sin saldos pendientes registrados."]),
      ];
      const lines = [
        ...(group !== "projects" ? section("Históricas manuales", historic) : []),
        ...(group !== "historical" ? section("Comisiones de proyectos", projects) : []),
        ...(group === "both"
          ? [`Total pendiente: ${currency(commissionTotals(selected).pending)}`]
          : []),
        "Pendiente significa generado menos pagos y abonos registrados. No confirma vencimiento: no hay una fecha de vencimiento de comisión registrada.",
      ];
      if (group !== "historical") {
        const waiting = d.projects.filter(
          (p) =>
            (!seller || p.sellerId === seller.id) &&
            p.commissionBasis === "profit" &&
            projectCommissionCosts(p, d).pendingCosts,
        );
        if (waiting.length)
          lines.push(
            "Proyectos aún sin comisión calculable por falta de costos reales: " +
              waiting.map((p) => p.name).join(", "),
          );
      }
      rows.push({
        id: `summary:commission-split:${seller?.id || "all"}:${group}`,
        title: `${group === "historical" ? "Comisiones históricas pendientes" : group === "projects" ? "Comisiones pendientes de proyectos" : "Históricas y proyectos: comisiones pendientes"}${seller ? " · " + seller.name : ""}`,
        module: "Vendedores y Comisiones",
        href: "/vendedores",
        searchText: "",
        text: lines.join("\n"),
        commissionGroup: group,
        sellerName: seller?.name,
      });
    }
  }
  const paymentLines = [
    ...d.commissionPayments.map(
      (p) =>
        `Comisión · ${d.sellers.find((s) => s.id === p.sellerId)?.name || "Vendedor no identificado"} · ${longDate(p.date)} · ${currency(p.amount)} · ${p.method} · ${accounts.find((a) => (p.historicalCommissionId ? a.historicalCommissionId === p.historicalCommissionId : a.projectId === p.projectId))?.label || "Origen no identificado"}`,
    ),
    ...d.projects.flatMap((p) =>
      (p.payments || []).map(
        (x) => `Cobro de cliente · ${p.name} · ${longDate(x.date)} · ${currency(x.amount)}`,
      ),
    ),
    ...d.purchases
      .filter((p) => p.paid > 0)
      .map(
        (p) =>
          `Proveedor · ${p.concept} · total pagado registrado ${currency(p.paid)}. Sin desglose de fechas de pago.`,
      ),
  ];
  summary("pagos", "Resumen de pagos", "Pagos registrados", "/flujo-caja", paymentLines);
  summary(
    "vendedores",
    "Resumen de vendedores",
    "Vendedores y Comisiones",
    "/vendedores",
    d.sellers.map(
      (s) =>
        `${s.name}: porcentaje por defecto ${s.commissionRate}%. ${
          accounts
            .filter((a) => a.sellerId === s.id)
            .map(accountLine)
            .join("; ") || "Sin comisiones registradas"
        }`,
    ),
  );
  summary(
    "proyectos",
    "Resumen de proyectos",
    "Proyectos",
    "/proyectos",
    d.projects.map(
      (p) =>
        `${p.code || p.id} · ${p.name}: ${p.status} · venta ${currency(p.price)} · saldo por cobrar ${currency(projectBalance(p))}`,
    ),
  );
  summary("pendientes", "Cuentas pendientes", "Cuentas por cobrar y pagar", "/flujo-caja", [
    "POR COBRAR (clientes):",
    ...d.projects
      .filter((p) => projectBalance(p) > 0)
      .map((p) => `${p.name}: ${currency(projectBalance(p))}`),
    "POR PAGAR (proveedores):",
    ...d.purchases
      .filter((p) => purchaseBalance(p) > 0)
      .map((p) => `${p.concept}: ${currency(purchaseBalance(p))}`),
    "POR PAGAR (comisiones, separadas de proveedores):",
    ...accounts.filter((a) => a.pending > 0).map(accountLine),
    "Solo saldos registrados. No se compensan deudas con cuentas por cobrar.",
  ]);
  summary(
    "clientes-deudores",
    "Cuentas por cobrar por cliente",
    "Clientes / Proyectos",
    "/flujo-caja#cuentas-por-cobrar",
    [
      `Total pendiente por cobrar: ${currency(receivables.total)}`,
      ...receivables.rows
        .filter((r) => r.pending > 0)
        .map(
          (r) =>
            `${r.name}${r.code ? " · " + r.code : ""}: venta ${currency(r.sold)} · cobrado ${currency(r.collected)} · pendiente ${currency(r.pending)}`,
        ),
      "Saldos actuales de todos los proyectos. No confirma vencimiento ni operaciones fuera del sistema.",
    ],
  );
  const payablePurchases = d.purchases.filter((p) => purchaseBalance(p) > 0);
  summary("cuentas-pagar", "Cuentas por pagar", "Proveedores y cuentas por pagar", "/proveedores", [
    `Total pendiente a proveedores y servicios: ${currency(payablePurchases.reduce((sum, p) => sum + Math.round(purchaseBalance(p) * 100), 0) / 100)}`,
    ...payablePurchases.map((p) => {
      const supplier = d.suppliers.find((s) => s.id === p.supplierId);
      return `${supplier?.company || supplier?.name || "Proveedor no identificado"} · ${p.code || p.id} · ${p.concept}\nTotal: ${currency(p.total)} · pagado: ${currency(p.paid)} · pendiente: ${currency(purchaseBalance(p))}\nVencimiento: ${p.dueDate ? longDate(p.dueDate) : "No registrado"}${p.dueDate && p.dueDate < today ? " · Vencida" : ""}`;
    }),
    ...(payablePurchases.length
      ? []
      : ["No hay cuentas pendientes registradas en Proveedores y Pagos."]),
    "Las comisiones se consultan por separado con Resumen de comisiones. No se incluyen aquí para evitar confundir ambos tipos de deuda.",
  ]);

  // Presentación estructurada; los importes siguen viniendo de los mismos cálculos.
  const commissionTable = (list: typeof accounts, title: string) => ({
    title,
    columns: ["Vendedor", "Obra / referencia", "Generada", "Pagada / abonos", "Pendiente"],
    rows: [
      ...list.map((a) => [
        d.sellers.find((s) => s.id === a.sellerId)?.name || "Sin vendedor",
        a.label,
        currency(a.generated),
        currency(a.paid),
        currency(a.pending),
      ]),
      [
        "TOTAL",
        "",
        currency(commissionTotals(list).generated),
        currency(commissionTotals(list).paid),
        currency(commissionTotals(list).pending),
      ],
    ],
  });
  for (const row of rows) {
    if (row.id === "summary:cuentas-pagar") {
      row.tables = [
        {
          columns: ["Proveedor", "Concepto", "Total", "Pagado", "Pendiente", "Vencimiento"],
          rows: [
            ...payablePurchases.map((p) => [
              d.suppliers.find((s) => s.id === p.supplierId)?.company ||
                d.suppliers.find((s) => s.id === p.supplierId)?.name ||
                "Sin proveedor",
              p.concept,
              currency(p.total),
              currency(p.paid),
              currency(purchaseBalance(p)),
              p.dueDate ? longDate(p.dueDate) : "No registrado",
            ]),
            [
              "TOTAL",
              "",
              "",
              "",
              currency(
                payablePurchases.reduce((sum, p) => sum + Math.round(purchaseBalance(p) * 100), 0) /
                  100,
              ),
              "",
            ],
          ],
        },
      ];
      row.notes = [
        "Saldos de proveedores y servicios; las comisiones se consultan por separado.",
        ...(!payablePurchases.length ? ["No hay cuentas pendientes registradas."] : []),
      ];
    } else if (row.id === "summary:pagos") {
      row.tables = [
        {
          columns: ["Tipo", "Persona / referencia", "Fecha", "Importe"],
          rows: [
            ...d.commissionPayments.map((p) => [
              "Comisión",
              d.sellers.find((s) => s.id === p.sellerId)?.name || "Sin vendedor",
              longDate(p.date),
              currency(p.amount),
            ]),
            ...d.projects.flatMap((p) =>
              (p.payments || []).map((x) => [
                "Cobro de cliente",
                p.name,
                longDate(x.date),
                currency(x.amount),
              ]),
            ),
            ...d.purchases
              .filter((p) => p.paid > 0)
              .map((p) => [
                "Pago a proveedor (acumulado)",
                p.concept,
                "Sin desglose de fechas",
                currency(p.paid),
              ]),
          ],
        },
      ];
      row.notes = ["Cobros y pagos se muestran separados por tipo; no se suman entre sí."];
    } else if (row.id === "summary:proyectos") {
      row.tables = [
        {
          columns: ["Código", "Proyecto", "Estado", "Venta", "Por cobrar"],
          rows: d.projects.map((p) => [
            p.code || p.id,
            p.name,
            p.status,
            currency(p.price),
            currency(projectBalance(p)),
          ]),
        },
      ];
    } else if (row.id === "summary:clientes-deudores") {
      row.tables = [
        {
          columns: ["Cliente", "Venta", "Cobrado", "Pendiente"],
          rows: [
            ...receivables.rows
              .filter((r) => r.pending > 0)
              .map((r) => [r.name, currency(r.sold), currency(r.collected), currency(r.pending)]),
            ["TOTAL", "", "", currency(receivables.total)],
          ],
        },
      ];
      row.notes = ["Saldos actuales de todos los proyectos, sin filtro de fechas."];
    } else if (
      row.commissionGroup ||
      row.id === "summary:comisiones" ||
      row.id.startsWith("seller:")
    ) {
      const sellerId = row.id.startsWith("seller:")
        ? row.id.slice(7)
        : row.commissionGroup
          ? row.id.split(":")[2]
          : "all";
      const list = accounts.filter((a) => sellerId === "all" || a.sellerId === sellerId);
      row.tables = [
        ...(row.commissionGroup === "projects"
          ? []
          : [
              commissionTable(
                list.filter((a) => !!a.historicalCommissionId),
                "Históricas manuales",
              ),
            ]),
        ...(row.commissionGroup === "historical"
          ? []
          : [
              commissionTable(
                list.filter((a) => !a.historicalCommissionId),
                "Proyectos",
              ),
            ]),
      ];
      row.notes = [
        row.commissionGroup === "historical" || row.commissionGroup === "projects"
          ? "El total corresponde únicamente al grupo solicitado."
          : `Total pendiente general: ${currency(commissionTotals(list).pending)}`,
        "Los saldos no confirman vencimiento ni costos completos. Los abonos iniciales no tienen una fecha de pago registrada.",
      ];
      if (row.id.startsWith("seller:")) {
        row.notes.push(
          `Porcentaje por defecto: ${d.sellers.find((s) => s.id === sellerId)?.commissionRate ?? 0}%. Cada proyecto conserva su porcentaje pactado.`,
        );
        row.tables.push({
          title: "Pagos registrados",
          columns: ["Fecha", "Importe", "Forma de pago"],
          rows: d.commissionPayments
            .filter((p) => p.sellerId === sellerId)
            .map((p) => [longDate(p.date), currency(p.amount), p.method]),
        });
      }
      const waiting = d.projects.filter(
        (p) =>
          (sellerId === "all" || p.sellerId === sellerId) &&
          p.commissionBasis === "profit" &&
          projectCommissionCosts(p, d).pendingCosts,
      );
      if (row.commissionGroup !== "historical" && waiting.length)
        row.notes.push("Pendientes de costos reales: " + waiting.map((p) => p.name).join(", "));
    }
  }
  const debtorProjects = d.projects.filter((p) => projectBalance(p) > 0);
  const receivableTotal =
    debtorProjects.reduce((sum, p) => sum + Math.round(projectBalance(p) * 100), 0) / 100;
  rows.push({
    id: "summary:proyectos-por-cobrar",
    title: "Cuentas por cobrar por proyecto",
    module: "Proyectos / Cuentas por cobrar",
    href: "/proyectos",
    searchText: "",
    text: `Total pendiente: ${currency(receivableTotal)}\n${debtorProjects.map((p) => `${p.name}: ${currency(projectBalance(p))}`).join("\n")}`,
    tables: [
      {
        columns: ["Proyecto", "Cliente", "Venta", "Cobrado", "Pendiente"],
        rows: [
          ...debtorProjects.map((p) => [
            `${p.code || ""} · ${p.name}`,
            d.clients.find((c) => c.id === p.clientId)?.name || "Sin cliente identificado",
            currency(p.price),
            currency(projectCollected(p)),
            currency(projectBalance(p)),
          ]),
          ["TOTAL", "", "", "", currency(receivableTotal)],
        ],
      },
    ],
    notes: [
      debtorProjects.length
        ? "Saldos actuales de todos los proyectos; no aplica filtro de fechas."
        : "No hay proyectos con saldo pendiente registrado.",
    ],
  });
  return rows;
}
