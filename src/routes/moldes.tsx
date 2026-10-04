import { PhotoGallery } from "@/components/photos/PhotoGallery";
import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { currency, longDate, todayISO } from "@/lib/format";
import { OBRA_IMAGES } from "@/lib/mock-data";
import { moldCostPerCopy, moldRemainingCopies, uid, useStore } from "@/lib/store";
import { MOLD_STATUSES, type Mold, type MoldStatus } from "@/lib/types";

export const Route = createFileRoute("/moldes")({
  head: () => ({
    meta: [
      { title: "Moldes y Fichas Técnicas · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Control de moldes del taller con costo amortizado por copia y fichas técnicas de producción con consumos promedio.",
      },
      { property: "og:title", content: "Moldes y Fichas Técnicas · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Costo del molde por copia, copias restantes y consumos promedio por escultura.",
      },
    ],
  }),
  component: MoldesPage,
});

const emptyMold = (): Mold => ({
  id: uid("m"),
  name: "",
  image: OBRA_IMAGES[0] ?? "",
  sculpture: "",
  size: "",
  madeOn: todayISO(),
  cost: 0,
  estimatedCopies: 10,
  copiesMade: 0,
  status: "Nuevo",
});

function moldTone(status: MoldStatus) {
  if (status === "Nuevo") return "border-gold text-gold";
  if (status === "Desgastado") return "border-destructive/50 text-destructive";
  if (status === "Retirado") return "border-border text-muted-foreground";
  return "border-gold/50 text-foreground";
}

function MoldesPage() {
  const { molds, techSheets, projects, saveMold, deleteMold, saveProject } = useStore();
  const [editing, setEditing] = useState<Mold | null>(null);
  const [errors, setErrors] = useState<
    Partial<Record<"name" | "cost" | "estimatedCopies", string>>
  >({});
  const [applyTo, setApplyTo] = useState<Mold | null>(null);
  const [projectId, setProjectId] = useState("");

  const submit = () => {
    if (!editing) return;
    const next: Partial<Record<"name" | "cost" | "estimatedCopies", string>> = {};
    if (!editing.name.trim()) next.name = "Indique el nombre del molde.";
    if (editing.cost <= 0) next.cost = "El costo de fabricación debe ser mayor a cero.";
    if (editing.estimatedCopies <= 0) next.estimatedCopies = "Indique las copias estimadas.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveMold(editing);
    toast.success("Molde guardado", {
      description: `${currency(moldCostPerCopy(editing))} por copia`,
    });
    setEditing(null);
  };

  const applyMold = () => {
    if (!applyTo || !projectId) {
      toast.error("Seleccione un proyecto");
      return;
    }
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    saveProject({ ...project, moldId: applyTo.id });
    toast.success("Costo del molde añadido al proyecto", {
      description: `${currency(moldCostPerCopy(applyTo))} por copia en ${project.name}`,
    });
    setApplyTo(null);
    setProjectId("");
  };

  return (
    <AppShell
      title="Moldes y Fichas Técnicas"
      subtitle={`${molds.length} moldes · ${techSheets.length} fichas de producción`}
      actions={
        <Button
          size="sm"
          onClick={() => {
            setErrors({});
            setEditing(emptyMold());
          }}
        >
          <Plus className="size-4" /> <span className="hidden sm:inline">Nuevo molde</span>
        </Button>
      }
    >
      <Tabs defaultValue="moldes">
        <TabsList>
          <TabsTrigger value="moldes">Moldes</TabsTrigger>
          <TabsTrigger value="fichas">Fichas técnicas</TabsTrigger>
        </TabsList>

        <TabsContent value="moldes" className="mt-6">
          <RecordTable
            label="Moldes"
            rows={molds}
            rowKey={(m) => m.id}
            columns={[
              { title: "Molde", value: (m) => m.name },
              { title: "Medidas", value: (m) => m.size },
              { title: "Estado", value: (m) => m.status },
              { title: "Costo", value: (m) => currency(m.cost) },
              { title: "Copias realizadas", value: (m) => m.copiesMade },
              { title: "Copias previstas", value: (m) => m.estimatedCopies },
            ]}
            renderDetails={(m) => {
              const used = m.estimatedCopies ? (m.copiesMade / m.estimatedCopies) * 100 : 0;
              const linked = projects.filter((p) => p.moldId === m.id);
              return (
                <Card key={m.id} className="overflow-hidden pt-0">
                  <img
                    src={m.image}
                    alt={m.name}
                    loading="lazy"
                    width={1024}
                    height={768}
                    className="h-40 w-full object-cover"
                  />
                  <CardContent className="space-y-4 px-5">
                    <PhotoGallery
                      kind="mold"
                      entityId={m.id}
                      title="Fotografías del molde"
                      initialCategory="Molde"
                    />
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                      <div className="min-w-0">
                        <p className="font-display truncate text-lg">{m.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {m.sculpture} · {m.size} · fabricado {longDate(m.madeOn)}
                        </p>
                      </div>
                      <Badge variant="outline" className={`shrink-0 text-xs ${moldTone(m.status)}`}>
                        {m.status}
                      </Badge>
                    </div>

                    <div className="gold-rule" />

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Costo de fabricación</dt>
                        <dd>{currency(m.cost)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Costo por copia</dt>
                        <dd className="text-gold">{currency(moldCostPerCopy(m))}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Copias estimadas</dt>
                        <dd>{m.estimatedCopies}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Copias realizadas</dt>
                        <dd>{m.copiesMade}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Copias restantes</dt>
                        <dd>{moldRemainingCopies(m)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Uso del molde</dt>
                        <dd>{Math.round(used)}%</dd>
                      </div>
                    </dl>

                    <Progress value={used} className="h-1.5" />

                    {linked.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Amortización aplicada en: {linked.map((p) => p.name).join(", ")}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setApplyTo(m);
                          setProjectId(projects[0]?.id ?? "");
                        }}
                      >
                        Añadir al costo de un proyecto
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setErrors({});
                          setEditing(m);
                        }}
                      >
                        <Pencil className="size-4" /> Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          deleteMold(m.id);
                          toast.success("Molde eliminado");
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
        </TabsContent>

        <TabsContent value="fichas" className="mt-6">
          <RecordTable
            label="Fichas técnicas"
            rows={techSheets}
            rowKey={(t) => t.id}
            columns={[
              { title: "Ficha", value: (t) => t.name },
              { title: "Medidas", value: (t) => t.size },
              { title: "Acabado", value: (t) => t.finishing },
              { title: "Costo promedio", value: (t) => currency(t.averageCost) },
              { title: "Jornadas", value: (t) => t.workDays },
            ]}
            renderDetails={(t) => (
              <Card key={t.id}>
                <CardContent className="space-y-4 px-5">
                  <PhotoGallery
                    kind="sheet"
                    entityId={t.id}
                    title="Fotografías de la ficha técnica"
                    initialCategory="Detalles técnicos"
                  />
                  <div>
                    <p className="tracking-brand text-[0.6rem] text-muted-foreground">
                      Ficha técnica de producción
                    </p>
                    <p className="font-display text-lg">
                      {t.name} — {t.size}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t.workType} · {t.producedCount} piezas producidas
                    </p>
                  </div>

                  <div className="gold-rule" />

                  <div>
                    <p className="mb-2 text-xs tracking-wide text-muted-foreground uppercase">
                      Consumo promedio por pieza
                    </p>
                    <ul className="space-y-1.5 text-sm">
                      {t.items.map((item) => (
                        <li
                          key={item.material}
                          className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border pb-1.5 last:border-0"
                        >
                          <span className="truncate">{item.material}</span>
                          <span className="shrink-0 text-muted-foreground">
                            {item.quantity} {item.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <dl className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Jornadas promedio</dt>
                      <dd>{t.workDays} jornadas</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Costo promedio</dt>
                      <dd className="text-gold">{currency(t.averageCost)}</dd>
                    </div>
                  </dl>

                  <p className="text-sm text-muted-foreground italic">{t.finishing}</p>
                </CardContent>
              </Card>
            )}
          />
        </TabsContent>
      </Tabs>

      {/* Apply mold amortization */}
      <Dialog open={!!applyTo} onOpenChange={(o) => !o && setApplyTo(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Amortizar molde</DialogTitle>
            <DialogDescription>
              {applyTo &&
                `${currency(applyTo.cost)} / ${applyTo.estimatedCopies} copias = ${currency(
                  moldCostPerCopy(applyTo),
                )} por copia.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Proyecto</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Seleccione el proyecto" />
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
          <DialogFooter>
            <Button variant="ghost" onClick={() => setApplyTo(null)}>
              Cancelar
            </Button>
            <Button onClick={applyMold}>Añadir al costo real</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mold form */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && molds.some((m) => m.id === editing.id) ? "Editar molde" : "Nuevo molde"}
            </DialogTitle>
            <DialogDescription>
              El costo por copia se calcula automáticamente al dividir el costo entre las copias
              estimadas.
            </DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Nombre del molde</Label>
                <Input
                  value={editing.name}
                  placeholder="Molde Virgen 160 cm"
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  aria-invalid={!!errors.name}
                />
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>
              <div className="space-y-2">
                <Label>Escultura relacionada</Label>
                <Input
                  value={editing.sculpture}
                  onChange={(e) => setEditing({ ...editing, sculpture: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Altura o tamaño</Label>
                <Input
                  value={editing.size}
                  placeholder="160 cm"
                  onChange={(e) => setEditing({ ...editing, size: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Fecha de fabricación</Label>
                <Input
                  type="date"
                  value={editing.madeOn}
                  onChange={(e) => setEditing({ ...editing, madeOn: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Estado</Label>
                <Select
                  value={editing.status}
                  onValueChange={(v) => setEditing({ ...editing, status: v as MoldStatus })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MOLD_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Costo total de fabricación (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  value={editing.cost}
                  onChange={(e) => setEditing({ ...editing, cost: Number(e.target.value) })}
                  aria-invalid={!!errors.cost}
                />
                {errors.cost && <p className="text-xs text-destructive">{errors.cost}</p>}
              </div>
              <div className="space-y-2">
                <Label>Cantidad estimada de copias</Label>
                <Input
                  type="number"
                  min={1}
                  value={editing.estimatedCopies}
                  onChange={(e) =>
                    setEditing({ ...editing, estimatedCopies: Number(e.target.value) })
                  }
                  aria-invalid={!!errors.estimatedCopies}
                />
                {errors.estimatedCopies && (
                  <p className="text-xs text-destructive">{errors.estimatedCopies}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Copias realizadas</Label>
                <Input
                  type="number"
                  min={0}
                  value={editing.copiesMade}
                  onChange={(e) => setEditing({ ...editing, copiesMade: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Imagen del molde</Label>
                <div className="flex flex-wrap gap-3">
                  {OBRA_IMAGES.map((img) => (
                    <button
                      key={img}
                      type="button"
                      onClick={() => setEditing({ ...editing, image: img })}
                      className={`size-20 overflow-hidden rounded-sm border-2 ${
                        editing.image === img ? "border-gold" : "border-transparent"
                      }`}
                    >
                      <img
                        src={img}
                        alt="Referencia de molde"
                        loading="lazy"
                        width={1024}
                        height={768}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-sm text-muted-foreground sm:col-span-2">
                Costo amortizado por copia:{" "}
                <span className="text-gold">{currency(moldCostPerCopy(editing))}</span> · copias
                restantes {moldRemainingCopies(editing)}
              </p>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submit}>Guardar molde</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
