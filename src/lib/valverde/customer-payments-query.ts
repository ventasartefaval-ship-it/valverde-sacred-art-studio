import type { StoreData } from "../supabase-repo";
import type { Answer } from "./assistant";
import { normalize } from "./knowledge";
import { financialPeriod, localToday } from "./financial-query";
const clean = (s: string) =>
  normalize(s)
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const words = (s: string) => clean(s).match(/[a-z0-9]+/g) || [];
const money = (n: number) =>
  new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(n);
const missing = (text: string): Answer => ({ kind: "missing", text, sources: [] });
const stop = new Set(
  "hola por favor quiero necesito puedes podria cuanto cuanta cuantos cuales cual que me ha han he hemos se el la los las un una del de al a en para por y es son mostrar muestra muestrame ver consulta consultar saber dime dame detalles detalle cada con fecha fechas monto montos medio forma metodo total recibido recibidos recibida recibidas dinero cobro cobros cobrado cobrada cobrado cobrados pagado pagados pagada pagadas pago pagos abono abonos abonado abonados anticipo anticipos cliente clientes proyecto proyectos obra obras codigo realizado realizados realizada realizadas registrado registrados registro primera hasta cuando faltante falta pendiente pendientes saldo saldos cobrar transferencia efectivo quiero cuanto resto resta falta pagaron recibimos recibido recibidos".split(
    " ",
  ),
);
export function isCustomerPaymentQuestion(question: string) {
  const q = clean(question);
  return (
    /dinero recibido|pagos? recibidos?|cobros? recibidos?|he recibido|hemos recibido|me (?:ha |han )?pagado|me pagaron|por cobrar|falta(?: por)? cobrar/.test(
      q,
    ) ||
    (/\b(cobrado|cobrados|cobros)\b/.test(q) && /\b(proyecto|obra|cliente)\b/.test(q))
  );
}
export function customerPaymentAnswer(
  question: string,
  d: StoreData,
  today = localToday(),
): Answer | null {
  const q = clean(question);
  if (/\b(registra|registrar|ingresa|ingresar|anota|anotar|crea|crear|agrega|agregar)\b/.test(q))
    return null;
  const supplierExplicit =
    /\b(proveedor|proveedora|proveedores|por pagar)\b/.test(q) ||
    d.suppliers.some((s) =>
      [s.name, s.company]
        .filter(Boolean)
        .some((name) =>
          new RegExp(
            `\\b(?:a|para) (?:el |la )?${clean(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
          ).test(q),
        ),
    );
  const incoming = isCustomerPaymentQuestion(q);
  if (supplierExplicit && !incoming) return null;
  if (supplierExplicit && incoming)
    return missing(
      "¿Pagaste a un proveedor o recibiste dinero de un cliente? Consulta un sentido por vez.",
    );
  const abono = /\b(abonos?|anticipos?)\b/.test(q);
  if (!incoming && !abono) return null;
  const period = financialPeriod(q, today);
  if (period.error) return missing(period.error);
  const search = period.rest;
  const reference = words(search).filter((w) => !stop.has(w));
  const exact = d.projects.filter(
    (p) => (p.name && search.includes(clean(p.name))) || (p.code && search.includes(clean(p.code))),
  );
  const matches = exact.length
    ? exact
    : reference.length
      ? d.projects.filter((p) => {
          const projectWords = new Set(words(`${p.name} ${p.code || ""}`));
          return reference.every((w) => projectWords.has(w));
        })
      : [];
  if (!matches.length)
    return missing(
      abono && !incoming
        ? "¿Pagaste a un proveedor o recibiste dinero de un cliente? Indica también el proyecto."
        : "Indica el nombre o código del proyecto para consultar el dinero recibido.",
    );
  if (matches.length > 1)
    return missing(
      "Hay varios proyectos que coinciden: " +
        matches.map((p) => `${p.code || "Sin código"} · ${p.name}`).join("; ") +
        ". Indica cuál.",
    );
  const p = matches[0]!;
  const payments = p.payments || [];
  if (
    !Number.isFinite(p.price) ||
    !Number.isFinite(p.advance) ||
    payments.some((x) => !Number.isFinite(x.amount) || x.amount < 0)
  )
    return missing(
      "Hay importes inválidos en este proyecto. No puedo confirmar el total recibido.",
    );
  const all = payments.length
    ? payments.reduce((s, x) => s + Math.round(x.amount * 100), 0) / 100
    : p.advance;
  const selected = payments
    .filter(
      (x) =>
        (!period.from || (!!x.date && x.date >= period.from)) &&
        (!period.to || (!!x.date && x.date <= period.to)),
    )
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const periodTotal = selected.reduce((s, x) => s + Math.round(x.amount * 100), 0) / 100;
  const balance = Math.max(0, Math.round(p.price * 100) - Math.round(all * 100)) / 100;
  const lines = selected.map(
    (x) =>
      `• ${x.date || "Sin fecha registrada"} · ${money(x.amount)} · ${x.method || "Medio no registrado"}${x.note ? ` · ${x.note}` : ""}`,
  );
  const undated =
    payments.filter((x) => !x.date).reduce((s, x) => s + Math.round(x.amount * 100), 0) / 100;
  return {
    kind: "records",
    text: [
      `Dinero recibido · ${p.name}${p.code ? ` (${p.code})` : ""}`,
      ...lines,
      ...(period.from
        ? [`Recibido entre ${period.from} y ${period.to}: ${money(periodTotal)}.`]
        : []),
      `Total recibido acumulado: ${money(all)}. Precio del proyecto: ${money(p.price)}. Saldo pendiente actual: ${money(balance)}.`,
      ...(!selected.length
        ? [
            period.from
              ? "No hay cobros con fecha registrada en ese período."
              : payments.length
                ? "No hay cobros coincidentes."
                : "No hay desglose individual de cobros. El anticipo acumulado no tiene una fecha de pago registrada.",
          ]
        : []),
      ...(period.from && undated
        ? [`Hay ${money(undated)} sin fecha individual que no se incluyeron en el período.`]
        : []),
      ...(all > p.price
        ? [
            `El recibido supera el precio en ${money(Math.round((all - p.price) * 100) / 100)}; revisa los registros.`,
          ]
        : []),
    ].join("\n"),
    sources: [
      {
        id: `customer-payments:${p.id}`,
        title: `Cobros · ${p.name}`,
        module: "Proyectos · Cobros de clientes",
        href: "/proyectos",
        searchText: "",
        text: "",
        tables: [
          {
            columns: ["Fecha", "Monto", "Medio", "Concepto"],
            rows: selected.map((x) => [
              x.date || "Sin fecha",
              money(x.amount),
              x.method || "No registrado",
              x.note || "",
            ]),
          },
        ],
      },
    ],
  };
}
