import { deliveryDate } from "../sales-planning";
import type { StoreData } from "../supabase-repo";
import type { Answer } from "./assistant";
import { normalize } from "./knowledge";
import { financialPeriod, localToday } from "./financial-query";
import { longDate } from "../format";
export function isDeliveryQuestion(question: string) {
  const q = normalize(question);
  return (
    /entregar|entregas|entrega/.test(q) &&
    !/documento|cotizacion|archivo|pdf|forma de pago/.test(q) &&
    /proyecto|obra|trabajo|debo|tengo|pendiente|entregas/.test(q)
  );
}
export function deliveryAnswer(
  question: string,
  d: StoreData,
  today = localToday(),
): Answer | null {
  if (!isDeliveryQuestion(question)) return null;
  const q = normalize(question).replace(/[¿?!.;,]/g, " ");
  const period = financialPeriod(q, today);
  const missing = (text: string): Answer => ({ kind: "missing", text, sources: [] });
  if (period.error) return missing(period.error);
  const filler = new Set(
    "cuales cual son los las el la de del al a en y q que debo tengo tenemos hay para por con mis nuestros proyectos proyecto obras obra trabajos trabajo entregar entregas entrega pendientes pendiente fechas fecha detalladas detalle dime dame muestrame muestra listado lista cuando se deben es hacer este esta mes semana todos todas".split(
      " ",
    ),
  );
  const unknown = (period.rest || "").split(/\s+/).filter((w) => w && !filler.has(w));
  if (unknown.length)
    return missing(
      `Puedo consultar las entregas, pero necesito aclarar «${unknown.join(" ")}». Indica un mes o rango de fechas.`,
    );
  const inside = (date: string | undefined) =>
    !!date && (!period.from || date >= period.from) && (!period.to || date <= period.to);
  const rows = d.projects
    .filter((p) => p.status !== "Entregado" && inside(deliveryDate(p)))
    .sort((a, b) => deliveryDate(a).localeCompare(deliveryDate(b)));
  if (!rows.length)
    return missing(
      `No encontré proyectos pendientes con fecha prometida de entrega${period.from ? ` del ${period.from} al ${period.to}` : ""} con fechas registradas.`,
    );
  return {
    kind: "records",
    text: `Hay ${rows.length} proyectos pendientes con fecha prometida de entrega${period.from ? ` del ${period.from} al ${period.to}` : ""}.`,
    sources: [
      {
        id: "projects:deliveries",
        module: "Proyectos",
        title: "Entregas pendientes",
        href: "/proyectos",
        text: "",
        searchText: "",
        tables: [
          {
            columns: ["Proyecto / obra", "Cliente", "Fecha prometida de entrega", "Estado"],
            rows: rows.map((p) => [
              p.name,
              d.clients.find((c) => c.id === p.clientId)?.name || "Sin cliente",
              longDate(deliveryDate(p)),
              p.status,
            ]),
          },
        ],
      },
    ],
  };
}
