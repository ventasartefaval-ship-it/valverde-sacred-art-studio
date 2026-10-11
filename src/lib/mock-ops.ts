import {
  STAGE_TEMPLATES,
  type DeliveryRecord,
  type ProductionStep,
  type Project,
  type Purchase,
  type StageStatus,
  type Supplier,
  type WorkType,
} from "./types";

/* ---------- Proveedores ---------- */

export const mockSuppliers: Supplier[] = [
  {
    id: "sup1",
    code: "PRV-0001",
    name: "Iván Cáceres",
    company: "Resinas del Pacífico",
    phone: "+593987112233",
    supplies: "Resina poliéster, fibra de vidrio, catalizador, desmoldante",
    notes: "Crédito de 30 días. Entrega en taller los martes.",
  },
  {
    id: "sup2",
    code: "PRV-0002",
    name: "Marcela Ríos",
    company: "Pigmentos y Óleos Andinos",
    phone: "+593998445566",
    supplies: "Óleos, pigmentos, barnices, pan de oro",
    notes: "Importa pan de oro 23k bajo pedido.",
  },
  {
    id: "sup3",
    code: "PRV-0003",
    name: "Taller Silicón Sur",
    company: "Silicón Sur Cía. Ltda.",
    phone: "+593962778899",
    supplies: "Silicona para moldes, caucho, masillas",
    notes: "Descuento del 8% en compras sobre 500 USD.",
  },
  {
    id: "sup4",
    code: "PRV-0004",
    name: "Transportes Sacro Express",
    company: "Sacro Express",
    phone: "+593984220011",
    supplies: "Embalaje y transporte de obra a nivel nacional",
    notes: "Servicio con seguro de obra hasta 20.000 USD.",
  },
];

/* ---------- Compras y cuentas por pagar ---------- */

export const mockPurchases: Purchase[] = [
  {
    id: "com1",
    code: "COM-2026-0001",
    supplierId: "sup1",
    projectId: "p2",
    date: "2026-08-22",
    concept: "8 galones de resina poliéster y catalizador",
    total: 1180,
    paid: 600,
    dueDate: "2026-09-22",
    notes: "Saldo acordado para fin de mes.",
  },
  {
    id: "com2",
    code: "COM-2026-0002",
    supplierId: "sup2",
    projectId: "p1",
    date: "2026-09-02",
    concept: "Pan de oro 23k y barniz de acabado",
    total: 860,
    paid: 860,
    dueDate: "2026-09-02",
    notes: "Pago de contado con descuento.",
  },
  {
    id: "com3",
    code: "COM-2026-0003",
    supplierId: "sup3",
    projectId: "p2",
    date: "2026-09-08",
    concept: "Silicona para molde del retablo",
    total: 1450,
    paid: 0,
    dueDate: "2026-10-08",
    notes: "Factura a 30 días.",
  },
  {
    id: "com4",
    code: "COM-2026-0004",
    supplierId: "sup4",
    projectId: "p4",
    date: "2026-09-12",
    concept: "Embalaje y flete Quito–Ambato",
    total: 320,
    paid: 160,
    dueDate: "2026-09-26",
    notes: "50% al retirar la obra.",
  },
  {
    id: "com5",
    code: "COM-2026-0005",
    supplierId: "sup2",
    projectId: "p7",
    date: "2026-09-15",
    concept: "Pinturas acrílicas y protector mural",
    total: 540,
    paid: 0,
    dueDate: "2026-10-15",
    notes: "Pendiente de pago.",
  },
];

/* ---------- Etapas de producción ---------- */

/** Crea las etapas de una obra a partir de la plantilla de su tipo. */
export function buildSteps(
  projectId: string,
  workType: WorkType,
  options?: {
    done?: number;
    inProgress?: boolean;
    startDate?: string | undefined;
    responsible?: string;
  },
): ProductionStep[] {
  const names = STAGE_TEMPLATES[workType] ?? STAGE_TEMPLATES.Otro;
  const done = options?.done ?? 0;
  const start = options?.startDate ? new Date(options.startDate) : new Date();

  return names.map((name, index) => {
    const planned = new Date(start);
    planned.setDate(planned.getDate() + index * 9);
    const plannedISO = planned.toISOString().slice(0, 10);
    let status: StageStatus = "Pendiente";
    if (index < done) status = "Terminada";
    else if (index === done && options?.inProgress) status = "En proceso";

    return {
      id: `${projectId}-step-${index + 1}`,
      projectId,
      definitive: !/Diseño|Boceto|Aprobación|Diagnóstico|Elaboración del arte/i.test(name),
      mandatory: /Refuerzo|Uniones|Resane|Lijado|Secado|Acabado|Control|Protección/i.test(name),
      startDate: options?.startDate ?? "",
      order: index + 1,
      name,
      responsible: options?.responsible ?? "Fabricio Valverde",
      plannedDate: plannedISO,
      doneDate: index < done ? plannedISO : "",
      status,
      notes: "",
    };
  });
}

export const mockProductionSteps: ProductionStep[] = [
  ...buildSteps("p1", "Escultura", {
    done: 5,
    inProgress: true,
    startDate: "2026-08-15",
    responsible: "Fabricio Valverde",
  }),
  ...buildSteps("p2", "Escultura", {
    done: 2,
    inProgress: true,
    startDate: "2026-08-20",
    responsible: "Taller de modelado",
  }),
  ...buildSteps("p4", "Escultura", {
    done: 7,
    inProgress: true,
    startDate: "2026-07-10",
    responsible: "Fabricio Valverde",
  }),
  ...buildSteps("p6", "Escultura", {
    done: 9,
    startDate: "2026-05-05",
    responsible: "Fabricio Valverde",
  }),
  ...buildSteps("p7", "Mural", {
    done: 4,
    inProgress: true,
    startDate: "2026-08-01",
    responsible: "Equipo de mural",
  }),
];

/* ---------- Entrega y garantía ---------- */

export const mockDeliveries: Record<string, DeliveryRecord> = {
  p6: {
    date: "2026-08-20",
    receivedBy: "P. Luis Andrade",
    location: "Parroquia San Francisco de Valverde · nave lateral izquierda",
    method: "Instalación en sitio",
    carrier: "Sacro Express",
    photos: ["entrega-sagrado-corazon-01.jpg", "entrega-sagrado-corazon-02.jpg"],
    notes: "Obra instalada sobre peana de madera. Se entregó ficha de mantenimiento.",
    hasWarranty: true,
    warrantyMonths: 24,
    documents: { originality: true, warranty: true, deliveryNote: true },
  },
};

/** Añade códigos automáticos y el acta de entrega a las obras de ejemplo. */
export function withProjectOps(projects: Project[]): Project[] {
  return projects.map((p, index) => {
    const delivery = p.delivery ?? mockDeliveries[p.id];
    return {
      ...p,
      code: p.code ?? `PRO-2026-${String(index + 1).padStart(4, "0")}`,
      ...(delivery ? { delivery } : {}),
      payments: (p.payments ?? []).map((x, i) => ({
        ...x,
        code: x.code ?? `PAG-2026-${String(index * 10 + i + 1).padStart(4, "0")}`,
      })),
    };
  });
}
