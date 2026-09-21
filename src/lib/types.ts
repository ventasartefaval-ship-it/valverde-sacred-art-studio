export type ClientType =
  | "Parroquia"
  | "Orden religiosa"
  | "Diócesis"
  | "Coleccionista privado"
  | "Cofradía"
  | "Empresa";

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
  | "Presupuesto"
  | "En modelado"
  | "En policromía"
  | "Listo para entrega"
  | "Entregado";

export type WorkType = "Escultura" | "Óleo sobre lienzo o tabla" | "Mural" | "Restauración" | "Otro";

export type QuoteStatus = "Borrador" | "Enviada" | "Aceptada" | "Rechazada";

export type ProductionStage =
  | "A. Molde"
  | "B. Copia / Fundición"
  | "C. Acabado"
  | "D. Mano de obra"
  | "E. Transporte"
  | "F. Otros"
  /** Etapa histórica anterior, conservada para registros ya guardados. */
  | "E. Otros";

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
  | "Efectivo"
  | "Transferencia"
  | "Depósito"
  | "Cheque"
  | "Tarjeta"
  | "Otro";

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
}

export interface Payment {
  id: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  note: string;
}

export interface Project {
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
  /** Costo estimado en la cotización de origen. */
  estimatedCost?: number;
  /** Fecha prometida al cliente. */
  promisedDate?: string;
  /** Etapa del calendario de producción. */
  phase?: ProjectPhase;
  files?: ProjectFile[];
}

export interface Expense {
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

export interface Quote {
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
  "En modelado",
  "En policromía",
  "Listo para entrega",
  "Entregado",
];

export const WORK_TYPES: WorkType[] = [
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

export function categoriesFor(workType: WorkType): string[] {
  if (workType === "Escultura") return SCULPTURE_CATEGORIES;
  if (workType === "Óleo sobre lienzo o tabla") return OIL_CATEGORIES;
  if (workType === "Mural") return MURAL_CATEGORIES;
  return GENERAL_CATEGORIES;
}

export const ALL_CATEGORIES = Array.from(
  new Set([
    ...SCULPTURE_CATEGORIES,
    ...OIL_CATEGORIES,
    ...MURAL_CATEGORIES,
    ...GENERAL_CATEGORIES,
  ]),
);

/** Kept for backward compatibility with earlier expense records. */
export const EXPENSE_CATEGORIES = ALL_CATEGORIES;
export type ExpenseCategory = string;

export const STATUS_PROGRESS: Record<ProjectStatus, number> = {
  Presupuesto: 10,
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
  /** Porcentaje de comisión por defecto sobre el dinero cobrado. */
  commissionRate: number;
  phone: string;
  notes: string;
}

export type CommissionStatus = "Pendiente" | "Parcialmente pagada" | "Pagada";

export interface CommissionPayment {
  id: string;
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
  | "Pendiente"
  | "Diseño"
  | "Producción"
  | "Acabado"
  | "Listo para entregar"
  | "Entregado";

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
