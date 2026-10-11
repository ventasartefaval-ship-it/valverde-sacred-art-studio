/**
 * Capa de persistencia real sobre la base de datos del taller.
 *
 * Mantiene exactamente las mismas estructuras de datos que ya usa la app
 * (src/lib/types.ts) y traduce cada colección a su tabla. Cada fila pertenece
 * al usuario autenticado (owner_user_id con valor por defecto auth.uid()) y la
 * seguridad a nivel de fila (RLS) impide leer o escribir datos de otros.
 */
import { supabase } from "@/integrations/supabase/client";
import type {
  ArtModel,
  Client,
  CommissionPayment,
  HistoricalCommission,
  ContactLogEntry,
  DeliveryRecord,
  Expense,
  InventoryItem,
  InventoryMovement,
  LaborEntry,
  Mold,
  Payment,
  ProductionStep,
  Project,
  ProjectFile,
  Purchase,
  Quote,
  Seller,
  Supplier,
  TechSheet,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
const tbl = (name: string) => (supabase as any).from(name);

const d = (v: string | undefined | null) => (v ? v : null);
const s = (v: string | null | undefined) => v ?? "";
const n = (v: number | null | undefined) => Number(v ?? 0);

export interface StoreData {
  supplierPayments?: import("./supplier-payments").SupplierPayment[];
  supplierPaymentsError?: string;
  clients: Client[];
  projects: Project[];
  expenses: Expense[];
  quotes: Quote[];
  molds: Mold[];
  techSheets: TechSheet[];
  sellers: Seller[];
  commissionPayments: CommissionPayment[];
  historicalCommissions: HistoricalCommission[];
  laborEntries: LaborEntry[];
  inventory: InventoryItem[];
  movements: InventoryMovement[];
  artModels: ArtModel[];
  productionSteps: ProductionStep[];
  suppliers: Supplier[];
  purchases: Purchase[];
}

export const emptyData: StoreData = {
  clients: [],
  projects: [],
  expenses: [],
  quotes: [],
  molds: [],
  techSheets: [],
  sellers: [],
  commissionPayments: [],
  historicalCommissions: [],
  laborEntries: [],
  inventory: [],
  movements: [],
  artModels: [],
  productionSteps: [],
  suppliers: [],
  purchases: [],
};

/* ---------------- lectura ---------------- */

async function all(table: string, order = "created_at") {
  const { data, error } = await tbl(table).select("*").order(order, { ascending: false });
  if (error) throw new Error(`${table}: ${error.message}`);
  return (data ?? []) as any[];
}

export async function loadAll(): Promise<StoreData> {
  const [
    clients,
    history,
    sellers,
    quotes,
    projects,
    payments,
    files,
    deliveries,
    steps,
    costs,
    labor,
    commissions,
    historicalCommissions,
    materials,
    movements,
    molds,
    techSheets,
    artModels,
    suppliers,
    purchases,
  ] = await Promise.all([
    all("clients"),
    all("contact_history"),
    all("sellers"),
    all("quotes"),
    all("projects"),
    all("customer_payments"),
    all("project_files"),
    all("delivery_records"),
    all("production_steps"),
    all("cost_entries"),
    all("labor_entries"),
    all("commission_payments"),
    all("historical_commissions"),
    all("materials"),
    all("inventory_movements"),
    all("molds"),
    all("tech_sheets"),
    all("artwork_models"),
    all("suppliers"),
    all("supplier_purchases"),
  ]);

  return {
    clients: clients.map((r) => ({
      id: r.id,
      code: s(r.code),
      name: r.name,
      phone: s(r.phone),
      whatsapp: s(r.whatsapp),
      organization: s(r.organization),
      city: s(r.city),
      type: r.type,
      interest: s(r.interest),
      stage: r.stage,
      lastContact: s(r.last_contact),
      nextFollowUp: s(r.next_follow_up),
      notes: s(r.notes),
      sellerId: s(r.seller_id),
      history: history
        .filter((h) => h.client_id === r.id)
        .map<ContactLogEntry>((h) => ({
          id: h.id,
          date: s(h.date),
          channel: h.channel,
          note: s(h.note),
        }))
        .sort((a, b) => b.date.localeCompare(a.date)),
    })),
    projects: projects.map((r) => {
      const delivery = deliveries.find((x) => x.project_id === r.id);
      const project: Project = {
        id: r.id,
        code: s(r.code),
        ...(r.sale_method ? { saleMethod: r.sale_method } : {}),
        ...(r.project_kind ? { projectKind: r.project_kind } : {}),
        ...(r.sketch_requirement
          ? {
              sketchRequirement: r.sketch_requirement,
              sketchJustification: s(r.sketch_justification),
            }
          : {}),
        ...(r.quality_checks ? { qualityChecks: r.quality_checks } : {}),
        ...(r.critical_documents ? { criticalDocuments: r.critical_documents } : {}),
        clientId: s(r.client_id),
        quoteId: s(r.quote_id),
        dimensions: s(r.dimensions),
        salesOrigin: r.sales_origin ?? "Sin especificar",
        salesOriginDetail: s(r.sales_origin_detail),
        sellerId: s(r.seller_id),
        moldId: s(r.mold_id),
        name: r.name,
        image: s(r.image),
        workType: r.work_type,
        price: n(r.price),
        advance: n(r.advance),
        startDate: s(r.start_date),
        dueDate: s(r.promised_date) || s(r.due_date),
        promisedDate: s(r.promised_date) || s(r.due_date),
        status: r.status,
        phase: r.phase,
        commissionRate: n(r.commission_rate),
        commissionBasis: r.commission_basis === "profit" ? "profit" : "collections",
        estimatedCost: n(r.estimated_cost),
        notes: s(r.notes),
        payments: payments
          .filter((p) => p.project_id === r.id)
          .map<Payment>((p) => ({
            id: p.id,
            code: s(p.code),
            date: s(p.date),
            amount: n(p.amount),
            method: p.method,
            note: s(p.note),
          }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        files: files
          .filter((f) => f.project_id === r.id)
          .map<ProjectFile>((f) => ({
            id: f.id,
            name: f.name,
            kind: f.kind,
            date: s(f.date),
          })),
      };
      if (delivery) {
        project.delivery = {
          date: s(delivery.date),
          receivedBy: s(delivery.received_by),
          location: s(delivery.location),
          method: delivery.method,
          carrier: s(delivery.carrier),
          photos: (delivery.photos ?? []) as string[],
          notes: s(delivery.notes),
          hasWarranty: !!delivery.has_warranty,
          warrantyMonths: n(delivery.warranty_months),
          documents: {
            originality: !!delivery.doc_originality,
            warranty: !!delivery.doc_warranty,
            deliveryNote: !!delivery.doc_delivery_note,
          },
        };
      }
      return project;
    }),
    expenses: costs.map<Expense>((r) => ({
      ...(r.production_step_id ? { productionStepId: r.production_step_id } : {}),
      scope: r.scope ?? "production",
      id: r.id,
      projectId: s(r.project_id),
      date: s(r.date),
      stage: r.stage,
      category: s(r.category),
      concept: s(r.concept),
      quantity: n(r.quantity),
      unit: r.unit,
      unitCost: n(r.unit_cost),
      amount: n(r.amount),
      theoreticalQuantity: r.theoretical_quantity == null ? 0 : n(r.theoretical_quantity),
      wasteQuantity: r.waste_quantity == null ? 0 : n(r.waste_quantity),
      supplier: s(r.supplier),
      notes: s(r.notes),
      receipt: s(r.receipt),
    })),
    quotes: quotes.map<Quote>((r) => ({
      id: r.id,
      code: s(r.code),
      clientId: s(r.client_id),
      sellerId: s(r.seller_id),
      salesOrigin: r.sales_origin ?? "Sin especificar",
      salesOriginDetail: s(r.sales_origin_detail),
      dimensions: s(r.dimensions),
      workName: r.work_name,
      workType: r.work_type,
      description: s(r.description),
      date: s(r.date),
      materialsCost: n(r.materials_cost),
      laborCost: n(r.labor_cost),
      moldCost: n(r.mold_cost),
      otherCost: n(r.other_cost),
      indirectPercent: n(r.indirect_percent),
      multiplier: n(r.multiplier),
      manualPrice: r.manual_price == null ? null : n(r.manual_price),
      advancePercent: n(r.advance_percent),
      commissionPercent: n(r.commission_percent),
      status: r.status,
      projectId: s(r.project_id),
    })),
    molds: molds.map<Mold>((r) => ({
      id: r.id,
      name: r.name,
      image: s(r.image),
      sculpture: s(r.sculpture),
      size: s(r.size),
      madeOn: s(r.made_on),
      cost: n(r.cost),
      estimatedCopies: n(r.estimated_copies),
      copiesMade: n(r.copies_made),
      status: r.status,
    })),
    techSheets: techSheets.map<TechSheet>((r) => ({
      id: r.id,
      name: r.name,
      size: s(r.size),
      workType: r.work_type,
      items: (r.items ?? []) as TechSheet["items"],
      workDays: n(r.work_days),
      finishing: s(r.finishing),
      averageCost: n(r.average_cost),
      producedCount: n(r.produced_count),
    })),
    sellers: sellers.map<Seller>((r) => ({
      id: r.id,
      name: r.name,
      role: s(r.role),
      commissionRate: n(r.commission_rate),
      phone: s(r.phone),
      notes: s(r.notes),
    })),
    historicalCommissions: historicalCommissions.map(mapHistoricalCommission),
    commissionPayments: commissions.map(mapCommissionPayment),
    laborEntries: labor.map<LaborEntry>((r) => ({
      ...(r.production_step_id ? { productionStepId: r.production_step_id } : {}),
      id: r.id,
      projectId: s(r.project_id),
      person: s(r.person),
      role: r.role,
      stage: r.stage,
      date: s(r.date),
      quantity: n(r.quantity),
      unit: r.unit,
      rate: n(r.rate),
      amount: n(r.amount),
      notes: s(r.notes),
    })),
    inventory: materials.map<InventoryItem>((r) => ({
      id: r.id,
      material: r.material,
      unit: r.unit,
      purchasedQty: n(r.purchased_qty),
      availableQty: n(r.available_qty),
      unitCost: n(r.unit_cost),
      supplier: s(r.supplier),
      date: s(r.date),
      minStock: n(r.min_stock),
    })),
    movements: movements.map<InventoryMovement>((r) => ({
      id: r.id,
      itemId: r.material_id,
      date: s(r.date),
      type: r.type,
      quantity: n(r.quantity),
      projectId: s(r.project_id),
      note: s(r.note),
    })),
    artModels: artModels.map<ArtModel>((r) => ({
      id: r.id,
      name: r.name,
      size: s(r.size),
      image: s(r.image),
      moldIds: (r.mold_ids ?? []) as string[],
      copiesMade: n(r.copies_made),
      items: (r.items ?? []) as ArtModel["items"],
      avgWorkDays: n(r.avg_work_days),
      averageCost: n(r.average_cost),
      salePrices: (r.sale_prices ?? []) as number[],
      productionDays: n(r.production_days),
    })),
    productionSteps: steps.map<ProductionStep>((r) => ({
      ...(r.progress_percent != null ? { progress: n(r.progress_percent) } : {}),
      ...(r.start_date !== undefined
        ? {
            startDate: s(r.start_date),
            description: s(r.description),
            materials: s(r.materials),
            estimatedCost: n(r.estimated_cost),
            mandatory: !!r.mandatory,
            definitive: !!r.definitive,
          }
        : {}),
      id: r.id,
      projectId: s(r.project_id),
      order: n(r.step_order),
      name: r.name,
      responsible: s(r.responsible),
      plannedDate: s(r.planned_date),
      doneDate: s(r.done_date),
      status: r.status,
      notes: s(r.notes),
    })),
    suppliers: suppliers.map<Supplier>((r) => ({
      id: r.id,
      code: s(r.code),
      name: r.name,
      company: s(r.company),
      phone: s(r.phone),
      supplies: s(r.supplies),
      notes: s(r.notes),
    })),
    purchases: purchases.map<Purchase>((r) => ({
      cancelledAt: s(r.cancelled_at),
      cancellationReason: s(r.cancellation_reason),
      sourceCostId: s(r.source_cost_id),
      sourceLaborId: s(r.source_labor_id),
      id: r.id,
      code: s(r.code),
      supplierId: s(r.supplier_id),
      projectId: s(r.project_id),
      date: s(r.date),
      concept: s(r.concept),
      total: n(r.total),
      paid: n(r.paid),
      dueDate: s(r.due_date),
      notes: s(r.notes),
    })),
  };
}

/* ---------------- escritura (diferencial) ---------------- */

interface Diff {
  upserts: any[];
  deletes: string[];
}

function diffRows(prev: any[], next: any[]): Diff {
  const prevMap = new Map(prev.map((r) => [r.id, JSON.stringify(r)]));
  const nextIds = new Set(next.map((r) => r.id));
  return {
    upserts: next.filter((r) => prevMap.get(r.id) !== JSON.stringify(r)),
    deletes: [...prevMap.keys()].filter((id) => !nextIds.has(id)),
  };
}

async function apply(table: string, diff: Diff, onConflict = "id") {
  if (diff.deletes.length) {
    const { error } = await tbl(table).delete().in("id", diff.deletes);
    if (error) throw new Error(`${table} (eliminar): ${error.message}`);
  }
  if (diff.upserts.length) {
    const { error } = await tbl(table).upsert(diff.upserts, { onConflict });
    if (error) throw new Error(`${table} (guardar): ${error.message}`);
  }
}

/* --- fila por entidad --- */

const clientRow = (c: Client) => ({
  id: c.id,
  code: d(c.code),
  name: c.name,
  phone: c.phone,
  whatsapp: c.whatsapp,
  organization: c.organization,
  city: c.city,
  type: c.type,
  interest: c.interest,
  stage: c.stage,
  last_contact: d(c.lastContact),
  next_follow_up: d(c.nextFollowUp),
  notes: c.notes,
  seller_id: d(c.sellerId),
});

const historyRows = (clients: Client[]) =>
  clients.flatMap((c) =>
    (c.history ?? []).map((h) => ({
      id: h.id,
      client_id: c.id,
      date: d(h.date),
      channel: h.channel,
      note: h.note,
    })),
  );

const projectRow = (p: Project) => ({
  ...(p.saleMethod !== undefined ? { sale_method: p.saleMethod || null } : {}),
  ...(p.projectKind !== undefined ? { project_kind: p.projectKind } : {}),
  ...(p.sketchRequirement !== undefined
    ? { sketch_requirement: p.sketchRequirement, sketch_justification: p.sketchJustification ?? "" }
    : {}),
  ...(p.qualityChecks !== undefined ? { quality_checks: p.qualityChecks } : {}),
  ...(p.criticalDocuments !== undefined ? { critical_documents: p.criticalDocuments } : {}),
  id: p.id,
  code: d(p.code),
  client_id: d(p.clientId),
  quote_id: d(p.quoteId),
  dimensions: d(p.dimensions),
  sales_origin: p.salesOrigin && p.salesOrigin !== "Sin especificar" ? p.salesOrigin : null,
  sales_origin_detail: d(p.salesOriginDetail),
  seller_id: d(p.sellerId),
  mold_id: d(p.moldId),
  name: p.name,
  image: p.image,
  work_type: p.workType,
  price: p.price,
  advance: p.advance,
  start_date: d(p.startDate),
  due_date: d(p.promisedDate || p.dueDate),
  promised_date: d(p.promisedDate || p.dueDate),
  status: p.status,
  phase: p.phase ?? "Pendiente",
  commission_rate: p.commissionRate ?? 0,
  commission_basis: p.commissionBasis ?? "collections",
  estimated_cost: p.estimatedCost ?? 0,
  notes: p.notes,
});

const paymentRows = (projects: Project[]) =>
  projects.flatMap((p) =>
    (p.payments ?? []).map((x) => ({
      id: x.id,
      project_id: p.id,
      code: d(x.code),
      date: d(x.date),
      amount: x.amount,
      method: x.method,
      note: x.note,
    })),
  );

const fileRows = (projects: Project[]) =>
  projects.flatMap((p) =>
    (p.files ?? []).map((f) => ({
      id: f.id,
      project_id: p.id,
      name: f.name,
      kind: f.kind,
      date: d(f.date),
    })),
  );

const deliveryRows = (projects: Project[]) =>
  projects
    .filter((p) => !!p.delivery)
    .map((p) => {
      const x = p.delivery as DeliveryRecord;
      return {
        /** Una acta por obra: usamos el id de la obra como id del acta. */
        id: p.id,
        project_id: p.id,
        date: d(x.date),
        received_by: x.receivedBy,
        location: x.location,
        method: x.method,
        carrier: x.carrier,
        photos: x.photos ?? [],
        notes: x.notes,
        has_warranty: x.hasWarranty,
        warranty_months: x.warrantyMonths,
        doc_originality: x.documents.originality,
        doc_warranty: x.documents.warranty,
        doc_delivery_note: x.documents.deliveryNote,
      };
    });

const quoteRow = (q: Quote) => ({
  id: q.id,
  code: d(q.code),
  client_id: d(q.clientId),
  seller_id: d(q.sellerId),
  sales_origin: q.salesOrigin && q.salesOrigin !== "Sin especificar" ? q.salesOrigin : null,
  sales_origin_detail: d(q.salesOriginDetail),
  dimensions: d(q.dimensions),
  work_name: q.workName,
  work_type: q.workType,
  description: q.description,
  date: d(q.date),
  materials_cost: q.materialsCost,
  labor_cost: q.laborCost,
  mold_cost: q.moldCost,
  other_cost: q.otherCost,
  indirect_percent: q.indirectPercent,
  multiplier: q.multiplier,
  manual_price: q.manualPrice,
  advance_percent: q.advancePercent,
  commission_percent: q.commissionPercent ?? 0,
  status: q.status,
  project_id: d(q.projectId),
});

const expenseRow = (e: Expense) => ({
  ...(e.productionStepId !== undefined ? { production_step_id: d(e.productionStepId) } : {}),
  ...(e.scope === "operating" ? { scope: "operating" } : {}),
  id: e.id,
  project_id: d(e.projectId),
  date: d(e.date),
  stage: e.stage,
  category: e.category,
  concept: e.concept,
  quantity: e.quantity,
  unit: e.unit,
  unit_cost: e.unitCost,
  amount: e.amount,
  theoretical_quantity: e.theoreticalQuantity ?? null,
  waste_quantity: e.wasteQuantity ?? null,
  supplier: e.supplier,
  notes: e.notes,
  receipt: e.receipt ? e.receipt : null,
});

const laborRow = (l: LaborEntry) => ({
  ...(l.productionStepId !== undefined ? { production_step_id: d(l.productionStepId) } : {}),
  id: l.id,
  project_id: d(l.projectId),
  person: l.person,
  role: l.role,
  stage: l.stage,
  date: d(l.date),
  quantity: l.quantity,
  unit: l.unit,
  rate: l.rate,
  amount: l.amount,
  notes: l.notes,
});

const commissionRow = (c: CommissionPayment) => ({
  id: c.id,
  historical_commission_id: d(c.historicalCommissionId),
  seller_id: c.sellerId,
  project_id: d(c.projectId),
  date: d(c.date),
  amount: c.amount,
  method: c.method,
  note: c.note,
});

const materialRow = (i: InventoryItem) => ({
  id: i.id,
  material: i.material,
  unit: i.unit,
  purchased_qty: i.purchasedQty,
  available_qty: i.availableQty,
  unit_cost: i.unitCost,
  supplier: i.supplier,
  date: d(i.date),
  min_stock: i.minStock,
});

const movementRow = (m: InventoryMovement) => ({
  id: m.id,
  material_id: m.itemId,
  project_id: d(m.projectId),
  date: d(m.date),
  type: m.type,
  quantity: m.quantity,
  note: m.note,
});

const stepRow = (x: ProductionStep) => ({
  ...(x.progress !== undefined ? { progress_percent: x.progress } : {}),
  ...(x.startDate !== undefined ? { start_date: d(x.startDate) } : {}),
  ...(x.description !== undefined ? { description: x.description } : {}),
  ...(x.materials !== undefined ? { materials: x.materials } : {}),
  ...(x.estimatedCost !== undefined ? { estimated_cost: x.estimatedCost } : {}),
  ...(x.mandatory !== undefined ? { mandatory: x.mandatory } : {}),
  ...(x.definitive !== undefined ? { definitive: x.definitive } : {}),
  id: x.id,
  project_id: x.projectId,
  step_order: x.order,
  name: x.name,
  responsible: x.responsible,
  planned_date: d(x.plannedDate),
  done_date: d(x.doneDate),
  status: x.status,
  notes: x.notes,
});

const supplierRow = (x: Supplier) => ({
  id: x.id,
  code: d(x.code),
  name: x.name,
  company: x.company,
  phone: x.phone,
  supplies: x.supplies,
  notes: x.notes,
});

const purchaseRow = (x: Purchase) => ({
  id: x.id,
  code: d(x.code),
  supplier_id: d(x.supplierId),
  project_id: d(x.projectId),
  date: d(x.date),
  concept: x.concept,
  total: x.total,
  paid: x.paid,
  due_date: d(x.dueDate),
  notes: x.notes,
});

const moldRow = (m: Mold) => ({
  id: m.id,
  name: m.name,
  image: m.image,
  sculpture: m.sculpture,
  size: m.size,
  made_on: d(m.madeOn),
  cost: m.cost,
  estimated_copies: m.estimatedCopies,
  copies_made: m.copiesMade,
  status: m.status,
});

const sheetRow = (t: TechSheet) => ({
  id: t.id,
  name: t.name,
  size: t.size,
  work_type: t.workType,
  items: t.items,
  work_days: t.workDays,
  finishing: t.finishing,
  average_cost: t.averageCost,
  produced_count: t.producedCount,
});

const modelRow = (m: ArtModel) => ({
  id: m.id,
  name: m.name,
  size: m.size,
  image: m.image,
  mold_ids: m.moldIds,
  copies_made: m.copiesMade,
  items: m.items,
  avg_work_days: m.avgWorkDays,
  average_cost: m.averageCost,
  sale_prices: m.salePrices,
  production_days: m.productionDays,
});

const sellerRow = (x: Seller) => ({
  id: x.id,
  name: x.name,
  role: x.role,
  commission_rate: x.commissionRate,
  phone: x.phone,
  notes: x.notes,
});

/** Guarda exclusivamente la conversión, en una transacción de la base de datos. */
export async function persistQuoteConversion(
  quote: Quote,
  project: Project,
  steps: ProductionStep[],
) {
  const { data, error } = await (supabase as any).rpc("convert_quote_to_project", {
    p_expected_quote: quoteRow(quote),
    p_project: projectRow(project),
    p_steps: steps.map(stepRow),
  });
  if (error) throw new Error(error.message);
  if (typeof data !== "string" || !data) {
    throw new Error("No se recibió la confirmación. Recargue los datos antes de reintentar.");
  }
  return data;
}

/**
 * Guarda en la base solo lo que cambió entre el estado anterior y el nuevo.
 * El orden respeta las relaciones: primero catálogos, luego obras y sus hijos.
 */
export async function syncData(prev: StoreData, next: StoreData) {
  // Catálogos independientes
  await Promise.all([
    apply("sellers", diffRows(prev.sellers.map(sellerRow), next.sellers.map(sellerRow))),
    apply("molds", diffRows(prev.molds.map(moldRow), next.molds.map(moldRow))),
    apply("tech_sheets", diffRows(prev.techSheets.map(sheetRow), next.techSheets.map(sheetRow))),
    apply("artwork_models", diffRows(prev.artModels.map(modelRow), next.artModels.map(modelRow))),
    apply("suppliers", diffRows(prev.suppliers.map(supplierRow), next.suppliers.map(supplierRow))),
    apply("materials", diffRows(prev.inventory.map(materialRow), next.inventory.map(materialRow))),
  ]);

  await apply("clients", diffRows(prev.clients.map(clientRow), next.clients.map(clientRow)));

  // Cotizaciones antes de las obras (la obra referencia su cotización de origen).
  const quotesNoProject = (list: Quote[]) =>
    list.map((q) => ({ ...quoteRow(q), project_id: null }));
  await apply("quotes", diffRows(quotesNoProject(prev.quotes), quotesNoProject(next.quotes)));

  await apply("projects", diffRows(prev.projects.map(projectRow), next.projects.map(projectRow)));

  // Segunda pasada: trazabilidad cotización → obra.
  const linked = next.quotes.filter((q) => q.projectId);
  if (linked.length) {
    const prevLinked = new Map(prev.quotes.map((q) => [q.id, q.projectId ?? ""]));
    const changed = linked.filter((q) => prevLinked.get(q.id) !== q.projectId);
    if (changed.length) {
      await apply("quotes", { upserts: changed.map(quoteRow), deletes: [] });
    }
  }

  await Promise.all([
    apply("customer_payments", diffRows(paymentRows(prev.projects), paymentRows(next.projects))),
    apply("project_files", diffRows(fileRows(prev.projects), fileRows(next.projects))),
    apply("delivery_records", diffRows(deliveryRows(prev.projects), deliveryRows(next.projects))),
    apply(
      "production_steps",
      diffRows(prev.productionSteps.map(stepRow), next.productionSteps.map(stepRow)),
    ),
    apply("contact_history", diffRows(historyRows(prev.clients), historyRows(next.clients))),
    apply("cost_entries", diffRows(prev.expenses.map(expenseRow), next.expenses.map(expenseRow))),
    apply(
      "labor_entries",
      diffRows(prev.laborEntries.map(laborRow), next.laborEntries.map(laborRow)),
    ),
    apply(
      "commission_payments",
      diffRows(
        prev.commissionPayments.map(commissionRow),
        next.commissionPayments.map(commissionRow),
      ),
    ),
    apply(
      "inventory_movements",
      diffRows(prev.movements.map(movementRow), next.movements.map(movementRow)),
    ),
    apply(
      "supplier_purchases",
      diffRows(prev.purchases.map(purchaseRow), next.purchases.map(purchaseRow)),
    ),
  ]);
}

function mapHistoricalCommission(r: any): HistoricalCommission {
  return {
    id: r.id,
    sellerId: s(r.seller_id),
    clientId: s(r.client_id),
    projectId: s(r.project_id),
    clientReference: s(r.client_reference),
    workReference: s(r.work_reference),
    generatedOn: s(r.generated_on),
    total: n(r.total),
    openingPaid: n(r.opening_paid),
    notes: s(r.notes),
  };
}
function mapCommissionPayment(r: any): CommissionPayment {
  return {
    id: r.id,
    sellerId: s(r.seller_id),
    projectId: s(r.project_id),
    historicalCommissionId: s(r.historical_commission_id),
    date: s(r.date),
    amount: n(r.amount),
    method: r.method,
    note: s(r.note),
  };
}
export async function persistHistoricalCommission(
  h: HistoricalCommission,
): Promise<HistoricalCommission> {
  const entry = {
    id: h.id,
    seller_id: h.sellerId,
    client_id: d(h.clientId),
    project_id: d(h.projectId),
    client_reference: h.clientReference.trim(),
    work_reference: h.workReference.trim(),
    generated_on: h.generatedOn,
    total: h.total,
    opening_paid: h.openingPaid,
    notes: h.notes.trim(),
  };
  const { data, error } = await (supabase as any).rpc("register_historical_commission", {
    p_entry: entry,
  });
  if (error) throw new Error(error.message);
  if (!data || data.id !== h.id)
    throw new Error("La base de datos no confirmó el registro histórico.");
  return mapHistoricalCommission(data);
}
export async function persistCommissionPayment(
  payment: CommissionPayment,
): Promise<CommissionPayment> {
  const { data, error } = await (supabase as any).rpc("register_commission_payment", {
    p_payment: commissionRow(payment),
  });
  if (error) throw new Error(error.message);
  if (!data || data.id !== payment.id) throw new Error("La base de datos no confirmó el pago.");
  return mapCommissionPayment(data);
}
export async function removeCommissionPayment(id: string): Promise<void> {
  const { error } = await tbl("commission_payments").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Check additive migration before allowing a new operating expense. */
export async function ensureOperatingCostsReady(): Promise<void> {
  const { error } = await tbl("cost_entries").select("scope").limit(1);
  if (error)
    throw new Error(
      "No se pudo comprobar la configuración de gastos operativos. Falta aplicar la migración o recuperar la conexión.",
    );
}
