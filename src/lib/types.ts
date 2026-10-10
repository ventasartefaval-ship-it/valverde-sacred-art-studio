import type { SalesAttribution } from "./sales-origin";
export type ClientType =
  "Parroquia" | "Orden religiosa" | "Diócesis" | "Coleccionista privado" | "Cofradía" | "Empresa";

export type DealStage =
  | "Nuevo contacto"
  | "Interesado"
  | "Cotización enviada"
  | "En seguimiento"
  | "Confirmado"
  | "En producción"
  | "Entregado"
  | "No interesado";

export type ProjectStatus =
  "Presupuesto" | "En proceso" | "En modelado" | "En policromía" | "Listo para entrega" | "Entregado";

export type WorkType =
  | "Paneles de vidrio"
  | "Vitral"
  | "Escultura"
  | "Óleo sobre lienzo o tabla"
  | "Mural"
  | "Restauración"
  | "Otro";

export type QuoteStatus = "Borrador" | "Enviada" | "Aceptada" | "Rechazada";

export type ProductionStage = string;
export type Unit =
  | "Unidad"
  | "Galón"
  | "Litro"
  | "Kilogramo"
  | "Gramo"
  | "Metro"
  | "Metro cuadrado"
  | "Hora"
  | "Jornada"
  | "Otro";

export type PaymentMethod =
  "Efectivo" | "Transferencia" | "Depósito" | "Cheque" | "Tarjeta" | "Otro";

export type MoldStatus = "Nuevo" | "En uso" | "Desgastado" | "Retirado";

export interface ContactLogEntry {
  id: string;
  date: string;
  channel: "WhatsApp" | "Llamada" | "Visita" | "Correo";
  note: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  whatsapp: string;
  organization: string;
  city: string;
  type: ClientType;
  interest: string;
  stage: DealStage;
  lastContact: string;
  nextFollowUp: string;
  notes: string;
  history: ContactLogEntry[];
  sellerId?: string;
  /** Código automático de trazabilidad, p. ej. CLI-0001. */
  code?: string;
}

export interface Payment {
  id: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  note: string;
  /** Código automático, p. ej. PAG-2026-0001. */
  code?: string;
}

export interface Project extends SalesAttribution {
  saleMethod?: "quote" | "whatsapp" | undefined;
  projectKind?: "commission" | "own" | undefined;
  sketchRequirement?: "required" | "not_applicable" | undefined;
  sketchJustification?: string | undefined;
  qualityChecks?: string[] | undefined;
  criticalDocuments?: string[] | undefined;
  dimensions?: string;
  id: string;
  clientId: string;
  name: string;
  image: string;
  workType: WorkType;
  price: number;
  advance: number;
  payments: Payment[];
  startDate: string;
  dueDate: string;
  status: ProjectStatus;
  notes: string;
  moldId?: string;
  sellerId?: string;
  /** Porcentaje de comisión pactado para esta obra. */
  commissionRate?: number;
  /** Regla fijada al crear el proyecto; no se cambia al editarlo. */
  commissionBasis?: "collections" | "profit";
  /** Costo estimado en la cotización de origen. */
  estimatedCost?: number;
  /** Fecha prometida al cliente. */
  promisedDate?: string;
  /** Etapa del calendario de producción. */
  phase?: ProjectPhase;
  files?: ProjectFile[];
  /** Código automático, p. ej. PRO-2026-0001. */
  code?: string;
  /** Cotización de origen, para conservar la trazabilidad. */
  quoteId?: string;
  /** Acta de entrega y garantía (solo cuando la obra fue entregada). */
  delivery?: DeliveryRecord;
}

export interface Expense {
  productionStepId?: string | undefined;
  scope?: "production" | "operating";
  id: string;
  projectId: string;
  date: string;
  stage: ProductionStage;
  category: string;
  concept: string;
  quantity: number;
  unit: Unit;
  unitCost: number;
  amount: number;
  supplier: string;
  notes: string;
  receipt?: string;
  /** Cantidad teórica prevista para la obra. */
  theoreticalQuantity?: number;
  /** Merma o desperdicio registrado. */
  wasteQuantity?: number;
}

export interface Quote extends SalesAttribution {
  dimensions?: string;
  id: string;
  code: string;
  clientId: string;
  workName: string;
  workType: WorkType;
  description: string;
  date: string;
  materialsCost: number;
  laborCost: number;
  moldCost: number;
  otherCost: number;
  indirectPercent: number;
  multiplier: number;
  manualPrice: number | null;
  advancePercent: number;
  status: QuoteStatus;
  projectId?: string;
  /** Vendedor asignado a la cotización. */
  sellerId?: string;
  /** Comisión comercial considerada dentro del precio recomendado. */
  commissionPercent?: number;
}

export interface Mold {
  id: string;
  name: string;
  image: string;
  sculpture: string;
  size: string;
  madeOn: string;
  cost: number;
  estimatedCopies: number;
  copiesMade: number;
  status: MoldStatus;
}

export interface TechSheetItem {
  material: string;
  quantity: number;
  unit: Unit;
}

export interface TechSheet {
  id: string;
  name: string;
  size: string;
  workType: WorkType;
  items: TechSheetItem[];
  workDays: number;
  finishing: string;
  averageCost: number;
  producedCount: number;
}

export const CLIENT_TYPES: ClientType[] = [
  "Parroquia",
  "Orden religiosa",
  "Diócesis",
  "Coleccionista privado",
  "Cofradía",
  "Empresa",
];

export const DEAL_STAGES: DealStage[] = [
  "Nuevo contacto",
  "Interesado",
  "Cotización enviada",
  "En seguimiento",
  "Confirmado",
  "En producción",
  "Entregado",
  "No interesado",
];

export const PROJECT_STATUSES: ProjectStatus[] = [
  "Presupuesto",
  "En proceso",
  "En modelado",
  "En policromía",
  "Listo para entrega",
  "Entregado",
];

/** Preserve an existing legacy status while offering work-appropriate choices. */
export function projectStatusOptions(workType: WorkType, currentStatus?: ProjectStatus): ProjectStatus[] {
  return PROJECT_STATUSES.filter(status =>
    workType === "Escultura" || status === currentStatus ||
    (status !== "En modelado" && status !== "En policromía")
  );
}

export const WORK_TYPES: WorkType[] = [
  "Paneles de vidrio",
  "Vitral",
  "Escultura",
  "Óleo sobre lienzo o tabla",
  "Mural",
  "Restauración",
  "Otro",
];

export const QUOTE_STATUSES: QuoteStatus[] = ["Borrador", "Enviada", "Aceptada", "Rechazada"];

export const PRODUCTION_STAGES: ProductionStage[] = [
  "A. Molde",
  "B. Copia / Fundición",
  "C. Acabado",
  "D. Mano de obra",
  "E. Transporte",
  "F. Otros",
];

export const UNITS: Unit[] = [
  "Unidad",
  "Galón",
  "Litro",
  "Kilogramo",
  "Gramo",
  "Metro",
  "Metro cuadrado",
  "Hora",
  "Jornada",
  "Otro",
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  "Efectivo",
  "Transferencia",
  "Depósito",
  "Cheque",
  "Tarjeta",
  "Otro",
];

export const MOLD_STATUSES: MoldStatus[] = ["Nuevo", "En uso", "Desgastado", "Retirado"];

export const SCULPTURE_CATEGORIES = [
  "Resina",
  "Fibra de vidrio",
  "Estireno",
  "Caucho",
  "Silicona",
  "Catalizador",
  "Desmoldante",
  "Masilla",
  "Pintura",
  "Pigmentos",
  "Polvo de mármol",
  "Material de estructura",
  "Otros",
];

export const OIL_CATEGORIES = [
  "Lienzo",
  "Bastidor",
  "Imprimación",
  "Óleos",
  "Mediums",
  "Barniz",
  "Marco",
  "Mano de obra",
  "Embalaje",
  "Transporte",
  "Otros",
];

export const MURAL_CATEGORIES = [
  "M2",
  "Pinturas",
  "Preparación de superficie",
  "Materiales",
  "Andamios",
  "Ayudantes",
  "Mano de obra",
  "Transporte",
  "Hospedaje",
  "Otros",
];

export const GENERAL_CATEGORIES = [
  "Materiales",
  "Mano de obra",
  "Moldes",
  "Pintura",
  "Embalaje",
  "Transporte",
  "Otros",
];

export const PANEL_CATEGORIES = [
  "Imagen",
  "Producción en Fairis",
  "Transporte e instalación",
  "Otros",
];
export const PANEL_STAGES = [
  "Diseño de la imagen",
  "Imagen en alta calidad",
  "Producción en Fairis",
  "Transporte",
  "Instalación",
  "Otros",
];

export function categoriesFor(workType: WorkType): string[] {
  if (workType === "Paneles de vidrio") return PANEL_CATEGORIES;
  if (workType === "Vitral") return ["Arte", "Producción", "Instalación", "Otros"];
  if (workType === "Escultura") return SCULPTURE_CATEGORIES;
  if (workType === "Óleo sobre lienzo o tabla") return OIL_CATEGORIES;
  if (workType === "Mural") return MURAL_CATEGORIES;
  return GENERAL_CATEGORIES;
}

export const ALL_CATEGORIES = Array.from(
  new Set([
    ...PANEL_CATEGORIES,
    ...SCULPTURE_CATEGORIES,
    ...OIL_CATEGORIES,
    ...MURAL_CATEGORIES,
    ...GENERAL_CATEGORIES,
    "Arte",
    "Producción",
    "Instalación",
  ]),
);

/** Kept for backward compatibility with earlier expense records. */
export const EXPENSE_CATEGORIES = ALL_CATEGORIES;
export type ExpenseCategory = string;

export const STATUS_PROGRESS: Record<ProjectStatus, number> = {
  Presupuesto: 10,
  "En proceso": 50,
  "En modelado": 40,
  "En policromía": 70,
  "Listo para entrega": 90,
  Entregado: 100,
};

/* ---------- Vendedores y comisiones ---------- */

export interface Seller {
  id: string;
  name: string;
  role: string;
  /** Porcentaje de comisión por defecto; cada proyecto conserva su base de cálculo. */
  commissionRate: number;
  phone: string;
  notes: string;
}

export type CommissionStatus = "Pendiente" | "Parcialmente pagada" | "Pagada";

/** Saldo inicial manual: abonos previos sin inventar fechas de pago. */
export interface HistoricalCommission {
  id: string;
  sellerId: string;
  clientId: string;
  projectId: string;
  clientReference: string;
  workReference: string;
  generatedOn: string;
  total: number;
  openingPaid: number;
  notes: string;
}

export interface CommissionPayment {
  id: string;
  historicalCommissionId?: string;
  sellerId: string;
  projectId: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  note: string;
}

/* ---------- Mano de obra ---------- */

export type LaborRole =
  | "Trabajo artístico"
  | "Modelado"
  | "Fundición"
  | "Acabado"
  | "Ayudantes"
  | "Instalación"
  | "Otros";

export const LABOR_ROLES: LaborRole[] = [
  "Trabajo artístico",
  "Modelado",
  "Fundición",
  "Acabado",
  "Ayudantes",
  "Instalación",
  "Otros",
];

export interface LaborEntry {
  productionStepId?: string | undefined;
  id: string;
  projectId: string;
  person: string;
  role: LaborRole;
  stage: ProductionStage;
  date: string;
  /** Horas o jornadas trabajadas. */
  quantity: number;
  unit: "Hora" | "Jornada";
  rate: number;
  amount: number;
  notes: string;
}

/* ---------- Inventario de materiales ---------- */

export interface InventoryItem {
  id: string;
  material: string;
  unit: Unit;
  purchasedQty: number;
  availableQty: number;
  unitCost: number;
  supplier: string;
  date: string;
  minStock: number;
}

export type MovementType = "Entrada" | "Salida";

export interface InventoryMovement {
  id: string;
  itemId: string;
  date: string;
  type: MovementType;
  quantity: number;
  /** Proyecto al que se imputa el consumo ("" en compras). */
  projectId: string;
  note: string;
}

/* ---------- Archivos y calendario de proyectos ---------- */

export type FileKind = "Foto" | "Boceto" | "Contrato" | "Factura" | "Avance" | "Foto final";

export const FILE_KINDS: FileKind[] = [
  "Foto",
  "Boceto",
  "Contrato",
  "Factura",
  "Avance",
  "Foto final",
];

export interface ProjectFile {
  id: string;
  name: string;
  kind: FileKind;
  date: string;
}

export type ProjectPhase =
  "Pendiente" | "Diseño" | "Producción" | "Acabado" | "Listo para entregar" | "Entregado";

export const PROJECT_PHASES: ProjectPhase[] = [
  "Pendiente",
  "Diseño",
  "Producción",
  "Acabado",
  "Listo para entregar",
  "Entregado",
];

/* ---------- Catálogo de modelos / obras ---------- */

export interface ArtModel {
  id: string;
  name: string;
  size: string;
  image: string;
  moldIds: string[];
  copiesMade: number;
  items: TechSheetItem[];
  avgWorkDays: number;
  averageCost: number;
  salePrices: number[];
  /** Días calendario promedio de producción. */
  productionDays: number;
}

/* ---------- 24. Órdenes de trabajo y etapas de producción ---------- */

export type StageStatus = "Pendiente" | "En proceso" | "Terminada" | "Detenida";

export const STAGE_STATUSES: StageStatus[] = ["Pendiente", "En proceso", "Terminada", "Detenida"];

export interface ProductionStep {
  startDate?: string | undefined;
  description?: string | undefined;
  materials?: string | undefined;
  estimatedCost?: number | undefined;
  mandatory?: boolean | undefined;
  definitive?: boolean | undefined;
  progress?: number | undefined;
  id: string;
  projectId: string;
  order: number;
  name: string;
  responsible: string;
  plannedDate: string;
  doneDate: string;
  status: StageStatus;
  notes: string;
}

/** Etapas sugeridas según el tipo de obra; se pueden personalizar por proyecto. */
export const STAGE_TEMPLATES: Record<WorkType, string[]> = {
  "Paneles de vidrio": PANEL_STAGES,
  Vitral: [
    "Elaboración del arte",
    "Aprobación del arte",
    "Elaboración de plantilla",
    "Producción / elaboración del vitral",
    "Instalación",
    "Otros",
  ],
  Escultura: [
    "Diseño / modelado",
    "Fabricación de molde",
    "Fundición",
    "Desmolde",
    "Refuerzo estructural con resina y fibra",
    "Revisión de uniones, rebabas y poros",
    "Resane y lijado",
    "Pintura",
    "Acabado",
    "Embalaje",
    "Entrega",
  ],
  "Óleo sobre lienzo o tabla": [
    "Boceto y aprobación",
    "Preparación de soporte",
    "Imprimación",
    "Pintura",
    "Velados y detalles",
    "Secado",
    "Barnizado",
    "Enmarcado",
    "Embalaje",
    "Entrega",
  ],
  Mural: [
    "Diseño y aprobación",
    "Preparación de superficie",
    "Cuadriculado / trazo",
    "Fondos",
    "Figuras y detalles",
    "Protección final",
    "Limpieza de obra",
    "Entrega",
  ],
  Restauración: [
    "Diagnóstico",
    "Limpieza",
    "Consolidación",
    "Reintegración de faltantes",
    "Reintegración cromática",
    "Protección final",
    "Informe técnico",
    "Entrega",
  ],
  Otro: ["Diseño", "Producción", "Acabado", "Control de calidad", "Embalaje", "Entrega"],
};

/* ---------- 25. Proveedores y cuentas por pagar ---------- */

export interface Supplier {
  id: string;
  code: string;
  name: string;
  company: string;
  phone: string;
  supplies: string;
  notes: string;
}

export type PurchaseStatus = "Pendiente" | "Pago parcial" | "Pagado" | "Anulada";

export const PURCHASE_STATUSES: PurchaseStatus[] = ["Pendiente", "Pago parcial", "Pagado"];

export interface Purchase {
  cancelledAt?: string;
  cancellationReason?: string;
  sourceCostId?: string;
  sourceLaborId?: string;
  id: string;
  code: string;
  supplierId: string;
  projectId: string;
  date: string;
  concept: string;
  total: number;
  paid: number;
  dueDate: string;
  notes: string;
}

/* ---------- 27. Entrega, garantía y certificados ---------- */

export type DeliveryMethod =
  | "Entrega en taller"
  | "Transporte propio"
  | "Transportista externo"
  | "Courier"
  | "Instalación en sitio";

export const DELIVERY_METHODS: DeliveryMethod[] = [
  "Entrega en taller",
  "Transporte propio",
  "Transportista externo",
  "Courier",
  "Instalación en sitio",
];

export interface DeliveryRecord {
  date: string;
  receivedBy: string;
  location: string;
  method: DeliveryMethod;
  carrier: string;
  /** Nombres de fotografías del acta de entrega (demostración). */
  photos: string[];
  notes: string;
  hasWarranty: boolean;
  /** Duración de la garantía en meses. */
  warrantyMonths: number;
  /** Documentos preparados para emitirse más adelante. */
  documents: {
    originality: boolean;
    warranty: boolean;
    deliveryNote: boolean;
  };
}
