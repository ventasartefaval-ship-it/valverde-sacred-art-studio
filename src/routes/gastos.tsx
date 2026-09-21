import { createFileRoute } from "@tanstack/react-router";
import { Plus, Search, Trash2, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { currency, longDate, todayISO } from "@/lib/format";
import { projectExpenses, uid, useStore } from "@/lib/store";
import { EXPENSE_CATEGORIES, type Expense, type ExpenseCategory } from "@/lib/types";

export const Route = createFileRoute("/gastos")({
  head: () => ({
    meta: [
      { title: "Gastos · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Gastos por obra del taller: materiales, resina y fibra, pintura, lienzo, marcos, moldes, mano de obra y transporte.",
      },
      { property: "og:title", content: "Gastos · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Control de gastos y ganancia real por cada obra sacra del taller.",
      },
    ],
  }),
  component: GastosPage,
});

const emptyExpense = (projectId: string): Expense => ({
  id: uid("e"),
  projectId,
  date: todayISO(),
  concept: "",
  category: "Materiales",
  supplier: "",
  amount: 0,
});

function GastosPage() {
  const { expenses, projects, saveExpense, deleteExpense } = useStore();
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("todos");
  const [categoryFilter, setCategoryFilter] = useState("todas");
  const [editing, setEditing] = useState<Expense | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"concept" | "projectId" | "amount", string>>>({});

  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "Sin obra";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses
      .filter((e) => {
        const matchQ =
          !q ||
          [e.concept, e.supplier, projectName(e.projectId)].some((v) => v.toLowerCase().includes(q));
        const matchP = projectFilter === "todos" || e.projectId === projectFilter;
        const matchC = categoryFilter === "todas" || e.category === categoryFilter;
        return matchQ && matchP && matchC;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, projects, query, projectFilter, categoryFilter]);

  const total = filtered.reduce((s, e) => s + e.amount, 0);

  const submit = () => {
    if (!editing) return;
    const next: Partial<Record<"concept" | "projectId" | "amount", string>> = {};
    if (!editing.concept.trim()) next.concept = "Indique el concepto del gasto.";
    if (!editing.projectId) next.projectId = "Seleccione el proyecto.";
    if (editing.amount <= 0) next.amount = "El valor debe ser mayor a cero.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveExpense(editing);
    toast.success("Gasto registrado", { description: editing.concept });
    setEditing(null);
  };

  return (
    <AppShell
      title="Gastos"
      subtitle={`${filtered.length} registros · total ${currency(total)}`}
      actions={
        <Button
          size="sm"
          onClick={() => {
            setErrors({});
            setEditing(emptyExpense(projects[0]?.id ?? ""));
          }}
        >
          <Plus className="size-4" /> <span className="hidden sm:inline">Nuevo gasto</span>
        </Button>
      }
    >
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar concepto, proveedor u obra"
            className="pl-9"
          />
        </div>
        <Select value={projectFilter} onValueChange={setProjectFilter}>
          <SelectTrigger className="w-full lg:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas las obras</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-full lg:w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas las categorías</SelectItem>
            {EXPENSE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {projects.map((p) => {
          const spent = projectExpenses(expenses, p.id);
          return (
            <Card key={p.id} className="gap-0 py-5">
              <CardContent className="px-5">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <div className="gold-rule my-3" />
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Precio acordado</dt>
                    <dd>{currency(p.price)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Total de gastos</dt>
                    <dd className="text-destructive">{currency(spent)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Ganancia real</dt>
                    <dd className="text-gold">{currency(p.price - spent)}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="mt-8 overflow-hidden">
        <CardHeader>
          <CardTitle className="font-display text-lg">Registro de gastos</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Concepto</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Obra</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap">{longDate(e.date)}</TableCell>
                    <TableCell className="max-w-56 truncate">{e.concept}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {e.category}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-40 truncate text-muted-foreground">
                      {e.supplier}
                    </TableCell>
                    <TableCell className="max-w-48 truncate text-muted-foreground">
                      {projectName(e.projectId)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-destructive">
                      {currency(e.amount)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Editar gasto"
                        onClick={() => {
                          setErrors({});
                          setEditing(e);
                        }}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Eliminar gasto"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          deleteExpense(e.id);
                          toast.success("Gasto eliminado");
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && expenses.some((e) => e.id === editing.id) ? "Editar gasto" : "Nuevo gasto"}
            </DialogTitle>
            <DialogDescription>Gasto asociado a una obra del taller.</DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Proyecto</Label>
                <Select
                  value={editing.projectId}
                  onValueChange={(v) => setEditing({ ...editing, projectId: v })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Seleccione la obra" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.projectId && <p className="text-xs text-destructive">{errors.projectId}</p>}
              </div>
              <div className="space-y-2">
                <Label>Fecha</Label>
                <Input
                  type="date"
                  value={editing.date}
                  onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Categoría</Label>
                <Select
                  value={editing.category}
                  onValueChange={(v) => setEditing({ ...editing, category: v as ExpenseCategory })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Concepto</Label>
                <Input
                  value={editing.concept}
                  onChange={(e) => setEditing({ ...editing, concept: e.target.value })}
                  aria-invalid={!!errors.concept}
                />
                {errors.concept && <p className="text-xs text-destructive">{errors.concept}</p>}
              </div>
              <div className="space-y-2">
                <Label>Proveedor</Label>
                <Input
                  value={editing.supplier}
                  onChange={(e) => setEditing({ ...editing, supplier: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Valor (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  value={editing.amount}
                  onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })}
                  aria-invalid={!!errors.amount}
                />
                {errors.amount && <p className="text-xs text-destructive">{errors.amount}</p>}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submit}>Guardar gasto</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
