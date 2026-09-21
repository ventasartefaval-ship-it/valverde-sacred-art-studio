import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { mockClients, mockExpenses, mockProjects } from "./mock-data";
import { STATUS_PROGRESS, type Client, type Expense, type Project } from "./types";

const STORAGE_KEY = "valverde-sacrum-data-v1";
const AUTH_KEY = "valverde-sacrum-auth-v1";

interface Data {
  clients: Client[];
  projects: Project[];
  expenses: Expense[];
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
  saveExpense: (expense: Expense) => void;
  deleteExpense: (id: string) => void;
  reset: () => void;
}

const initial: Data = {
  clients: mockClients,
  projects: mockProjects,
  expenses: mockExpenses,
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
      saveProject: (project) => persist({ ...data, projects: upsert(data.projects, project) }),
      deleteProject: (id) =>
        persist({
          ...data,
          projects: data.projects.filter((p) => p.id !== id),
          expenses: data.expenses.filter((e) => e.projectId !== id),
        }),
      saveExpense: (expense) => persist({ ...data, expenses: upsert(data.expenses, expense) }),
      deleteExpense: (id) =>
        persist({ ...data, expenses: data.expenses.filter((e) => e.id !== id) }),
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

export function projectBalance(p: Project) {
  return Math.max(p.price - p.advance, 0);
}

export function projectExpenses(expenses: Expense[], projectId: string) {
  return expenses.filter((e) => e.projectId === projectId).reduce((s, e) => s + e.amount, 0);
}

export function projectProgress(p: Project) {
  return STATUS_PROGRESS[p.status] ?? 0;
}

export function useMetrics() {
  const { clients, projects, expenses } = useStore();
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  const activeProjects = projects.filter((p) => p.status !== "Entregado");
  const receivable = projects.reduce((s, p) => s + projectBalance(p), 0);
  const pendingSales = projects.filter(
    (p) => p.status === "Presupuesto" || projectBalance(p) > 0,
  ).length;
  const followUpsToday = clients.filter((c) => c.nextFollowUp === today);
  const monthIncome = projects
    .filter((p) => p.startDate.slice(0, 7) <= month)
    .reduce((s, p) => s + (p.advance > 0 && p.startDate.slice(0, 7) === month ? p.advance : 0), 0);
  const incomeMonth = monthIncome || projects.reduce((s, p) => s + p.advance, 0) * 0.35;
  const monthExpenses = expenses
    .filter((e) => e.date.slice(0, 7) === month)
    .reduce((s, e) => s + e.amount, 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const totalCollected = projects.reduce((s, p) => s + p.advance, 0);

  return {
    pendingSales,
    receivable,
    activeProjects: activeProjects.length,
    followUpsToday,
    incomeMonth: Math.round(incomeMonth),
    expensesMonth: monthExpenses,
    netProfit: Math.round(incomeMonth) - monthExpenses,
    totalCollected,
    totalExpenses,
    activeProjectList: activeProjects,
  };
}
