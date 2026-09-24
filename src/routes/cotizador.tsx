import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Calculator, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { currency, longDate, todayISO } from "@/lib/format";
import { MULTIPLIERS, percent, quoteMath, VALVERDE_MULTIPLIER } from "@/lib/quote";
import { moldCostPerCopy, uid, useStore } from "@/lib/store";
import {
  QUOTE_STATUSES,
  WORK_TYPES,
  type Quote,
  type QuoteStatus,
  type WorkType,
} from "@/lib/types";

export const Route = createFileRoute("/cotizador")({
  head: () => ({
    meta: [
      { title: "Cotizador · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Cotizador inteligente del taller: costo real, precio mínimo, precio recomendado con la Regla Valverde (costo × 3), markup y margen.",
      },
      { property: "og:title", content: "Cotizador · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content:
          "Calcule esculturas, óleos, murales y restauraciones con markup, margen y anticipo recomendado.",
      },
    ],
  }),
  component: CotizadorPage,
});

const emptyQuote = (clientId: string, count: number): Quote => ({
  id: uid("q"),
  code: `COT-${new Date().getFullYear()}-${String(count + 1).padStart(3, "0")}`,
  clientId,
  workName: "",
  workType: "Escultura",
  description: "",
  date: todayISO(),
  materialsCost: 0,
  laborCost: 0,
  moldCost: 0,
  otherCost: 0,
  indirectPercent: 15,
  multiplier: VALVERDE_MULTIPLIER,
  manualPrice: null,
  advancePercent: 50,
  status: "Borrador",
  sellerId: "",
  commissionPercent: 0,
});

function statusTone(status: QuoteStatus) {
  if (status === "Aceptada") return "border-gold text-gold";
  if (status === "Rechazada") return "border-destructive/50 text-destructive";
  if (status === "Enviada") return "border-border text-foreground";
  return "border-border text-muted-foreground";
}

function Figure({
  label,
  value,
  tone = "default",
  hint,
}: {
  label: string;
  value: string;
  tone?: "default" | "gold" | "muted" | "danger";
  hint?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[0.68rem] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p
        className={
          tone === "gold"
            ? "font-display text-gold text-xl"
            : tone === "danger"
              ? "font-display text-destructive text-xl"
              : tone === "muted"
                ? "font-display text-muted-foreground text-xl"
                : "font-display text-xl"
        }
      >
        {value}
      </p>
      {hint && <p className="text-[0.68rem] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function CotizadorPage() {
  const {
    quotes, clients, molds, sellers, saveQuote, deleteQuote,
    convertQuoteToProject, convertingQuoteId, loading, loadError,
  } = useStore();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("todas");
  const [editing, setEditing] = useState<Quote | null>(null);
  const [customMultiplier, setCustomMultiplier] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"workName" | "clientId" | "cost", string>>>(
    {},
  );

  const clientLabel = (id: string) => {
    const c = clients.find((x) => x.id === id);
    return c ? `${c.name} — ${c.organization}` : "Sin cliente";
  };

  const sellerLabel = (id?: string) => {
    const s = sellers.find((x) => x.id === id);
    return s ? `${s.name} · ${s.commissionRate}%` : "Venta directa";
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotes
      .filter((x) => {
        const matchQ =
          !q ||
          [x.workName, x.code, clientLabel(x.clientId)].some((v) => v.toLowerCase().includes(q));
        const matchS = statusFilter === "todas" || x.status === statusFilter;
        return matchQ && matchS;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotes, clients, query, statusFilter]);

  const math = editing ? quoteMath(editing) : null;

  const open = (q: Quote) => {
    setErrors({});
    setCustomMultiplier(MULTIPLIERS.includes(q.multiplier) ? "" : String(q.multiplier));
    setEditing(q);
  };

  const submit = () => {
    if (!editing) return;
    const next: Partial<Record<"workName" | "clientId" | "cost", string>> = {};
    if (!editing.workName.trim()) next.workName = "Indique el nombre de la obra.";
    if (!editing.clientId) next.clientId = "Seleccione el cliente.";
    const direct =
      editing.materialsCost + editing.laborCost + editing.moldCost + editing.otherCost;
    if (direct <= 0) next.cost = "Registre al menos un costo directo mayor a cero.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveQuote(editing);
    toast.success("Cotización guardada", {
      description: `${editing.code} · precio ${currency(quoteMath(editing).finalPrice)}`,
    });
    setEditing(null);
  };

  const convert = async (q: Quote) => {
    try {
      const project = await convertQuoteToProject(q.id);
      if (!project) {
        toast.error("Solo las cotizaciones aceptadas y sin proyecto pueden convertirse");
        return;
      }
      toast.success("Proyecto creado desde la cotización", { description: project.name });
      void navigate({ to: "/proyectos" });
    } catch (err) {
      toast.error("No se pudo confirmar la conversión", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const pendingTotal = filtered
    .filter((q) => q.status === "Borrador" || q.status === "Enviada")
    .reduce((s, q) => s + quoteMath(q).finalPrice, 0);

  return (
    <AppShell
      title="Cotizador"
      subtitle={`${filtered.length} cotizaciones · en proceso ${currency(pendingTotal)}`}
      actions={
        <Button size="sm" onClick={() => open(emptyQuote(clients[0]?.id ?? "", quotes.length))}>
          <Plus className="size-4" /> <span className="hidden sm:inline">Nueva cotización</span>
        </Button>
      }
    >
      <Card className="border-gold/40">
        <CardContent className="grid gap-4 px-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
          <Calculator className="text-gold size-6" />
          <div className="min-w-0">
            <p className="font-display text-lg">Regla Valverde</p>
            <p className="text-sm text-muted-foreground">
              Precio recomendado = Costo real × 3 → markup del 200% sobre el costo y margen de
              66,7% sobre la venta. Puede ajustar el multiplicador o fijar un precio final por valor
              artístico.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar obra, código o cliente"
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todos los estados</SelectItem>
            {QUOTE_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        {filtered.map((q) => {
          const m = quoteMath(q);
          return (
            <Card key={q.id}>
              <CardContent className="space-y-4 px-5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="tracking-brand text-[0.6rem] text-muted-foreground">{q.code}</p>
                    <p className="font-display truncate text-lg">{q.workName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {clientLabel(q.clientId)} · {q.workType} · {longDate(q.date)}
                    </p>
                  </div>
                  <Badge variant="outline" className={`shrink-0 text-xs ${statusTone(q.status)}`}>
                    {q.status}
                  </Badge>
                </div>

                <div className="gold-rule" />

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <Figure label="Costo real" value={currency(m.realCost)} tone="muted" />
                  <Figure label="Precio mínimo" value={currency(m.minPrice)} tone="muted" />
                  <Figure
                    label="Precio final"
                    value={currency(m.finalPrice)}
                    tone="gold"
                    hint={q.manualPrice ? "precio fijado a mano" : `×${q.multiplier}`}
                  />
                  <Figure label="Ganancia" value={currency(m.profit)} />
                  <Figure label="Markup" value={percent(m.markup)} />
                  <Figure label="Margen" value={percent(m.margin)} />
                  <Figure
                    label="Comisión"
                    value={currency(m.commissionCost)}
                    tone="muted"
                    hint={sellerLabel(q.sellerId)}
                  />

                </div>

                <p className="text-xs text-muted-foreground">
                  Anticipo recomendado {currency(m.advance)} ({q.advancePercent}%) · saldo{" "}
                  {currency(m.balance)}
                </p>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={convertingQuoteId === q.id}
                    onClick={() => open(q)}
                  >
                    <Pencil className="size-4" /> Editar
                  </Button>
                  {q.status === "Aceptada" && !q.projectId && (
                    <Button
                      size="sm"
                      disabled={!!convertingQuoteId || loading || !!loadError}
                      onClick={() => void convert(q)}
                    >
                      <Sparkles className="size-4" />
                      {convertingQuoteId === q.id ? "Convirtiendo…" : "Convertir en proyecto"}
                    </Button>
                  )}
                  {q.projectId && (
                    <Badge variant="outline" className="border-gold/50 self-center text-xs">
                      Proyecto creado
                    </Badge>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={convertingQuoteId === q.id}
                    onClick={() => {
                      deleteQuote(q.id);
                      toast.success("Cotización eliminada");
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && quotes.some((q) => q.id === editing.id)
                ? "Editar cotización"
                : "Nueva cotización"}
            </DialogTitle>
            <DialogDescription>
              Los cálculos se actualizan en tiempo real con la Regla Valverde.
            </DialogDescription>
          </DialogHeader>

          {editing && math && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Nombre de la obra</Label>
                  <Input
                    value={editing.workName}
                    placeholder="Virgen de 160 cm en fibra patinada"
                    onChange={(e) => setEditing({ ...editing, workName: e.target.value })}
                    aria-invalid={!!errors.workName}
                  />
                  {errors.workName && <p className="text-xs text-destructive">{errors.workName}</p>}
                </div>
                <div className="space-y-2">
                  <Label>Tipo de trabajo</Label>
                  <Select
                    value={editing.workType}
                    onValueChange={(v) => setEditing({ ...editing, workType: v as WorkType })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WORK_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Cliente</Label>
                  <Select
                    value={editing.clientId}
                    onValueChange={(v) => setEditing({ ...editing, clientId: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Seleccione un cliente" />
                    </SelectTrigger>
                    <SelectContent>
                      {clients.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} — {c.organization}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.clientId && <p className="text-xs text-destructive">{errors.clientId}</p>}
                </div>
                <div className="space-y-2">
                  <Label>Estado de la cotización</Label>
                  <Select
                    value={editing.status}
                    onValueChange={(v) => setEditing({ ...editing, status: v as QuoteStatus })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {QUOTE_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Vendedor asignado</Label>
                  <Select
                    value={editing.sellerId || "ninguno"}
                    onValueChange={(v) => {
                      if (v === "ninguno") {
                        setEditing({ ...editing, sellerId: "", commissionPercent: 0 });
                        return;
                      }
                      const seller = sellers.find((s) => s.id === v);
                      setEditing({
                        ...editing,
                        sellerId: v,
                        commissionPercent: seller?.commissionRate ?? 0,
                      });
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ninguno">Sin vendedor (venta directa)</SelectItem>
                      {sellers.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} — {s.commissionRate}%
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Comisión comercial (%)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    step="0.5"
                    value={editing.commissionPercent ?? 0}
                    onChange={(e) =>
                      setEditing({ ...editing, commissionPercent: Number(e.target.value) })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Se considera antes de recomendar el precio para proteger el margen del taller.
                  </p>
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <Label>Descripción</Label>
                  <Textarea
                    rows={2}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <p className="font-display text-lg">Costos directos</p>
                <div className="gold-rule mt-2 mb-4" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Materiales (USD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={editing.materialsCost}
                      onChange={(e) =>
                        setEditing({ ...editing, materialsCost: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Mano de obra (USD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={editing.laborCost}
                      onChange={(e) => setEditing({ ...editing, laborCost: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Molde amortizado (USD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={editing.moldCost}
                      onChange={(e) => setEditing({ ...editing, moldCost: Number(e.target.value) })}
                    />
                    <div className="flex flex-wrap gap-2">
                      {molds.map((m) => (
                        <Button
                          key={m.id}
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-auto rounded-full px-2.5 py-1 text-[0.68rem]"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              moldCost: Number(moldCostPerCopy(m).toFixed(2)),
                            })
                          }
                        >
                          {m.name}: {currency(moldCostPerCopy(m))}/copia
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Otros costos (USD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={editing.otherCost}
                      onChange={(e) => setEditing({ ...editing, otherCost: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Gastos indirectos (% sobre costo directo)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={editing.indirectPercent}
                      onChange={(e) =>
                        setEditing({ ...editing, indirectPercent: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Anticipo recomendado (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={editing.advancePercent}
                      onChange={(e) =>
                        setEditing({ ...editing, advancePercent: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
                {errors.cost && <p className="mt-2 text-xs text-destructive">{errors.cost}</p>}
              </div>

              <div>
                <p className="font-display text-lg">Multiplicador</p>
                <div className="gold-rule mt-2 mb-4" />
                <div className="flex flex-wrap gap-2">
                  {MULTIPLIERS.map((mult) => (
                    <Button
                      key={mult}
                      type="button"
                      size="sm"
                      variant={editing.multiplier === mult ? "default" : "outline"}
                      onClick={() => {
                        setCustomMultiplier("");
                        setEditing({ ...editing, multiplier: mult });
                      }}
                    >
                      ×{mult}
                      {mult === VALVERDE_MULTIPLIER && " · Regla Valverde"}
                    </Button>
                  ))}
                  <Input
                    type="number"
                    min={1}
                    step={0.1}
                    value={customMultiplier}
                    placeholder="Personalizado"
                    className="w-36"
                    onChange={(e) => {
                      setCustomMultiplier(e.target.value);
                      const n = Number(e.target.value);
                      if (n > 0) setEditing({ ...editing, multiplier: n });
                    }}
                  />
                </div>

                <div className="mt-4 space-y-2">
                  <Label>Precio final manual (valor artístico / complejidad)</Label>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      type="number"
                      min={0}
                      className="w-44"
                      value={editing.manualPrice ?? ""}
                      placeholder={String(Math.round(math.recommendedPrice))}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          manualPrice: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditing({ ...editing, manualPrice: null })}
                    >
                      Usar precio recomendado
                    </Button>
                  </div>
                </div>
              </div>

              <Card className="border-gold/40 bg-accent/30">
                <CardContent className="grid grid-cols-2 gap-4 px-5 sm:grid-cols-3 lg:grid-cols-5">
                  <Figure label="Costo directo" value={currency(math.directCost)} tone="muted" />
                  <Figure
                    label="Gastos indirectos"
                    value={currency(math.indirectCost)}
                    tone="muted"
                  />
                  <Figure label="Costo real total" value={currency(math.realCost)} />
                  <Figure
                    label="Comisión comercial"
                    value={currency(math.commissionCost)}
                    tone="muted"
                    hint={`${math.commissionPercent}% sobre la venta`}
                  />
                  <Figure label="Costo total estimado" value={currency(math.totalCost)} />

                  <Figure label="Precio mínimo" value={currency(math.minPrice)} tone="muted" />
                  <Figure
                    label="Precio recomendado"
                    value={currency(math.recommendedPrice)}
                    tone="gold"
                    hint={`costo real × ${editing.multiplier}`}
                  />
                  <Figure label="Precio final" value={currency(math.finalPrice)} tone="gold" />
                  <Figure label="Ganancia estimada" value={currency(math.profit)} />
                  <Figure label="Markup sobre costo" value={percent(math.markup)} />
                  <Figure label="Margen sobre venta" value={percent(math.margin)} />
                  <Figure label="Anticipo recomendado" value={currency(math.advance)} />
                  <Figure label="Saldo pendiente" value={currency(math.balance)} tone="muted" />
                </CardContent>
              </Card>

              {math.belowMinimum && (
                <p className="text-sm text-destructive">
                  El precio final está por debajo del precio mínimo del taller (
                  {currency(math.minPrice)}).
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submit}>Guardar cotización</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
