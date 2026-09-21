import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { mockClients, mockExpenses, mockMolds, mockProjects, mockQuotes, mockTechSheets } from "./mock-data";
import { quoteMath } from "./quote";
import {
  STATUS_PROGRESS,
  type Client,
  type Expense,
  type Mold,
  type Payment,
  type Project,
  type Quote,
  type TechSheet,
} from "./types";

const STORAGE_KEY = "valverde-sacrum-data-v2";
const AUTH_KEY = "valverde-sacrum-auth-v1";

interface Data {
  clients: Client[];
  projects: Project[];
  expenses: Expense[];
  quotes: Quote[];
  molds: Mold[];
  techSheets: TechSheet[];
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
  saveExpense: (expense: Expense) => void;
  deleteExpense: (id: string) => void;
  saveQuote: (quote: Quote) => void;
  deleteQuote: (id: string) => void;
  convertQuoteToProject: (quoteId: string) => Project | null;
  saveMold: (mold: Mold) => void;
  deleteMold: (id: string) => void;
  reset: () => void;
}

const initial: Data = {
  clients: mockClients,
  projects: mockProjects,
  expenses: mockExpenses,
  quotes: mockQuotes,
  molds: mockMolds,
  techSheets: mockTechSheets,
};

const StoreContext = createContext<StoreValue | null>(null);

export function uid(prefix = "id") {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(initial);
  const [authed, setAuthed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setData({ ...initial, ...(JSON.parse(raw) as Data) });
      setAuthed(window.localStorage.getItem(AUTH_KEY) === "1");
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  const persist = useCallback((next: Data) => {
    setData(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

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
      saveClient: (client) => persist({ ...data, clients: upsert(data.clients, client) }),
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
        persist({ ...data, projects: upsert(data.projects, syncAdvance(project)) }),
      deleteProject: (id) =>
        persist({
          ...data,
          projects: data.projects.filter((p) => p.id !== id),
          expenses: data.expenses.filter((e) => e.projectId !== id),
        }),
      addPayment: (projectId, payment) =>
        persist({
          ...data,
          projects: data.projects.map((p) =>
            p.id === projectId
              ? syncAdvance({
                  ...p,
                  payments: [...p.payments, payment].sort((a, b) => a.date.localeCompare(b.date)),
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
      saveQuote: (quote) => persist({ ...data, quotes: upsert(data.quotes, quote) }),
      deleteQuote: (id) => persist({ ...data, quotes: data.quotes.filter((q) => q.id !== id) }),
      convertQuoteToProject: (quoteId) => {
        const quote = data.quotes.find((q) => q.id === quoteId);
        if (!quote || quote.status !== "Aceptada" || quote.projectId) return null;
        const math = quoteMath(quote);
        const today = new Date().toISOString().slice(0, 10);
        const due = new Date();
        due.setDate(due.getDate() + 60);
        const project: Project = {
          id: uid("p"),
          clientId: quote.clientId,
          name: quote.workName,
          image: data.projects[0]?.image ?? "",
          workType: quote.workType,
          price: Math.round(math.finalPrice),
          advance: 0,
          payments: [],
          startDate: today,
          dueDate: due.toISOString().slice(0, 10),
          status: "Presupuesto",
          notes: `${quote.description}\n\nOrigen: cotización ${quote.code} · costo real ${Math.round(
            math.realCost,
          )} · anticipo sugerido ${Math.round(math.advance)}.`,
        };
        persist({
          ...data,
          projects: [project, ...data.projects],
          quotes: data.quotes.map((q) => (q.id === quoteId ? { ...q, projectId: project.id } : q)),
        });
        return project;
      },
      saveMold: (mold) => persist({ ...data, molds: upsert(data.molds, mold) }),
      deleteMold: (id) => persist({ ...data, molds: data.molds.filter((m) => m.id !== id) }),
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

export function useMetrics() {
  const { clients, projects, expenses, quotes, molds } = useStore();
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
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const totalCollected = projects.reduce((s, p) => s + projectCollected(p), 0);

  const pendingQuotes = quotes.filter((q) => q.status === "Borrador" || q.status === "Enviada");
  const upcomingDeliveries = activeProjects
    .filter((p) => p.dueDate <= horizon)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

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
    netProfit: Math.round(incomeMonth) - expensesMonth,
    totalCollected,
    totalExpenses,
    activeProjectList: activeProjects,
    pendingQuotes,
    upcomingDeliveries,
    profitability,
  };
}
