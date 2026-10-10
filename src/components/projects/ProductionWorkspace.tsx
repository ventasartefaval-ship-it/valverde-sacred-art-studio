import { OrderCosts } from "./OrderCosts";
import { useProjectManagement } from "@/lib/projects/use-project-management";
import { needsSketchApproval, pendingQuality } from "@/lib/projects/model";
import { PhotoGallery } from "@/components/photos/PhotoGallery";
import { Link } from "@tanstack/react-router";
import { ClipboardList, Pencil, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { longDate, todayISO } from "@/lib/format";
import { projectSteps, stepsProgress, uid, useStore } from "@/lib/store";
import {
  DELIVERY_METHODS,
  STAGE_STATUSES,
  STAGE_TEMPLATES,
  type DeliveryMethod,
  type DeliveryRecord,
  type ProductionStep,
  type StageStatus,
} from "@/lib/types";

const statusTone: Record<StageStatus, string> = {
  Pendiente: "border-border text-muted-foreground",
  "En proceso": "border-accent/60 bg-accent/10 text-accent-foreground",
  Terminada: "border-emerald-700/40 bg-emerald-700/10 text-emerald-800",
  Detenida: "border-destructive/40 bg-destructive/10 text-destructive",
};

const emptyDelivery = (): DeliveryRecord => ({
  date: todayISO(),
  receivedBy: "",
  location: "",
  method: "Entrega en taller",
  carrier: "",
  photos: [],
  notes: "",
  hasWarranty: true,
  warrantyMonths: 12,
  documents: { originality: false, warranty: false, deliveryNote: false },
});

export function ProductionWorkspace({
  projectId,
  onEditProject,
}: {
  projectId?: string;
  onEditProject?: () => void;
}) {
  const management = useProjectManagement();
  const {
    projects,
    clients,
    productionSteps,
    saveProductionStep,
    deleteProductionStep,
    seedProductionSteps,
    setProjectDelivery,
  } = useStore();

  const ordered = useMemo(
    () => [...projects].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [projects],
  );
  const [selectedId, setSelectedId] = useState(ordered[0]?.id ?? "");
  const project = projectId
    ? projects.find((p) => p.id === projectId)
    : (ordered.find((p) => p.id === selectedId) ?? ordered[0]);
  const Shell = projectId ? EmbeddedProduction : AppShell;

  const [step, setStep] = useState<ProductionStep | null>(null);
  const [delivery, setDelivery] = useState<DeliveryRecord | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [busy, setBusy] = useState(false);
  async function saveAction(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast.error("No se pudo guardar", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(false);
    }
  }

  const steps = project ? projectSteps(productionSteps, project.id) : [];
  const progress = project ? (stepsProgress(productionSteps, project.id) ?? 0) : 0;
  const clientName = (id: string) => clients.find((c) => c.id === id)?.name ?? "Cliente";

  if (!project) {
    return (
      <Shell title="Órdenes de trabajo">
        <p className="text-muted-foreground">Aún no hay obras registradas.</p>
      </Shell>
    );
  }

  const submitStep = async () => {
    if (!step) return;
    if (!step.name.trim()) {
      toast.error("Indique el nombre de la etapa");
      return;
    }
    if (step.startDate && step.plannedDate && step.plannedDate < step.startDate) {
      toast.error("La fecha prevista no puede ser anterior al inicio");
      return;
    }
    if (
      step.definitive &&
      ["En proceso", "Terminada"].includes(step.status) &&
      project.sketchRequirement === "required"
    ) {
      if (management.error || management.isPending) {
        toast.error("No se pudo verificar la aprobación. Actualice antes de iniciar producción.");
        return;
      }
      if (needsSketchApproval(project, management.sketches)) {
        toast.error(
          "ATENCIÓN: BOCETO SIN APROBAR. Registre la aprobación documentada antes de iniciar producción definitiva.",
        );
        return;
      }
    }
    await saveAction(async () => {
      await saveProductionStep({
        ...step,
        ...(step.status === "Terminada" ? { progress: 100 } : {}),
        doneDate: step.status === "Terminada" ? step.doneDate || todayISO() : step.doneDate,
      });
      setStep(null);
      toast.success("Etapa guardada");
    });
  };

  const submitDelivery = async () => {
    if (!delivery) return;
    if (!delivery.receivedBy.trim()) {
      toast.error("Indique quién recibe la obra");
      return;
    }
    if (
      project.projectKind &&
      (pendingQuality(project).length || steps.some((s) => s.mandatory && s.status !== "Terminada"))
    ) {
      toast.error("Complete los controles técnicos y las etapas obligatorias antes de entregar.");
      return;
    }
    await saveAction(async () => {
      await setProjectDelivery(project.id, delivery);
      setDelivery(null);
      toast.success("Acta de entrega registrada");
    });
  };

  return (
    <Shell
      title="Órdenes de trabajo"
      subtitle={`Etapas de producción por obra · avance de ${project.name}: ${progress}%`}
    >
      <div className="space-y-6">
        {!projectId && (
          <div className="w-full md:max-w-sm">
            <Label className="text-xs uppercase tracking-widest text-muted-foreground">Obra</Label>
            <Select value={project.id} onValueChange={setSelectedId}>
              <SelectTrigger className="mt-2">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ordered.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.code ? `${p.code} · ` : ""}
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <Card>
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="font-serif text-xl">{project.name}</CardTitle>
              {!projectId && (
                <PhotoGallery
                  key={project.id}
                  kind="project"
                  entityId={project.id}
                  title="Fotografías de la orden de trabajo"
                  initialCategory="Modelo a realizar"
                />
              )}
              <p className="text-sm">
                <strong>Medidas o formato:</strong> {project.dimensions || "Sin especificar"}
              </p>
              {onEditProject ? (
                <Button size="sm" variant="link" onClick={onEditProject}>
                  Editar medidas del proyecto
                </Button>
              ) : (
                <Link
                  to="/proyectos"
                  search={{ proyecto: project.id }}
                  className="text-xs underline"
                >
                  Editar medidas en la ficha del proyecto
                </Link>
              )}

              <p className="mt-1 text-sm text-muted-foreground">
                {clientName(project.clientId)} · {project.workType} · entrega prevista{" "}
                {longDate(project.promisedDate || project.dueDate)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  setStep({
                    id: uid("step"),
                    projectId: project.id,
                    order: steps.length + 1,
                    name: "",
                    startDate: todayISO(),
                    description: "",
                    materials: "",
                    estimatedCost: 0,
                    mandatory: false,
                    definitive: true,
                    responsible: "",
                    plannedDate: todayISO(),
                    doneDate: "",
                    status: "Pendiente",
                    notes: "",
                  })
                }
              >
                <Plus className="mr-2 h-4 w-4" /> Etapa
              </Button>
              <Button
                variant="outline"
                disabled={busy || steps.length > 0}
                title={
                  steps.length
                    ? "Las etapas existentes se conservan. Añada nuevas etapas individualmente."
                    : undefined
                }
                onClick={() =>
                  void saveAction(async () => {
                    if (
                      await seedProductionSteps(project.id, project.workType, project.startDate)
                    ) {
                      toast.success("Etapas cargadas según el tipo de obra");
                    }
                  })
                }
              >
                <RefreshCw className="mr-2 h-4 w-4" /> Plantilla
              </Button>
              <Button onClick={() => setDelivery(project.delivery ?? emptyDelivery())}>
                <ShieldCheck className="mr-2 h-4 w-4" /> Entrega y garantía
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Avance general de producción</span>
                <span className="font-medium">{progress}%</span>
              </div>
              <Progress value={progress} className="mt-2" />
              <p className="mt-2 text-xs text-muted-foreground">
                {steps.filter((s) => s.status === "Terminada").length} de {steps.length} etapas
                terminadas · plantilla sugerida para {project.workType}:{" "}
                {(STAGE_TEMPLATES[project.workType] ?? []).length} etapas
              </p>
            </div>

            <div className="space-y-3">
              {steps.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Esta obra todavía no tiene etapas. Use «Plantilla» para cargar las etapas del tipo
                  de obra.
                </p>
              )}
              {steps.map((s) => (
                <div
                  key={s.id}
                  className="rounded-lg border border-border bg-card p-4 md:flex md:items-start md:justify-between md:gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">#{s.order}</span>
                      <p className="font-medium">{s.name}</p>
                      <Badge variant="outline" className={statusTone[s.status]}>
                        {s.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Responsable: {s.responsible || "por asignar"} · prevista{" "}
                      {s.plannedDate ? longDate(s.plannedDate) : "sin fecha"}
                      {s.doneDate ? ` · terminada ${longDate(s.doneDate)}` : ""}
                    </p>
                    {s.description && <p className="mt-1 text-sm">{s.description}</p>}
                    {s.materials && <p className="mt-1 text-sm">Materiales: {s.materials}</p>}
                    {s.startDate && <p className="text-xs">Inicio: {longDate(s.startDate)}</p>}
                    {s.mandatory && <Badge variant="outline">Obligatoria</Badge>}
                    {s.notes && <p className="mt-1 text-sm">{s.notes}</p>}
                    {s.progress !== undefined && (
                      <p className="text-xs">Avance de la orden: {s.progress}%</p>
                    )}
                    <OrderCosts step={s} />
                  </div>
                  <div className="mt-3 flex gap-2 md:mt-0">
                    <Button size="icon" variant="ghost" onClick={() => setStep(s)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void saveAction(async () => {
                          await deleteProductionStep(s.id);
                          toast.success("Etapa eliminada");
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-serif text-xl">
              <ClipboardList className="h-4 w-4 text-accent" /> Entrega, garantía y certificados
            </CardTitle>
          </CardHeader>
          <CardContent>
            {project.delivery ? (
              <div className="grid gap-4 md:grid-cols-2">
                <dl className="space-y-2 text-sm">
                  <Row label="Fecha de entrega" value={longDate(project.delivery.date)} />
                  <Row label="Recibe" value={project.delivery.receivedBy} />
                  <Row label="Ubicación de la obra" value={project.delivery.location} />
                  <Row label="Método" value={project.delivery.method} />
                  <Row label="Transportista" value={project.delivery.carrier || "—"} />
                </dl>
                <dl className="space-y-2 text-sm">
                  <Row
                    label="Garantía"
                    value={
                      project.delivery.hasWarranty
                        ? `${project.delivery.warrantyMonths} meses`
                        : "Sin garantía"
                    }
                  />
                  <Row
                    label="Fotografías"
                    value={
                      project.delivery.photos.length
                        ? project.delivery.photos.join(", ")
                        : "Sin fotografías"
                    }
                  />
                  <Row label="Observaciones" value={project.delivery.notes || "—"} />
                </dl>
                <div className="md:col-span-2 rounded-lg border border-dashed border-border p-4">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground">
                    Documentos preparados
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge variant="outline">Certificado de originalidad</Badge>
                    <Badge variant="outline">Certificado de garantía</Badge>
                    <Badge variant="outline">Documento de entrega</Badge>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    La información queda lista; la emisión de documentos se habilitará en una etapa
                    posterior.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Esta obra aún no tiene acta de entrega. Registre la entrega cuando la obra sea
                recibida por el cliente.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Etapa */}
      <Dialog open={!!step} onOpenChange={(open) => !open && !busy && setStep(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Etapa de producción</DialogTitle>
            <DialogDescription>Defina responsable, fechas y estado de la etapa.</DialogDescription>
          </DialogHeader>
          {step && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Etapa" className="sm:col-span-2">
                <Input
                  value={step.name}
                  onChange={(e) => setStep({ ...step, name: e.target.value })}
                  placeholder="Fabricación de molde"
                />
              </Field>
              <Field label="Descripción del trabajo" className="sm:col-span-2">
                <Textarea
                  value={step.description ?? ""}
                  onChange={(e) => setStep({ ...step, description: e.target.value })}
                />
              </Field>
              <Field label="Materiales necesarios" className="sm:col-span-2">
                <Textarea
                  value={step.materials ?? ""}
                  onChange={(e) => setStep({ ...step, materials: e.target.value })}
                />
              </Field>
              <Field label="Fecha de inicio">
                <Input
                  type="date"
                  value={step.startDate ?? ""}
                  onChange={(e) => setStep({ ...step, startDate: e.target.value })}
                />
              </Field>
              <Field label="Avance de la orden (%)">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={step.progress ?? 0}
                  onChange={(e) => setStep({ ...step, progress: Number(e.target.value) })}
                />
              </Field>
              <Field label="Costo presupuestado">
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={step.estimatedCost ?? 0}
                  onChange={(e) => setStep({ ...step, estimatedCost: Number(e.target.value) })}
                />
              </Field>
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={step.mandatory ?? false}
                  onChange={(e) => setStep({ ...step, mandatory: e.target.checked })}
                />
                Etapa obligatoria
              </label>
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={step.definitive ?? false}
                  onChange={(e) => setStep({ ...step, definitive: e.target.checked })}
                />
                Producción definitiva (requiere aprobación cuando aplica)
              </label>
              <Field label="Responsable">
                <Input
                  value={step.responsible}
                  onChange={(e) => setStep({ ...step, responsible: e.target.value })}
                />
              </Field>
              <Field label="Estado">
                <Select
                  value={step.status}
                  onValueChange={(v) => setStep({ ...step, status: v as StageStatus })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STAGE_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Fecha prevista">
                <Input
                  type="date"
                  value={step.plannedDate}
                  onChange={(e) => setStep({ ...step, plannedDate: e.target.value })}
                />
              </Field>
              <Field label="Fecha terminada">
                <Input
                  type="date"
                  value={step.doneDate}
                  onChange={(e) => setStep({ ...step, doneDate: e.target.value })}
                />
              </Field>
              <Field label="Observaciones" className="sm:col-span-2">
                <Textarea
                  rows={3}
                  value={step.notes}
                  onChange={(e) => setStep({ ...step, notes: e.target.value })}
                />
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button disabled={busy} variant="outline" onClick={() => setStep(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={submitStep}>
              Guardar etapa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Entrega */}
      <Dialog open={!!delivery} onOpenChange={(open) => !open && !busy && setDelivery(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Acta de entrega y garantía</DialogTitle>
            <DialogDescription>
              Datos de la entrega de {project.name}. Quedan listos para emitir certificados más
              adelante.
            </DialogDescription>
          </DialogHeader>
          {delivery && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fecha de entrega">
                <Input
                  type="date"
                  value={delivery.date}
                  onChange={(e) => setDelivery({ ...delivery, date: e.target.value })}
                />
              </Field>
              <Field label="Persona que recibe">
                <Input
                  value={delivery.receivedBy}
                  onChange={(e) => setDelivery({ ...delivery, receivedBy: e.target.value })}
                  placeholder="P. Luis Andrade"
                />
              </Field>
              <Field label="Dirección o ubicación de la obra" className="sm:col-span-2">
                <Input
                  value={delivery.location}
                  onChange={(e) => setDelivery({ ...delivery, location: e.target.value })}
                />
              </Field>
              <Field label="Método de entrega">
                <Select
                  value={delivery.method}
                  onValueChange={(v) => setDelivery({ ...delivery, method: v as DeliveryMethod })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DELIVERY_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Transportista">
                <Input
                  value={delivery.carrier}
                  onChange={(e) => setDelivery({ ...delivery, carrier: e.target.value })}
                />
              </Field>
              <Field label="Garantía">
                <Select
                  value={delivery.hasWarranty ? "si" : "no"}
                  onValueChange={(v) => setDelivery({ ...delivery, hasWarranty: v === "si" })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="si">Con garantía</SelectItem>
                    <SelectItem value="no">Sin garantía</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Duración de la garantía (meses)">
                <Input
                  type="number"
                  min={0}
                  value={delivery.warrantyMonths}
                  onChange={(e) =>
                    setDelivery({ ...delivery, warrantyMonths: Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Fotografías del acta" className="sm:col-span-2">
                <div className="flex gap-2">
                  <Input
                    value={photoName}
                    onChange={(e) => setPhotoName(e.target.value)}
                    placeholder="entrega-obra-01.jpg"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!photoName.trim()) return;
                      setDelivery({ ...delivery, photos: [...delivery.photos, photoName.trim()] });
                      setPhotoName("");
                    }}
                  >
                    Añadir
                  </Button>
                </div>
                {delivery.photos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {delivery.photos.map((photo) => (
                      <Badge
                        key={photo}
                        variant="outline"
                        className="cursor-pointer"
                        onClick={() =>
                          setDelivery({
                            ...delivery,
                            photos: delivery.photos.filter((x) => x !== photo),
                          })
                        }
                      >
                        {photo} ×
                      </Badge>
                    ))}
                  </div>
                )}
              </Field>
              <Field label="Observaciones" className="sm:col-span-2">
                <Textarea
                  rows={3}
                  value={delivery.notes}
                  onChange={(e) => setDelivery({ ...delivery, notes: e.target.value })}
                />
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button disabled={busy} variant="outline" onClick={() => setDelivery(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={submitDelivery}>
              Guardar entrega
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label className="text-xs uppercase tracking-widest text-muted-foreground">{label}</Label>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function EmbeddedProduction({
  children,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
}) {
  return <div className="min-w-0">{children}</div>;
}
