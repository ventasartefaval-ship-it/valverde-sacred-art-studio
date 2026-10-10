import { supplierBalance } from "./supplier-account";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import { projectProductionCosts, type CommissionCostData } from "./project-costs";
import { supabase } from "@/integrations/supabase/client";
import {
  commissionAccounts,
  commissionTotals,
  validateCommissionPayment,
  validateHistoricalCommission,
  commissionGenerated,
  commissionPaid,
  commissionStatus,
  rateOf,
  sellerReport,
} from "./commissions";
import {
  nextClientCode,
  nextPaymentCode,
  nextProjectCode,
  nextPurchaseCode,
  nextQuoteCode,
  nextSupplierCode,
} from "./codes";
import { buildSteps } from "./mock-ops";
import { quoteMath } from "./quote";
import {
  emptyData,
  loadAll,
  persistQuoteConversion,
  persistHistoricalCommission,
  persistCommissionPayment,
  removeCommissionPayment,
  syncData,
  type StoreData,
} from "./supabase-repo";
import {
  STATUS_PROGRESS,
  type ArtModel,
  type Client,
  type CommissionPayment,
  type HistoricalCommission,
  type DeliveryRecord,
  type Expense,
  type InventoryItem,
  type InventoryMovement,
  type LaborEntry,
  type Mold,
  type Payment,
  type ProductionStep,
  type Project,
  type ProjectFile,
  type Purchase,
  type PurchaseStatus,
  type Quote,
  type Seller,
  type Supplier,
  type TechSheet,
  type WorkType,
} from "./types";

type Data = StoreData;

interface StoreValue extends Data {
  authed: boolean;
  hydrated: boolean;
  loading: boolean;
  loadError: string | null;
  userEmail: string;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  saveClient: (client: Client) => void;
  deleteClient: (id: string) => void;
  addContactLog: (clientId: string, entry: Client["history"][number]) => void;
  saveProject: (project: Project) => Promise<void>;
  deleteProject: (id: string) => void;
  addPayment: (projectId: string, payment: Payment) => void;
  deletePayment: (projectId: string, paymentId: string) => void;
  addProjectFile: (projectId: string, file: ProjectFile) => void;
  deleteProjectFile: (projectId: string, fileId: string) => void;
  saveExpense: (expense: Expense) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  saveQuote: (quote: Quote) => void;
  deleteQuote: (id: string) => void;
  convertingQuoteId: string | null;
  convertQuoteToProject: (quoteId: string) => Promise<Project | null>;
  saveMold: (mold: Mold) => void;
  deleteMold: (id: string) => void;
  saveSeller: (seller: Seller) => void;
  deleteSeller: (id: string) => void;
  addHistoricalCommission: (entry: HistoricalCommission) => Promise<void>;
  addCommissionPayment: (payment: CommissionPayment) => Promise<void>;
  deleteCommissionPayment: (id: string) => Promise<void>;
  saveLaborEntry: (entry: LaborEntry) => Promise<void>;
  deleteLaborEntry: (id: string) => Promise<void>;
  saveInventoryItem: (item: InventoryItem) => void;
  deleteInventoryItem: (id: string) => void;
  addMovement: (movement: InventoryMovement) => void;
  deleteMovement: (id: string) => void;
  saveProductionStep: (step: ProductionStep) => Promise<void>;
  deleteProductionStep: (id: string) => Promise<void>;
  seedProductionSteps: (
    projectId: string,
    workType: WorkType,
    startDate?: string,
  ) => Promise<boolean>;
  saveSupplier: (supplier: Supplier) => void;
  deleteSupplier: (id: string) => void;
  savePurchase: (purchase: Purchase) => void;
  deletePurchase: (id: string) => void;
  setProjectDelivery: (projectId: string, delivery: DeliveryRecord) => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

/** Identificador compatible con las claves UUID de la base de datos. */
export function uid(_prefix = "id") {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(emptyData);
  const dataRef = useRef<Data>(emptyData);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [convertingQuoteId, setConvertingQuoteId] = useState<string | null>(null);
  const conversionInFlight = useRef(false);
  const commissionInFlight = useRef(false);
  const authed = !!userId;

  const commit = useCallback((next: Data) => {
    dataRef.current = next;
    setData(next);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: session }) => {
      setUserId(session.session?.user?.id ?? null);
      setUserEmail(session.session?.user?.email ?? "");
      setHydrated(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
      setUserEmail(session?.user?.email ?? "");
      setHydrated(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      commit(await loadAll());
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [commit]);

  useEffect(() => {
    if (!userId) {
      commit(emptyData);
      setLoadError(null);
      return;
    }
    void refresh();
  }, [userId, refresh, commit]);

  const persist = useCallback(
    (next: Data) => {
      const prev = dataRef.current;
      commit(next);
      syncData(prev, next).catch((err) => {
        commit(prev);
        toast.error("No se pudo guardar en la base de datos", {
          description: err instanceof Error ? err.message : String(err),
        });
      });
    },
    [commit],
  );

  const persistConfirmedChange = useCallback(
    async (next: Data) => {
      await syncData(dataRef.current, next);
      await refresh();
    },
    [refresh],
  );

  const value = useMemo<StoreValue>(() => {
    const upsert = <T extends { id: string }>(list: T[], item: T) =>
      list.some((x) => x.id === item.id)
        ? list.map((x) => (x.id === item.id ? item : x))
        : [item, ...list];

    const syncAdvance = (p: Project): Project => ({
      ...p,
      advance: p.payments.length ? p.payments.reduce((s, x) => s + x.amount, 0) : p.advance,
    });

    return {
      ...data,
      authed,
      hydrated,
      loading,
      loadError,
      userEmail,
      refresh,
      logout: async () => {
        await supabase.auth.signOut();
        commit(emptyData);
      },
      saveClient: (client) =>
        persist({
          ...data,
          clients: upsert(data.clients, {
            ...client,
            code: client.code || nextClientCode(data.clients),
          }),
        }),
      deleteClient: (id) =>
        persist({
          ...data,
          clients: data.clients.filter((c) => c.id !== id),
        }),
      addContactLog: (clientId, entry) =>
        persist({
          ...data,
          clients: data.clients.map((c) =>
            c.id === clientId
              ? { ...c, history: [entry, ...c.history], lastContact: entry.date }
              : c,
          ),
        }),
      saveProject: (project) =>
        persistConfirmedChange({
          ...data,
          projects: upsert(data.projects, {
            ...syncAdvance(project),
            commissionBasis: data.projects.some((p) => p.id === project.id)
              ? (data.projects.find((p) => p.id === project.id)?.commissionBasis ?? "collections")
              : "profit",
            code: project.code || nextProjectCode(data.projects),
          }),
        }),
      deleteProject: (id) =>
        persist({
          ...data,
          projects: data.projects.filter((p) => p.id !== id),
          expenses: data.expenses.filter((e) => e.projectId !== id),
          laborEntries: data.laborEntries.filter((l) => l.projectId !== id),
          commissionPayments: data.commissionPayments.filter((x) => x.projectId !== id),
          productionSteps: data.productionSteps.filter((s) => s.projectId !== id),
        }),
      addPayment: (projectId, payment) =>
        persist({
          ...data,
          projects: data.projects.map((p) =>
            p.id === projectId
              ? syncAdvance({
                  ...p,
                  payments: [
                    ...p.payments,
                    { ...payment, code: payment.code || nextPaymentCode(data.projects) },
                  ].sort((a, b) => a.date.localeCompare(b.date)),
                })
              : p,
          ),
        }),
      deletePayment: (projectId, paymentId) =>
        persist({
          ...data,
          projects: data.projects.map((p) =>
            p.id === projectId
              ? syncAdvance({ ...p, payments: p.payments.filter((x) => x.id !== paymentId) })
              : p,
          ),
        }),
      addProjectFile: (projectId, file) =>
        persist({
          ...data,
          projects: data.projects.map((p) =>
            p.id === projectId ? { ...p, files: [file, ...(p.files ?? [])] } : p,
          ),
        }),
      deleteProjectFile: (projectId, fileId) =>
        persist({
          ...data,
          projects: data.projects.map((p) =>
            p.id === projectId
              ? { ...p, files: (p.files ?? []).filter((f) => f.id !== fileId) }
              : p,
          ),
        }),
      saveExpense: (expense) =>
        persistConfirmedChange({
          ...data,
          expenses: upsert(data.expenses, {
            ...expense,
            amount: Number((expense.quantity * expense.unitCost).toFixed(2)),
          }),
        }),
      deleteExpense: (id) =>
        persistConfirmedChange({ ...data, expenses: data.expenses.filter((e) => e.id !== id) }),
      saveQuote: (quote) =>
        persist({
          ...data,
          quotes: upsert(data.quotes, {
            ...quote,
            code: quote.code || nextQuoteCode(data.quotes),
          }),
        }),
      deleteQuote: (id) => persist({ ...data, quotes: data.quotes.filter((q) => q.id !== id) }),
      convertingQuoteId,
      convertQuoteToProject: async (quoteId) => {
        if (conversionInFlight.current) throw new Error("Ya hay una conversión en curso.");
        if (!userId || loading || loadError) {
          throw new Error("Espere a que se carguen los datos del taller.");
        }
        const snapshot = dataRef.current;
        const quote = snapshot.quotes.find((q) => q.id === quoteId);
        if (!quote || quote.status !== "Aceptada" || quote.projectId) return null;
        const math = quoteMath(quote);
        const today = new Date().toISOString().slice(0, 10);
        const due = new Date();
        due.setDate(due.getDate() + 60);
        const dueISO = due.toISOString().slice(0, 10);
        const project: Project = {
          id: uid("p"),
          code: "", // La transacción asigna el código definitivo sin colisiones entre conversiones.
          quoteId: quote.id,
          projectKind: "commission",
          sketchRequirement: "required",
          clientId: quote.clientId,
          name: quote.workName,
          image: snapshot.projects[0]?.image ?? "",
          workType: quote.workType,
          price: Math.round(math.finalPrice),
          advance: 0,
          payments: [],
          startDate: today,
          dueDate: dueISO,
          promisedDate: dueISO,
          phase: "Pendiente",
          files: [],
          estimatedCost: Math.round(math.totalCost),
          sellerId: quote.sellerId ?? "",
          dimensions: quote.dimensions ?? "",
          salesOrigin: quote.salesOrigin ?? "Sin especificar",
          salesOriginDetail: quote.salesOriginDetail ?? "",
          commissionRate: math.commissionPercent,
          commissionBasis: "profit",
          status: "Presupuesto",
          notes: `${quote.description}\n\nOrigen: cotización ${quote.code} · costo real ${Math.round(
            math.realCost,
          )} · comisión comercial ${Math.round(math.commissionCost)} · anticipo sugerido ${Math.round(
            math.advance,
          )}.`,
        };
        const steps = buildSteps(project.id, project.workType, { startDate: today }).map(
          (step) => ({
            ...step,
            id: uid("step"),
          }),
        );
        conversionInFlight.current = true;
        setConvertingQuoteId(quoteId);
        try {
          project.code = await persistQuoteConversion(quote, project, steps);
          // No se publica ningún cambio local antes de la confirmación de la transacción.
          const current = dataRef.current;
          commit({
            ...current,
            projects: upsert(current.projects, project),
            productionSteps: [
              ...steps,
              ...current.productionSteps.filter((s) => s.projectId !== project.id),
            ],
            quotes: current.quotes.map((q) =>
              q.id === quoteId ? { ...q, projectId: project.id } : q,
            ),
          });
          return project;
        } finally {
          conversionInFlight.current = false;
          setConvertingQuoteId(null);
        }
      },
      saveMold: (mold) => persist({ ...data, molds: upsert(data.molds, mold) }),
      deleteMold: (id) => persist({ ...data, molds: data.molds.filter((m) => m.id !== id) }),
      saveSeller: (seller) => persist({ ...data, sellers: upsert(data.sellers, seller) }),
      deleteSeller: (id) => persist({ ...data, sellers: data.sellers.filter((s) => s.id !== id) }),
      addHistoricalCommission: async (entry) => {
        if (commissionInFlight.current) throw new Error("Hay un guardado de comisión en curso.");
        const current = dataRef.current;
        const issue = validateHistoricalCommission(
          entry,
          current.projects,
          current.sellers,
          current,
        );
        if (issue) throw new Error(issue);
        commissionInFlight.current = true;
        try {
          const saved = await persistHistoricalCommission(entry);
          commit({
            ...dataRef.current,
            historicalCommissions: upsert(dataRef.current.historicalCommissions, saved),
          });
        } finally {
          commissionInFlight.current = false;
        }
      },
      addCommissionPayment: async (payment) => {
        if (commissionInFlight.current) throw new Error("Hay un guardado de comisión en curso.");
        const current = dataRef.current;
        if (!current.commissionPayments.some((p) => p.id === payment.id)) {
          const issue = validateCommissionPayment(
            payment,
            commissionAccounts(
              current.projects,
              current.commissionPayments,
              current.sellers,
              current.historicalCommissions,
              current,
            ),
          );
          if (issue) throw new Error(issue);
        }
        commissionInFlight.current = true;
        try {
          const saved = await persistCommissionPayment(payment);
          commit({
            ...dataRef.current,
            commissionPayments: upsert(dataRef.current.commissionPayments, saved),
          });
        } finally {
          commissionInFlight.current = false;
        }
      },
      deleteCommissionPayment: async (id) => {
        if (commissionInFlight.current) throw new Error("Hay un guardado de comisión en curso.");
        commissionInFlight.current = true;
        try {
          await removeCommissionPayment(id);
          commit({
            ...dataRef.current,
            commissionPayments: dataRef.current.commissionPayments.filter((x) => x.id !== id),
          });
        } finally {
          commissionInFlight.current = false;
        }
      },
      saveLaborEntry: (entry) =>
        persistConfirmedChange({
          ...data,
          laborEntries: upsert(data.laborEntries, {
            ...entry,
            amount: Number((entry.quantity * entry.rate).toFixed(2)),
          }),
        }),
      deleteLaborEntry: (id) =>
        persistConfirmedChange({
          ...data,
          laborEntries: data.laborEntries.filter((l) => l.id !== id),
        }),
      saveInventoryItem: (item) => persist({ ...data, inventory: upsert(data.inventory, item) }),
      deleteInventoryItem: (id) =>
        persist({
          ...data,
          inventory: data.inventory.filter((i) => i.id !== id),
          movements: data.movements.filter((m) => m.itemId !== id),
        }),
      addMovement: (movement) =>
        persist({
          ...data,
          movements: [movement, ...data.movements],
          inventory: data.inventory.map((i) =>
            i.id === movement.itemId
              ? {
                  ...i,
                  purchasedQty:
                    movement.type === "Entrada"
                      ? i.purchasedQty + movement.quantity
                      : i.purchasedQty,
                  availableQty:
                    movement.type === "Entrada"
                      ? i.availableQty + movement.quantity
                      : Math.max(i.availableQty - movement.quantity, 0),
                }
              : i,
          ),
        }),
      deleteMovement: (id) =>
        persist({ ...data, movements: data.movements.filter((m) => m.id !== id) }),
      saveProductionStep: (step) =>
        persistConfirmedChange({
          ...dataRef.current,
          productionSteps: upsert(dataRef.current.productionSteps, step),
        }),
      deleteProductionStep: (id) =>
        persistConfirmedChange({
          ...dataRef.current,
          productionSteps: dataRef.current.productionSteps.filter((s) => s.id !== id),
        }),
      seedProductionSteps: async (projectId, workType, startDate) => {
        if (dataRef.current.productionSteps.some((step) => step.projectId === projectId)) {
          toast.error(
            "La obra ya tiene etapas. Se conservan sus responsables y avances; añada las etapas nuevas individualmente.",
          );
          return false;
        }
        await persistConfirmedChange({
          ...dataRef.current,
          productionSteps: [
            ...buildSteps(projectId, workType, { startDate }).map((s) => ({
              ...s,
              id: uid("step"),
            })),
            ...dataRef.current.productionSteps,
          ],
        });
        return true;
      },
      saveSupplier: (supplier) =>
        persist({
          ...data,
          suppliers: upsert(data.suppliers, {
            ...supplier,
            code: supplier.code || nextSupplierCode(data.suppliers.map((s) => s.code)),
          }),
        }),
      deleteSupplier: (id) =>
        persist({
          ...data,
          suppliers: data.suppliers.filter((s) => s.id !== id),
          purchases: data.purchases.filter((c) => c.supplierId !== id),
        }),
      savePurchase: (purchase) =>
        persist({
          ...data,
          purchases: upsert(data.purchases, {
            ...purchase,
            code: purchase.code || nextPurchaseCode(data.purchases),
          }),
        }),
      deletePurchase: (id) =>
        persist({ ...data, purchases: data.purchases.filter((c) => c.id !== id) }),
      setProjectDelivery: (projectId, delivery) =>
        persistConfirmedChange({
          ...dataRef.current,
          projects: dataRef.current.projects.map((p) =>
            p.id === projectId ? { ...p, delivery } : p,
          ),
        }),
    };
  }, [
    data,
    authed,
    hydrated,
    loading,
    loadError,
    userEmail,
    userId,
    convertingQuoteId,
    refresh,
    commit,
    persist,
    persistConfirmedChange,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore debe usarse dentro de StoreProvider");
  return ctx;
}

/* ---------- derived helpers ---------- */

export function projectCollected(p: Project) {
  return p.payments?.length ? p.payments.reduce((s, x) => s + x.amount, 0) : p.advance;
}

export function projectBalance(p: Project) {
  return Math.max(p.price - projectCollected(p), 0);
}

export function projectPaidPercent(p: Project) {
  if (!p.price) return 0;
  return Math.min(Math.round((projectCollected(p) / p.price) * 100), 100);
}

export function projectExpenses(expenses: Expense[], projectId: string) {
  return expenses.filter((e) => e.projectId === projectId).reduce((s, e) => s + e.amount, 0);
}

export function projectLabor(entries: LaborEntry[], projectId: string) {
  return entries.filter((l) => l.projectId === projectId).reduce((s, l) => s + l.amount, 0);
}

export function moldCostPerCopy(m: Mold) {
  return m.estimatedCopies > 0 ? m.cost / m.estimatedCopies : 0;
}

export function moldRemainingCopies(m: Mold) {
  return Math.max(m.estimatedCopies - m.copiesMade, 0);
}

export function projectProgress(p: Project) {
  return STATUS_PROGRESS[p.status] ?? 0;
}

export function projectRealCost(expenses: Expense[], molds: Mold[], p: Project) {
  const direct = projectExpenses(expenses, p.id);
  const mold = p.moldId ? molds.find((m) => m.id === p.moldId) : undefined;
  return direct + (mold ? moldCostPerCopy(mold) : 0);
}

export function lowStockItems(inventory: InventoryItem[]) {
  return inventory.filter((i) => i.availableQty <= i.minStock);
}

/* ---------- etapas de producción ---------- */

export function projectSteps(steps: ProductionStep[], projectId: string) {
  return steps.filter((s) => s.projectId === projectId).sort((a, b) => a.order - b.order);
}

/** Avance por etapas: terminadas = 100%, en proceso = 50%. */
export function stepsProgress(steps: ProductionStep[], projectId: string) {
  const list = projectSteps(steps, projectId);
  if (!list.length) return null;
  const score = list.reduce(
    (s, x) => s + (x.status === "Terminada" ? 1 : x.status === "En proceso" ? 0.5 : 0),
    0,
  );
  return Math.round((score / list.length) * 100);
}

/* ---------- compras y cuentas por pagar ---------- */

export function purchaseBalance(c: Purchase) {
  return supplierBalance(c);
}

export function purchaseStatus(c: Purchase): PurchaseStatus {
  if (c.cancelledAt) return "Anulada";
  if (c.paid <= 0) return "Pendiente";
  if (c.paid >= c.total) return "Pagado";
  return "Pago parcial";
}

export function accountsPayable(purchases: Purchase[]) {
  return purchases.reduce((s, c) => s + purchaseBalance(c), 0);
}

export function overduePayables(
  purchases: Purchase[],
  today = new Date().toISOString().slice(0, 10),
) {
  return purchases.filter((c) => purchaseBalance(c) > 0 && c.dueDate && c.dueDate < today);
}

/* ---------- flujo de caja (distinto de la utilidad) ---------- */

export interface CashFlowRange {
  from: string;
  to: string;
}

export interface CashFlowResult extends CashFlowRange {
  collected: number;
  paidPurchases: number;
  paidCommissions: number;
  paidOut: number;
  net: number;
  receivable: number;
  payable: number;
  pendingCommissions: number;
  entries: {
    date: string;
    concept: string;
    kind: "Ingreso" | "Egreso";
    amount: number;
    code?: string | undefined;
  }[];
}

const inRange = (date: string, r: CashFlowRange) => !!date && date >= r.from && date <= r.to;

export function cashFlow(
  range: CashFlowRange,
  projects: Project[],
  purchases: Purchase[],
  commissionPayments: CommissionPayment[],
  sellers: Seller[],
  historicalCommissions: HistoricalCommission[] = [],
  costs?: CommissionCostData,
): CashFlowResult {
  const entries: CashFlowResult["entries"] = [];

  let collected = 0;
  projects.forEach((p) => {
    (p.payments ?? []).forEach((pay) => {
      if (!inRange(pay.date, range)) return;
      collected += pay.amount;
      entries.push({
        date: pay.date,
        concept: `Cobro · ${p.name}`,
        kind: "Ingreso",
        amount: pay.amount,
        code: pay.code,
      });
    });
  });

  let paidPurchases = 0;
  purchases.forEach((c) => {
    if (!inRange(c.date, range) || c.paid <= 0) return;
    paidPurchases += c.paid;
    entries.push({
      date: c.date,
      concept: `Compra · ${c.concept}`,
      kind: "Egreso",
      amount: c.paid,
      code: c.code,
    });
  });

  let paidCommissions = 0;
  commissionPayments.forEach((x) => {
    if (!inRange(x.date, range)) return;
    paidCommissions += x.amount;
    const seller = sellers.find((s) => s.id === x.sellerId);
    entries.push({
      date: x.date,
      concept: `Comisión · ${seller?.name ?? "vendedor"}`,
      kind: "Egreso",
      amount: x.amount,
    });
  });

  const totals = commissionTotals(
    commissionAccounts(projects, commissionPayments, sellers, historicalCommissions, costs),
  );
  const paidOut = paidPurchases + paidCommissions;

  return {
    ...range,
    collected,
    paidPurchases,
    paidCommissions,
    paidOut,
    net: collected - paidOut,
    receivable: projects.reduce((s, p) => s + projectBalance(p), 0),
    payable: accountsPayable(purchases),
    pendingCommissions: totals.pending,
    entries: entries.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

export interface ProjectFinance {
  project: Project;
  materials: number;
  labor: number;
  moldShare: number;
  indirect: number;
  commission: number;
  totalCost: number;
  estimatedCost: number;
  variance: number;
  variancePercent: number;
  grossProfit: number;
  netProfit: number;
  netMargin: number;
}

/** Rentabilidad real de una obra, separando costos de producción y costo comercial. */
export function projectFinance(
  p: Project,
  expenses: Expense[],
  molds: Mold[],
  laborEntries: LaborEntry[],
  sellers: Seller[],
): ProjectFinance {
  const costs = { expenses, molds, laborEntries };
  const { materials, labor, moldShare, indirect, production } = projectProductionCosts(p, costs);
  const commission = commissionGenerated(p, sellers, costs);
  const totalCost = production + commission;
  const estimatedCost = p.estimatedCost ?? 0;
  const variance = totalCost - estimatedCost;
  const grossProfit = p.price - production;
  const netProfit = p.price - totalCost;

  return {
    project: p,
    materials,
    labor,
    moldShare,
    indirect,
    commission,
    totalCost,
    estimatedCost,
    variance,
    variancePercent: estimatedCost > 0 ? (variance / estimatedCost) * 100 : 0,
    grossProfit,
    netProfit,
    netMargin: p.price > 0 ? (netProfit / p.price) * 100 : 0,
  };
}

export function useMetrics() {
  const {
    clients,
    projects,
    expenses,
    quotes,
    molds,
    sellers,
    commissionPayments,
    historicalCommissions,
    laborEntries,
    inventory,
    purchases,
    productionSteps,
  } = useStore();
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const in30 = new Date();
  in30.setDate(in30.getDate() + 30);
  const horizon = in30.toISOString().slice(0, 10);

  const activeProjects = projects.filter((p) => p.status !== "Entregado");
  const receivable = projects.reduce((s, p) => s + projectBalance(p), 0);
  const pendingSales = projects.filter(
    (p) => p.status === "Presupuesto" || projectBalance(p) > 0,
  ).length;
  const followUpsToday = clients
    .filter((c) => c.nextFollowUp && c.nextFollowUp <= today && c.stage !== "No interesado")
    .sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp));
  const overdueFollowUps = followUpsToday.filter((c) => c.nextFollowUp < today).length;

  const incomeMonth = projects.reduce(
    (s, p) =>
      s +
      (p.payments ?? [])
        .filter((x) => x.date.slice(0, 7) === month)
        .reduce((t, x) => t + x.amount, 0),
    0,
  );
  const expensesMonth = expenses
    .filter((e) => e.date.slice(0, 7) === month)
    .reduce((s, e) => s + e.amount, 0);
  const laborMonth = laborEntries
    .filter((l) => l.date.slice(0, 7) === month)
    .reduce((s, l) => s + l.amount, 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const totalLabor = laborEntries.reduce((s, l) => s + l.amount, 0);
  const totalCollected = projects.reduce((s, p) => s + projectCollected(p), 0);

  const pendingQuotes = quotes.filter((q) => q.status === "Borrador" || q.status === "Enviada");
  const upcomingDeliveries = activeProjects
    .filter((p) => p.dueDate <= horizon && p.dueDate >= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const overdueDeliveries = activeProjects
    .filter((p) => p.dueDate < today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const {
    generated: commissionGeneratedTotal,
    paid: commissionPaidTotal,
    pending: commissionPendingTotal,
  } = commissionTotals(
    commissionAccounts(projects, commissionPayments, sellers, historicalCommissions, {
      expenses,
      molds,
      laborEntries,
    }),
  );
  const commissionMonth = commissionPayments
    .filter((x) => x.date.slice(0, 7) === month)
    .reduce((s, x) => s + x.amount, 0);

  const lowStock = lowStockItems(inventory);

  const payable = accountsPayable(purchases);
  const overduePayableList = overduePayables(purchases, today);
  const purchasesPaidMonth = purchases
    .filter((c) => c.date.slice(0, 7) === month)
    .reduce((s, c) => s + c.paid, 0);
  const monthStart = `${month}-01`;
  const monthCash = cashFlow(
    { from: monthStart, to: today },
    projects,
    purchases,
    commissionPayments,
    sellers,
    historicalCommissions,
    { expenses, molds, laborEntries },
  );
  const stepsInProgress = productionSteps.filter((s) => s.status === "En proceso");
  const stoppedSteps = productionSteps.filter((s) => s.status === "Detenida");

  const finance = projects
    .map((p) => projectFinance(p, expenses, molds, laborEntries, sellers))
    .sort((a, b) => b.netProfit - a.netProfit);

  const profitability = projects
    .map((p) => {
      const cost = projectRealCost(expenses, molds, p);
      return {
        project: p,
        cost,
        profit: p.price - cost,
        margin: p.price > 0 ? ((p.price - cost) / p.price) * 100 : 0,
      };
    })
    .sort((a, b) => b.profit - a.profit);

  return {
    pendingSales,
    receivable,
    activeProjects: activeProjects.length,
    followUpsToday,
    overdueFollowUps,
    incomeMonth: Math.round(incomeMonth),
    expensesMonth,
    laborMonth,
    costsMonth: expensesMonth + laborMonth,
    netProfit: Math.round(incomeMonth) - expensesMonth - laborMonth - commissionMonth,
    totalCollected,
    totalExpenses,
    totalLabor,
    activeProjectList: activeProjects,
    pendingQuotes,
    upcomingDeliveries,
    overdueDeliveries,
    commissionGeneratedTotal,
    commissionPaidTotal,
    commissionPendingTotal,
    commissionMonth,
    lowStock,
    payable,
    overduePayableList,
    purchasesPaidMonth,
    monthCash,
    stepsInProgress,
    stoppedSteps,
    finance,
    profitability,
  };
}

/* ---------- commission helpers re-exported for the UI ---------- */

export { commissionGenerated, commissionPaid, commissionStatus, rateOf, sellerReport };
