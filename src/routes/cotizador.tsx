import { PhotoGallery } from "@/components/photos/PhotoGallery";
import { RecordTable } from "@/components/RecordTable";
import { SalesOriginFields } from "@/components/SalesOriginFields";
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
import { longDate, todayISO } from "@/lib/format";
import { MULTIPLIERS, percent, VALVERDE_MULTIPLIER } from "@/lib/quote";
import { quoteSummary, quoteCurrency as currency, validateQuoteNumbers } from "@/lib/quote-summary";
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
          "Cotizador del taller: costo de producción, precio base Valverde, comisión, precio sugerido y ganancia estimada.",
      },
      { property: "og:title", content: "Cotizador · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content:
          "Calcule el precio de sus obras con costos, comisión y anticipo claramente separados.",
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
  prominent = false,
}: {
  label: string;
  value: string;
  tone?: "default" | "gold" | "muted" | "danger";
  hint?: string;
  prominent?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[0.68rem] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p
        className={
          prominent
            ? "font-display text-gold text-3xl"
            : tone === "gold"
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

function QuoteSummary({ quote }: { quote: Quote }) {
  const m = quoteSummary(quote);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Figure
          label="Costo de producción"
          value={currency(m.directCost)}
          tone="muted"
          hint="Materiales, mano de obra, molde y otros costos directos"
        />
        <Figure
          label="+ Gastos indirectos"
          value={currency(m.indirectCost)}
          tone="muted"
          hint={`${quote.indirectPercent}% del costo de producción`}
        />
        <Figure label="= Costo real de la obra" value={currency(m.realCost)} />
      </div>
      <Figure
        label="Utilidad antes de comisión"
        value={currency(m.grossProfit)}
        hint={`Venta ${currency(m.finalPrice)} − todos los gastos ${currency(m.realCost)}`}
      />
      <div className="gold-rule" />
      <div className="grid grid-cols-2 gap-4">
        <Figure
          label={`Precio base Valverde (×${m.multiplier})`}
          value={currency(m.basePrice)}
          hint="Costo real × multiplicador, antes de comisión"
        />
        <Figure
          label="Comisión comercial"
          value={currency(m.commissionCost)}
          tone="muted"
          hint={`${m.commissionPercent}% de la utilidad antes de comisión (${currency(m.grossProfit)}); nunca de la venta total`}
        />
      </div>
      <Figure
        label="Precio sugerido de venta"
        value={currency(m.recommendedPrice)}
        tone="gold"
        prominent
        hint={
          m.commissionPercent
            ? "Costos + utilidad objetivo ÷ (1 − porcentaje de comisión)."
            : "Sin comisión: igual al precio base Valverde."
        }
      />
      <div className="grid grid-cols-2 gap-4">
        <Figure
          label="Precio final"
          value={currency(m.finalPrice)}
          tone="gold"
          hint={
            quote.manualPrice && quote.manualPrice > 0
              ? "Ajustado por valor artístico / complejidad"
              : "Se usa el precio sugerido"
          }
        />
        <Figure
          label="Utilidad del taller después de comisión"
          value={currency(m.profit)}
          tone={m.profit < 0 ? "danger" : "default"}
          hint="Precio final − costo real − comisión"
        />
        <Figure
          label="Anticipo recomendado"
          value={currency(m.advance)}
          hint={`${quote.advancePercent}% del precio final`}
        />
        <Figure label="Saldo pendiente" value={currency(m.balance)} tone="muted" />
      </div>
      {!!quote.manualPrice && quote.manualPrice > 0 && (
        <p className="text-xs text-muted-foreground">
          El ajuste manual cambia la comisión y la ganancia. El precio sugerido se mantiene como
          referencia.
        </p>
      )}
      <details className="rounded-sm border border-border p-3">
        <summary className="cursor-pointer text-sm text-muted-foreground">
          Ver análisis financiero
        </summary>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Figure
            label="Markup sobre costo"
            value={percent(m.markup)}
            hint="Ganancia ÷ (costo real + comisión)"
          />
          <Figure
            label="Margen sobre venta"
            value={percent(m.margin)}
            hint="Ganancia ÷ precio final"
          />
          <Figure label="Precio mínimo" value={currency(m.minPrice)} tone="muted" />
        </div>
      </details>
    </div>
  );
}

function CotizadorPage() {
  const {
    quotes,
    clients,
    molds,
    sellers,
    saveQuote,
    deleteQuote,
    convertQuoteToProject,
    convertingQuoteId,
    loading,
    loadError,
  } = useStore();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("todas");
  const [editing, setEditing] = useState<Quote | null>(null);
  const [customMultiplier, setCustomMultiplier] = useState("");
  const [errors, setErrors] = useState<
    Partial<Record<"workName" | "clientId" | "cost" | "numbers", string>>
  >({});

  const clientLabel = (id: string) => {
    const c = clients.find((x) => x.id === id);
    return c ? `${c.name} — ${c.organization}` : "Sin cliente";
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

  const math = editing ? quoteSummary(editing) : null;

  const open = (q: Quote) => {
    setErrors({});
    setCustomMultiplier(MULTIPLIERS.includes(q.multiplier) ? "" : String(q.multiplier));
    setEditing({ ...q, manualPrice: q.manualPrice === 0 ? null : q.manualPrice });
  };

  const submit = () => {
    if (!editing) return;
    const next: Partial<Record<"workName" | "clientId" | "cost" | "numbers", string>> = {};
    if (!editing.workName.trim()) next.workName = "Indique el nombre de la obra.";
    if (!editing.clientId) next.clientId = "Seleccione el cliente.";
    const direct = editing.materialsCost + editing.laborCost + editing.moldCost + editing.otherCost;
    if (direct <= 0) next.cost = "Registre al menos un costo directo mayor a cero.";
    const numberError = validateQuoteNumbers(editing);
    if (numberError) next.numbers = numberError;
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveQuote(editing);
    toast.success("Cotización guardada", {
      description: `${editing.code} · precio ${currency(quoteSummary(editing).finalPrice)}`,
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
    .reduce((s, q) => s + quoteSummary(q).finalPrice, 0);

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
              Precio base Valverde = costo real × multiplicador (×3 por defecto). Si hay comisión,
              el precio sugerido aumenta para cubrirla. Puede ajustar el precio final por valor
              artístico o complejidad.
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

      <RecordTable
        label="Cotizaciones"
        rows={filtered}
        rowKey={(q) => q.id}
        columns={[
          { title: "Código", value: (q) => q.code },
          { title: "Obra", value: (q) => q.workName },
          { title: "Cliente", value: (q) => clientLabel(q.clientId) },
          { title: "Medidas", value: (q) => q.dimensions || "Sin especificar" },
          { title: "Estado", value: (q) => q.status },
          {
            title: "Valor de venta",
            value: (q) => currency(quoteSummary(q).finalPrice),
            numeric: true,
          },
          { title: "Fecha", value: (q) => longDate(q.date) },
          { title: "Origen", value: (q) => q.salesOrigin || "Sin especificar" },
        ]}
        renderDetails={(q) => {
          return (
            <Card key={q.id}>
              <CardContent className="space-y-4 px-5">
                <p className="text-sm">Medidas o formato: {q.dimensions || "Sin especificar"}</p>
                <p className="text-xs text-muted-foreground">
                  Origen: {q.salesOrigin || "Sin especificar"}
                  {q.salesOriginDetail ? ` · ${q.salesOriginDetail}` : ""}
                </p>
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

                <QuoteSummary quote={q} />
                <PhotoGallery kind="quote" entityId={q.id} title="Fotos de referencia" />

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
        }}
      />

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
                <label className="grid gap-2 text-sm">
                  Medidas o formato
                  <Input
                    placeholder="Ej.: 40 × 60 cm; alto × ancho × profundidad"
                    value={editing.dimensions || ""}
                    onChange={(e) => setEditing({ ...editing, dimensions: e.target.value })}
                  />
                </label>
                <div className="col-span-full">
                  <PhotoGallery
                    key={editing.id}
                    kind="quote"
                    entityId={editing.id}
                    title="Fotos de referencia"
                    saved={quotes.some((q) => q.id === editing.id)}
                  />
                </div>
                <SalesOriginFields
                  value={editing}
                  onChange={(value) => setEditing({ ...editing, ...value })}
                />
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
                  <Label htmlFor="quote-commissionPercent">Comisión comercial (%)</Label>
                  <Input
                    id="quote-commissionPercent"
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
                    El precio sugerido aumenta para cubrir esta comisión sin reducir el precio base
                    Valverde.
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
                <p className="font-display text-lg">Costo de producción</p>
                <div className="gold-rule mt-2 mb-4" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="quote-materialsCost">Materiales (USD)</Label>
                    <Input
                      id="quote-materialsCost"
                      type="number"
                      step="0.01"
                      min={0}
                      value={editing.materialsCost}
                      onChange={(e) =>
                        setEditing({ ...editing, materialsCost: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="quote-laborCost">Mano de obra (USD)</Label>
                    <Input
                      id="quote-laborCost"
                      type="number"
                      step="0.01"
                      min={0}
                      value={editing.laborCost}
                      onChange={(e) =>
                        setEditing({ ...editing, laborCost: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="quote-moldCost">Molde amortizado (USD)</Label>
                    <Input
                      id="quote-moldCost"
                      type="number"
                      step="0.01"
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
                    <Label htmlFor="quote-otherCost">Otros costos (USD)</Label>
                    <Input
                      id="quote-otherCost"
                      type="number"
                      step="0.01"
                      min={0}
                      value={editing.otherCost}
                      onChange={(e) =>
                        setEditing({ ...editing, otherCost: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="quote-indirectPercent">
                      Gastos indirectos (% sobre costo de producción)
                    </Label>
                    <Input
                      id="quote-indirectPercent"
                      type="number"
                      min={0}
                      value={editing.indirectPercent}
                      onChange={(e) =>
                        setEditing({ ...editing, indirectPercent: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="quote-advancePercent">Anticipo recomendado (%)</Label>
                    <Input
                      id="quote-advancePercent"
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
                      variant={
                        customMultiplier === "" && editing.multiplier === mult
                          ? "default"
                          : "outline"
                      }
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
                    min={0.01}
                    step="any"
                    aria-label="Multiplicador personalizado"
                    value={customMultiplier}
                    placeholder="Personalizado"
                    className="w-36"
                    onChange={(e) => {
                      setCustomMultiplier(e.target.value);
                      const n = Number(e.target.value);
                      setEditing({
                        ...editing,
                        multiplier: e.target.value === "" ? VALVERDE_MULTIPLIER : n,
                      });
                    }}
                  />
                </div>

                <div className="mt-4 space-y-2">
                  <Label htmlFor="quote-manualPrice">
                    Precio final manual (valor artístico / complejidad)
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="quote-manualPrice"
                      type="number"
                      step="0.01"
                      min={0}
                      className="w-44"
                      value={editing.manualPrice ?? ""}
                      placeholder={math.recommendedPrice.toFixed(2)}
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
                      Usar precio sugerido
                    </Button>
                  </div>
                </div>
              </div>

              {errors.numbers && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.numbers}
                </p>
              )}

              <Card className="border-gold/40 bg-accent/30">
                <CardContent className="px-5">
                  <QuoteSummary quote={editing} />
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
