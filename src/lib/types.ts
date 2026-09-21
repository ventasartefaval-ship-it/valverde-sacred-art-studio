export type ClientType =
  | "Parroquia"
  | "Orden religiosa"
  | "Diócesis"
  | "Coleccionista privado"
  | "Cofradía"
  | "Empresa";

export type DealStage =
  | "Primer contacto"
  | "Cotización enviada"
  | "En negociación"
  | "Cerrado ganado"
  | "Cerrado perdido";

export type ProjectStatus =
  | "Presupuesto"
  | "En modelado"
  | "En policromía"
  | "Listo para entrega"
  | "Entregado";

export type ExpenseCategory =
  | "Materiales"
  | "Resina y fibra"
  | "Pintura"
  | "Lienzo"
  | "Marcos"
  | "Moldes"
  | "Mano de obra"
  | "Transporte"
  | "Otros";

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
}

export interface Project {
  id: string;
  clientId: string;
  name: string;
  image: string;
  price: number;
  advance: number;
  startDate: string;
  dueDate: string;
  status: ProjectStatus;
  notes: string;
}

export interface Expense {
  id: string;
  projectId: string;
  date: string;
  concept: string;
  category: ExpenseCategory;
  supplier: string;
  amount: number;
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
  "Primer contacto",
  "Cotización enviada",
  "En negociación",
  "Cerrado ganado",
  "Cerrado perdido",
];

export const PROJECT_STATUSES: ProjectStatus[] = [
  "Presupuesto",
  "En modelado",
  "En policromía",
  "Listo para entrega",
  "Entregado",
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Materiales",
  "Resina y fibra",
  "Pintura",
  "Lienzo",
  "Marcos",
  "Moldes",
  "Mano de obra",
  "Transporte",
  "Otros",
];

export const STATUS_PROGRESS: Record<ProjectStatus, number> = {
  Presupuesto: 10,
  "En modelado": 40,
  "En policromía": 70,
  "Listo para entrega": 90,
  Entregado: 100,
};
