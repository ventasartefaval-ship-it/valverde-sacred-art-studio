import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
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
import { mockClients, mockExpenses, mockMolds, mockProjects, mockQuotes, mockTechSheets } from "./mock-data";
import {
  CLIENT_SELLERS,
  QUOTE_SELLERS,
  mockArtModels,
  mockCommissionPayments,
  mockInventory,
  mockLaborEntries,
  mockMovements,
  mockSellers,
  withProjectExtras,
} from "./mock-extra";
import {
  buildSteps,
  mockProductionSteps,
  mockPurchases,
  mockSuppliers,
  withProjectOps,
} from "./mock-ops";
import { quoteMath } from "./quote";
import {
  STATUS_PROGRESS,
  type ArtModel,
  type Client,
  type CommissionPayment,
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

const STORAGE_KEY = "valverde-sacrum-data-v4";
const AUTH_KEY = "valverde-sacrum-auth-v1";

interface Data {
  clients: Client[];
  projects: Project[];
  expenses: Expense[];
  quotes: Quote[];
  molds: Mold[];
  techSheets: TechSheet[];
  sellers: Seller[];
  commissionPayments: CommissionPayment[];
  laborEntries: LaborEntry[];
  inventory: InventoryItem[];
  movements: InventoryMovement[];
  artModels: ArtModel[];
  productionSteps: ProductionStep[];
  suppliers: Supplier[];
  purchases: Purchase[];
}

interface StoreValue extends Data {
  authed: boolean;
  hydrated: boolean;
  login: (email: string) => void;
  logout: () => void;
  saveClient: (client: Client) => void;
  deleteClient: (id: string) => void;
  addContactLog: (clientId: string, entry: Client["history"][number]) => void;
  saveProject: (project: Project) => void;
  deleteProject: (id: string) => void;
  addPayment: (projectId: string, payment: Payment) => void;
  deletePayment: (projectId: string, paymentId: string) => void;
  addProjectFile: (projectId: string, file: ProjectFile) => void;
  deleteProjectFile: (projectId: string, fileId: string) => void;
  saveExpense: (expense: Expense) => void;
  deleteExpense: (id: string) => void;
  saveQuote: (quote: Quote) => void;
  deleteQuote: (id: string) => void;
  convertQuoteToProject: (quoteId: string) => Project | null;
  saveMold: (mold: Mold) => void;
  deleteMold: (id: string) => void;
  saveSeller: (seller: Seller) => void;
  deleteSeller: (id: string) => void;
  addCommissionPayment: (payment: CommissionPayment) => void;
  deleteCommissionPayment: (id: string) => void;
  saveLaborEntry: (entry: LaborEntry) => void;
  deleteLaborEntry: (id: string) => void;
  saveInventoryItem: (item: InventoryItem) => void;
  deleteInventoryItem: (id: string) => void;
  addMovement: (movement: InventoryMovement) => void;
  deleteMovement: (id: string) => void;
  saveProductionStep: (step: ProductionStep) => void;
  deleteProductionStep: (id: string) => void;
  seedProductionSteps: (projectId: string, workType: WorkType, startDate?: string) => void;
  saveSupplier: (supplier: Supplier) => void;
  deleteSupplier: (id: string) => void;
  savePurchase: (purchase: Purchase) => void;
  deletePurchase: (id: string) => void;
  setProjectDelivery: (projectId: string, delivery: DeliveryRecord) => void;
  reset: () => void;
}

const initial: Data = {
  clients: mockClients.map((c, index) => {
    const sellerId = CLIENT_SELLERS[c.id];
    const code = `CLI-${String(index + 1).padStart(4, "0")}`;
    return sellerId ? { ...c, sellerId, code } : { ...c, code };
  }),
  projects: withProjectOps(withProjectExtras(mockProjects)),
  expenses: mockExpenses,
  quotes: mockQuotes.map((q) => {
    const sellerId = QUOTE_SELLERS[q.id];
    const seller = mockSellers.find((s) => s.id === sellerId);
    return sellerId && seller
      ? { ...q, sellerId, commissionPercent: seller.commissionRate }
      : q;
  }),
  molds: mockMolds,
  techSheets: mockTechSheets,
  sellers: mockSellers,
  commissionPayments: mockCommissionPayments,
  laborEntries: mockLaborEntries,
  inventory: mockInventory,
  movements: mockMovements,
  artModels: mockArtModels,
  productionSteps: mockProductionSteps,
  suppliers: mockSuppliers,
  purchases: mockPurchases,
};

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
  const [data, setData] = useState<Data>(initial);
  const dataRef = useRef<Data>(initial);
  const [userId, setUserId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const authed = !!userId;

  const commit = useCallback((next: Data) => {
    dataRef.current = next;
    setData(next);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: session }) => {
      setUserId(session.session?.user?.id ?? null);
      setHydrated(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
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
      login: (email: string) => {
        setAuthed(true);
        try {
          window.localStorage.setItem(AUTH_KEY, "1");
          window.localStorage.setItem("valverde-sacrum-user", email);
        } catch {
          /* ignore */
        }
      },
      logout: () => {
        setAuthed(false);
        try {
          window.localStorage.removeItem(AUTH_KEY);
        } catch {
          /* ignore */
        }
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
        persist({
          ...data,
          projects: upsert(data.projects, {
            ...syncAdvance(project),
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
        persist({
          ...data,
          expenses: upsert(data.expenses, {
            ...expense,
            amount: Number((expense.quantity * expense.unitCost).toFixed(2)),
          }),
        }),
      deleteExpense: (id) =>
        persist({ ...data, expenses: data.expenses.filter((e) => e.id !== id) }),
      saveQuote: (quote) =>
        persist({
          ...data,
          quotes: upsert(data.quotes, {
            ...quote,
            code: quote.code || nextQuoteCode(data.quotes),
          }),
        }),
      deleteQuote: (id) => persist({ ...data, quotes: data.quotes.filter((q) => q.id !== id) }),
      convertQuoteToProject: (quoteId) => {
        const quote = data.quotes.find((q) => q.id === quoteId);
        if (!quote || quote.status !== "Aceptada" || quote.projectId) return null;
        const math = quoteMath(quote);
        const today = new Date().toISOString().slice(0, 10);
        const due = new Date();
        due.setDate(due.getDate() + 60);
        const dueISO = due.toISOString().slice(0, 10);
        const project: Project = {
          id: uid("p"),
          code: nextProjectCode(data.projects),
          quoteId: quote.id,
          clientId: quote.clientId,
          name: quote.workName,
          image: data.projects[0]?.image ?? "",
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
          commissionRate: math.commissionPercent,
          status: "Presupuesto",
          notes: `${quote.description}\n\nOrigen: cotización ${quote.code} · costo real ${Math.round(
            math.realCost,
          )} · comisión comercial ${Math.round(math.commissionCost)} · anticipo sugerido ${Math.round(
            math.advance,
          )}.`,
        };
        persist({
          ...data,
          projects: [project, ...data.projects],
          productionSteps: [
            ...buildSteps(project.id, project.workType, { startDate: today }),
            ...data.productionSteps,
          ],
          quotes: data.quotes.map((q) => (q.id === quoteId ? { ...q, projectId: project.id } : q)),
        });
        return project;
      },
      saveMold: (mold) => persist({ ...data, molds: upsert(data.molds, mold) }),
      deleteMold: (id) => persist({ ...data, molds: data.molds.filter((m) => m.id !== id) }),
      saveSeller: (seller) => persist({ ...data, sellers: upsert(data.sellers, seller) }),
      deleteSeller: (id) => persist({ ...data, sellers: data.sellers.filter((s) => s.id !== id) }),
      addCommissionPayment: (payment) =>
        persist({ ...data, commissionPayments: [payment, ...data.commissionPayments] }),
      deleteCommissionPayment: (id) =>
        persist({
          ...data,
          commissionPayments: data.commissionPayments.filter((x) => x.id !== id),
        }),
      saveLaborEntry: (entry) =>
        persist({
          ...data,
          laborEntries: upsert(data.laborEntries, {
            ...entry,
            amount: Number((entry.quantity * entry.rate).toFixed(2)),
          }),
        }),
      deleteLaborEntry: (id) =>
        persist({ ...data, laborEntries: data.laborEntries.filter((l) => l.id !== id) }),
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
        persist({ ...data, productionSteps: upsert(data.productionSteps, step) }),
      deleteProductionStep: (id) =>
        persist({ ...data, productionSteps: data.productionSteps.filter((s) => s.id !== id) }),
      seedProductionSteps: (projectId, workType, startDate) =>
        persist({
          ...data,
          productionSteps: [
            ...buildSteps(projectId, workType, { startDate }).map((s) => ({
              ...s,
              id: uid("step"),
            })),
            ...data.productionSteps.filter((s) => s.projectId !== projectId),
          ],
        }),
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
        persist({
          ...data,
          projects: data.projects.map((p) => (p.id === projectId ? { ...p, delivery } : p)),
        }),
      reset: () => persist(initial),
    };
  }, [data, authed, hydrated, persist]);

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
  return steps
    .filter((s) => s.projectId === projectId)
    .sort((a, b) => a.order - b.order);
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
  return Math.max(c.total - c.paid, 0);
}

export function purchaseStatus(c: Purchase): PurchaseStatus {
  if (c.paid <= 0) return "Pendiente";
  if (c.paid >= c.total) return "Pagado";
  return "Pago parcial";
}

export function accountsPayable(purchases: Purchase[]) {
  return purchases.reduce((s, c) => s + purchaseBalance(c), 0);
}

export function overduePayables(purchases: Purchase[], today = new Date().toISOString().slice(0, 10)) {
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

  const generated = projects.reduce((s, p) => s + commissionGenerated(p, sellers), 0);
  const paidAll = commissionPayments.reduce((s, x) => s + x.amount, 0);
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
    pendingCommissions: Math.max(generated - paidAll, 0),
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
  const materials = projectExpenses(expenses, p.id);
  const labor = projectLabor(laborEntries, p.id);
  const mold = p.moldId ? molds.find((m) => m.id === p.moldId) : undefined;
  const moldShare = mold ? moldCostPerCopy(mold) : 0;
  const indirect = (materials + labor) * 0.12;
  const commission = commissionGenerated(p, sellers);
  const production = materials + labor + moldShare + indirect;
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
      s + (p.payments ?? []).filter((x) => x.date.slice(0, 7) === month).reduce((t, x) => t + x.amount, 0),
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

  const commissionGeneratedTotal = projects.reduce(
    (s, p) => s + commissionGenerated(p, sellers),
    0,
  );
  const commissionPaidTotal = commissionPayments.reduce((s, x) => s + x.amount, 0);
  const commissionPendingTotal = Math.max(commissionGeneratedTotal - commissionPaidTotal, 0);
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
