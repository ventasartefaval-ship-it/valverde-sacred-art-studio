import { ensureOperatingCostsReady } from "@/lib/supabase-repo";
import { createFileRoute } from "@tanstack/react-router";
import { Paperclip, Pencil, Plus, Search, Trash2 } from "lucide-react";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  costStages,
  costCategories,
  changeCostProject,
  OPERATING_CATEGORIES,
} from "@/lib/cost-config";
import { Textarea } from "@/components/ui/textarea";
import { currency, longDate, todayISO } from "@/lib/format";
import { moldCostPerCopy, projectExpenses, projectLabor, uid, useStore } from "@/lib/store";
import {
  ALL_CATEGORIES,
  LABOR_ROLES,
  UNITS,
  type Expense,
  type LaborEntry,
  type LaborRole,
  type ProductionStage,
  type Unit,
} from "@/lib/types";

export const Route = createFileRoute("/gastos")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { proyecto?: string | undefined; orden?: string | undefined } => ({
    proyecto: typeof search["proyecto"] === "string" ? search["proyecto"] : undefined,
    orden: typeof search["orden"] === "string" ? search["orden"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Costos y Gastos · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Costos y gastos por obra con etapas de producción, materiales granulares, cantidades, unidades de medida y costo total automático.",
      },
      { property: "og:title", content: "Costos y Gastos · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Etapas de escultura, materiales, proveedores y ganancia real por obra.",
      },
    ],
  }),
  component: CostosPage,
});

const emptyExpense = (projectId: string): Expense => ({
  id: uid("e"),
  projectId,
  date: todayISO(),
  stage: "",
  category: "",
  concept: "",
  quantity: 1,
  unit: "Unidad",
  unitCost: 0,
  amount: 0,
  supplier: "",
  notes: "",
});

function CostosPage() {
  const context = Route.useSearch();
  const { productionSteps } = useStore();
  const order = productionSteps.find(
    (s) => s.id === context.orden && s.projectId === context.proyecto,
  );
  const { expenses, projects, molds, laborEntries, saveExpense, deleteExpense } = useStore();
  const [scope, setScope] = useState<"production" | "operating">("production");
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState(context.proyecto ?? "todos");
  const [stageFilter, setStageFilter] = useState("todas");
  const [categoryFilter, setCategoryFilter] = useState("todas");
  const [editing, setEditing] = useState<Expense | null>(null);
  const [errors, setErrors] = useState<
    Partial<Record<"concept" | "projectId" | "quantity" | "unitCost", string>>
  >({});

  const project = (id: string) => projects.find((p) => p.id === id);
  const projectName = (id: string) => project(id)?.name ?? "Sin obra";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses
      .filter((e) => {
        const matchQ =
          !q ||
          [e.concept, e.supplier, e.category, projectName(e.projectId)].some((v) =>
            (v ?? "").toLowerCase().includes(q),
          );
        const matchP = projectFilter === "todos" || e.projectId === projectFilter;
        const matchS = stageFilter === "todas" || e.stage === stageFilter;
        const matchC = categoryFilter === "todas" || e.category === categoryFilter;
        return (e.scope ?? "production") === scope && matchQ && matchP && matchS && matchC;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, projects, query, projectFilter, stageFilter, categoryFilter, scope]);

  const total = filtered.reduce((s, e) => s + e.amount, 0);
  const editingProject = editing ? project(editing.projectId) : undefined;
  const operating = editing?.scope === "operating";
  const editingCategories = operating
    ? OPERATING_CATEGORIES
    : costCategories(editingProject?.workType);
  const editingStages = costStages(editingProject?.workType, editing?.category);
  const filterStages = [
    ...new Set([
      ...projects.flatMap((p) => costStages(p.workType)),
      ...expenses.map((e) => e.stage),
    ]),
  ].filter(Boolean);
  const editingTotal = editing ? editing.quantity * editing.unitCost : 0;

  const submit = async () => {
    if (!editing) return;
    const next: Partial<Record<"concept" | "projectId" | "quantity" | "unitCost", string>> = {};
    if (!editing.concept.trim()) next.concept = "Indique el material o concepto.";
    if (!operating && !editing.projectId) next.projectId = "Seleccione el proyecto.";
    if (!Number.isFinite(editing.quantity) || editing.quantity <= 0)
      next.quantity = "La cantidad debe ser mayor a cero.";
    if (!Number.isFinite(editing.unitCost) || editing.unitCost <= 0)
      next.unitCost = "El costo unitario debe ser mayor a cero.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    if (!editing.category) {
      toast.error("Seleccione una categoría");
      return;
    }
    if (operating) {
      try {
        await ensureOperatingCostsReady();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "No se pudo guardar el gasto");
        return;
      }
    }
    try {
      await saveExpense(editing);
    } catch (error) {
      toast.error(String(error));
      return;
    }
    toast.success("Costo registrado", {
      description: `${editing.concept} · ${currency(editingTotal)}`,
    });
    setEditing(null);
  };

  return (
    <AppShell
      title="Costos y Gastos"
      subtitle={`${filtered.length} registros · total ${currency(total)}`}
      actions={
        <Button
          size="sm"
          onClick={() => {
            setErrors({});
            setEditing({
              ...emptyExpense(scope === "production" ? (context.proyecto ?? "") : ""),
              scope,
              ...(scope === "production" && order
                ? { productionStepId: order.id, stage: order.name }
                : {}),
            });
          }}
        >
          <Plus className="size-4" />{" "}
          <span>{scope === "operating" ? "Nuevo gasto operativo" : "Nuevo costo"}</span>
        </Button>
      }
    >
      <Tabs
        value={scope}
        onValueChange={(v) => {
          setScope(v as typeof scope);
          setProjectFilter("todos");
          setStageFilter("todas");
          setCategoryFilter("todas");
        }}
        className="mb-5"
      >
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="production">Costos de producción</TabsTrigger>
          <TabsTrigger value="operating">Gastos operativos</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="grid gap-3 lg:grid-cols-4">
        <div className="relative lg:col-span-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar material, proveedor u obra"
            className="pl-9"
          />
        </div>
        <Select
          disabled={scope === "operating"}
          value={projectFilter}
          onValueChange={setProjectFilter}
        >
          <SelectTrigger className="w-full">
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
        <Select disabled={scope === "operating"} value={stageFilter} onValueChange={setStageFilter}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas las etapas</SelectItem>
            {filterStages.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas las categorías</SelectItem>
            {(scope === "operating" ? OPERATING_CATEGORIES : ALL_CATEGORIES).map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {scope === "production" &&
          projects.map((p) => {
            const spent = projectExpenses(expenses, p.id);
            const labor = projectLabor(laborEntries, p.id);
            const mold = p.moldId ? molds.find((m) => m.id === p.moldId) : undefined;
            const moldShare = mold ? moldCostPerCopy(mold) : 0;
            const realCost = spent + labor + moldShare;
            return (
              <Card key={p.id} className="gap-0 py-5">
                <CardContent className="px-5">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{p.workType}</p>
                  <div className="gold-rule my-3" />
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Precio acordado</dt>
                      <dd>{currency(p.price)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Materiales y gastos</dt>
                      <dd className="text-destructive">{currency(spent)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Mano de obra</dt>
                      <dd className="text-destructive">{currency(labor)}</dd>
                    </div>
                    {mold && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">Molde amortizado</dt>
                        <dd className="text-destructive">{currency(moldShare)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Costo real</dt>
                      <dd>{currency(realCost)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Ganancia real</dt>
                      <dd className="text-gold">{currency(p.price - realCost)}</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            );
          })}
      </div>

      <Card className="mt-8 overflow-hidden">
        <CardHeader>
          <CardTitle className="font-display text-lg">
            {scope === "operating" ? "Gastos operativos" : "Costos de producción"}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Obra</TableHead>
                  <TableHead>Etapa</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Material o concepto</TableHead>
                  <TableHead className="text-right">Cant.</TableHead>
                  <TableHead>Unidad</TableHead>
                  <TableHead className="text-right">Costo unit.</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap">{longDate(e.date)}</TableCell>
                    <TableCell className="max-w-44 truncate text-muted-foreground">
                      {projectName(e.projectId)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{e.stage}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {e.category}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-56 truncate">
                      {e.concept}
                      {e.receipt && (
                        <Paperclip className="ml-1 inline size-3 text-muted-foreground" />
                      )}
                    </TableCell>
                    <TableCell className="text-right">{e.quantity}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {e.unit}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(e.unitCost)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-destructive">
                      {currency(e.amount)}
                    </TableCell>
                    <TableCell className="max-w-40 truncate text-muted-foreground">
                      {e.supplier}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Editar costo"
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
                        aria-label="Eliminar costo"
                        className="text-destructive hover:text-destructive"
                        onClick={async () => {
                          try {
                            await deleteExpense(e.id);
                          } catch (error) {
                            toast.error(String(error));
                            return;
                          }
                          toast.success("Costo eliminado");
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

      {scope === "production" && <LaborSection />}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && expenses.some((e) => e.id === editing.id)
                ? operating
                  ? "Editar gasto operativo"
                  : "Editar costo"
                : operating
                  ? "Nuevo gasto operativo"
                  : "Nuevo costo"}
            </DialogTitle>
            <DialogDescription>
              El costo total se calcula como cantidad × costo unitario.
            </DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Proyecto</Label>
                <Select
                  disabled={editing.scope === "operating"}
                  value={editing.projectId}
                  onValueChange={(v) =>
                    setEditing(
                      changeCostProject(editing, v, projects.find((p) => p.id === v)?.workType),
                    )
                  }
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
                <Label>Etapa de producción</Label>
                {editing.stage && !editingStages.includes(editing.stage) && (
                  <p className="text-xs text-muted-foreground">
                    Etapa histórica conservada: {editing.stage}. Puede mantenerla o elegir una etapa
                    del tipo actual.
                  </p>
                )}
                <Select
                  disabled={operating || !editing.projectId}
                  value={editing.stage}
                  onValueChange={(v) =>
                    setEditing({ ...editing, stage: v === "__none" ? "" : (v as ProductionStage) })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Sin etapa" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Sin etapa</SelectItem>
                    {editingStages.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Categoría {editingProject ? `(${editingProject.workType})` : ""}</Label>
                <Select
                  value={editing.category}
                  onValueChange={(v) =>
                    setEditing({
                      ...editing,
                      category: v,
                      stage: costStages(editingProject?.workType, v).includes(editing.stage)
                        ? editing.stage
                        : "",
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(editingCategories.includes(editing.category)
                      ? editingCategories
                      : [editing.category, ...editingCategories].filter(Boolean)
                    ).map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Material o concepto</Label>
                <Input
                  value={editing.concept}
                  placeholder="Resina poliéster cristal"
                  onChange={(e) => setEditing({ ...editing, concept: e.target.value })}
                  aria-invalid={!!errors.concept}
                />
                {errors.concept && <p className="text-xs text-destructive">{errors.concept}</p>}
              </div>
              <div className="space-y-2">
                <Label>Cantidad</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.quantity}
                  onChange={(e) => setEditing({ ...editing, quantity: Number(e.target.value) })}
                  aria-invalid={!!errors.quantity}
                />
                {errors.quantity && <p className="text-xs text-destructive">{errors.quantity}</p>}
              </div>
              <div className="space-y-2">
                <Label>Unidad de medida</Label>
                <Select
                  value={editing.unit}
                  onValueChange={(v) => setEditing({ ...editing, unit: v as Unit })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Costo unitario (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.unitCost}
                  onChange={(e) => setEditing({ ...editing, unitCost: Number(e.target.value) })}
                  aria-invalid={!!errors.unitCost}
                />
                {errors.unitCost && <p className="text-xs text-destructive">{errors.unitCost}</p>}
              </div>
              <div className="space-y-2">
                <Label>Proveedor</Label>
                <p className="text-xs text-muted-foreground">
                  En costos nuevos, indicar el proveedor crea automáticamente la cuenta pendiente.
                  Registre los abonos en Proveedores y Pagos.
                </p>
                <Input
                  value={editing.supplier}
                  onChange={(e) => setEditing({ ...editing, supplier: e.target.value })}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Observaciones</Label>
                <Textarea
                  rows={2}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Cantidad teórica prevista</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.theoreticalQuantity ?? 0}
                  onChange={(e) =>
                    setEditing({ ...editing, theoreticalQuantity: Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Merma o desperdicio</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.wasteQuantity ?? 0}
                  onChange={(e) =>
                    setEditing({ ...editing, wasteQuantity: Number(e.target.value) })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Cantidad real consumida imputada al costo: {editing.quantity} {editing.unit}
                  {(editing.theoreticalQuantity ?? 0) > 0 &&
                    ` · teórica ${editing.theoreticalQuantity} · merma ${
                      editing.wasteQuantity ?? 0
                    }`}
                </p>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Foto o comprobante</Label>
                <Input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setEditing({ ...editing, receipt: file.name });
                      toast.success("Comprobante adjuntado (demostración)", {
                        description: file.name,
                      });
                    }
                  }}
                />
                {editing.receipt && (
                  <p className="text-xs text-muted-foreground">
                    <Paperclip className="mr-1 inline size-3" />
                    {editing.receipt}
                  </p>
                )}
              </div>
              <p className="text-sm text-muted-foreground sm:col-span-2">
                Costo total calculado: <span className="text-gold">{currency(editingTotal)}</span>
              </p>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submit}>{operating ? "Guardar gasto" : "Guardar costo"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

const emptyLabor = (projectId: string): LaborEntry => ({
  id: uid("l"),
  projectId,
  person: "",
  role: "Trabajo artístico",
  stage: "",
  date: todayISO(),
  quantity: 1,
  unit: "Jornada",
  rate: 0,
  amount: 0,
  notes: "",
});

function LaborSection() {
  const context = Route.useSearch();
  const { productionSteps } = useStore();
  const order = productionSteps.find(
    (s) => s.id === context.orden && s.projectId === context.proyecto,
  );
  const { laborEntries, projects, saveLaborEntry, deleteLaborEntry } = useStore();
  const [editing, setEditing] = useState<LaborEntry | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"person" | "rate" | "projectId", string>>>(
    {},
  );

  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "Sin obra";
  const total = laborEntries.reduce((s, l) => s + l.amount, 0);
  const editingTotal = editing ? editing.quantity * editing.rate : 0;

  const submit = async () => {
    if (!editing) return;
    const next: Partial<Record<"person" | "rate" | "projectId", string>> = {};
    if (!editing.projectId) next.projectId = "Seleccione el proyecto";
    if (!editing.person.trim()) next.person = "Indique la persona.";
    if (editing.rate <= 0) next.rate = "La tarifa debe ser mayor a cero.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    try {
      await saveLaborEntry(editing);
    } catch (error) {
      toast.error(String(error));
      return;
    }
    toast.success("Mano de obra registrada", {
      description: `${editing.person} · ${currency(editingTotal)}`,
    });
    setEditing(null);
  };

  return (
    <Card className="mt-8 overflow-hidden">
      <CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <CardTitle className="font-display text-lg">
          Mano de obra · total {currency(total)}
        </CardTitle>
        <Button
          size="sm"
          onClick={() => {
            setErrors({});
            setEditing({
              ...emptyLabor(context.proyecto ?? ""),
              ...(order
                ? { productionStepId: order.id, stage: order.name, person: order.responsible }
                : {}),
            });
          }}
        >
          <Plus className="size-4" />{" "}
          <span className="hidden sm:inline">Registrar mano de obra</span>
        </Button>
      </CardHeader>
      <CardContent className="px-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Persona</TableHead>
                <TableHead>Función</TableHead>
                <TableHead>Obra</TableHead>
                <TableHead>Etapa</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead>Unidad</TableHead>
                <TableHead className="text-right">Tarifa</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {laborEntries.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap">{longDate(l.date)}</TableCell>
                  <TableCell className="max-w-44 truncate">{l.person}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-xs">
                      {l.role}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-44 truncate text-muted-foreground">
                    {projectName(l.projectId)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{l.stage}</TableCell>
                  <TableCell className="text-right">{l.quantity}</TableCell>
                  <TableCell className="text-muted-foreground">{l.unit}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{currency(l.rate)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap text-destructive">
                    {currency(l.amount)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Editar mano de obra"
                      onClick={() => {
                        setErrors({});
                        setEditing(l);
                      }}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Eliminar mano de obra"
                      className="text-destructive hover:text-destructive"
                      onClick={async () => {
                        try {
                          await deleteLaborEntry(l.id);
                        } catch (error) {
                          toast.error(String(error));
                          return;
                        }
                        toast.success("Registro eliminado");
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

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Mano de obra</DialogTitle>
            <DialogDescription>
              Permite valorar el tiempo del taller, incluido el trabajo artístico de Fabricio.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Persona</Label>
                <p className="text-xs text-muted-foreground">
                  Los registros nuevos crean su cuenta pendiente automáticamente, sin marcarla como
                  pagada.
                </p>
                <Input
                  value={editing.person}
                  placeholder="Fabricio Valverde"
                  onChange={(e) => setEditing({ ...editing, person: e.target.value })}
                  aria-invalid={!!errors.person}
                />
                {errors.person && <p className="text-xs text-destructive">{errors.person}</p>}
              </div>
              <div className="space-y-2">
                <Label>Función</Label>
                <Select
                  value={editing.role}
                  onValueChange={(v) => setEditing({ ...editing, role: v as LaborRole })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LABOR_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Proyecto</Label>
                <Select
                  value={editing.projectId}
                  onValueChange={(v) =>
                    setEditing(
                      changeCostProject(editing, v, projects.find((p) => p.id === v)?.workType),
                    )
                  }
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
              </div>
              <div className="space-y-2">
                <Label>Etapa</Label>
                {editing.stage &&
                  !costStages(projects.find((p) => p.id === editing.projectId)?.workType).includes(
                    editing.stage,
                  ) && (
                    <p className="text-xs text-muted-foreground">
                      Etapa histórica conservada: {editing.stage}
                    </p>
                  )}
                <Select
                  value={editing.stage}
                  onValueChange={(v) =>
                    setEditing({ ...editing, stage: v === "__none" ? "" : (v as ProductionStage) })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Sin etapa" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Sin etapa</SelectItem>
                    {costStages(projects.find((p) => p.id === editing.projectId)?.workType).map(
                      (s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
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
                <Label>Horas o jornadas</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={editing.quantity}
                  onChange={(e) => setEditing({ ...editing, quantity: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-2">
                <Label>Unidad</Label>
                <Select
                  value={editing.unit}
                  onValueChange={(v) => setEditing({ ...editing, unit: v as LaborEntry["unit"] })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Hora">Hora</SelectItem>
                    <SelectItem value="Jornada">Jornada</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Tarifa (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.rate}
                  onChange={(e) => setEditing({ ...editing, rate: Number(e.target.value) })}
                  aria-invalid={!!errors.rate}
                />
                {errors.rate && <p className="text-xs text-destructive">{errors.rate}</p>}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Observaciones</Label>
                <Textarea
                  rows={2}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                />
              </div>
              <p className="text-sm text-muted-foreground sm:col-span-2">
                Total calculado: <span className="text-gold">{currency(editingTotal)}</span>
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submit}>Guardar registro</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
