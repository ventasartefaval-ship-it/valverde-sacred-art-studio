import {
  PROJECT_VOICE_DRAFT,
  projectVoiceDraft,
  duplicateVoiceProject,
} from "@/lib/valverde/project-command";
import { SaleRegistrationDialog } from "@/components/SaleRegistrationDialog";
import { ProjectDeliveries } from "@/components/ProjectDeliveries";
import { ProjectSettings } from "@/components/projects/ProjectSettings";
import { SketchApproval } from "@/components/projects/SketchApproval";
import { useProjectManagement } from "@/lib/projects/use-project-management";
import { needsSketchApproval } from "@/lib/projects/model";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductionWorkspace } from "@/components/projects/ProductionWorkspace";
import { ProjectDocuments } from "@/components/projects/ProjectDocuments";
import { PhotoGallery } from "@/components/photos/PhotoGallery";
import { salesOriginSummary } from "@/lib/sales-origin";
import { SalesOriginFields } from "@/components/SalesOriginFields";
import { Link, createFileRoute } from "@tanstack/react-router";
import { LayoutGrid, Pencil, Plus, Rows3, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { currency, longDate, todayISO } from "@/lib/format";
import { OBRA_IMAGES } from "@/lib/mock-data";
import {
  commissionGenerated,
  commissionPaid,
  moldCostPerCopy,
  projectBalance,
  projectCollected,
  projectExpenses,
  projectLabor,
  projectPaidPercent,
  projectProgress,
  uid,
  useStore,
} from "@/lib/store";
import {
  FILE_KINDS,
  PAYMENT_METHODS,
  PROJECT_PHASES,
  PROJECT_STATUSES,
  projectStatusOptions,
  WORK_TYPES,
  type FileKind,
  type PaymentMethod,
  type Project,
  type ProjectPhase,
  type ProjectStatus,
  type WorkType,
} from "@/lib/types";

export const Route = createFileRoute("/proyectos")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    voz?: string | undefined;
    proyecto?: string | undefined;
    pestana?: string | undefined;
    foto?: string | undefined;
  } => ({
    voz: search["voz"] === "1" ? "1" : undefined,
    proyecto: typeof search["proyecto"] === "string" ? search["proyecto"] : undefined,
    pestana:
      typeof search["pestana"] === "string" &&
      ["general", "gallery", "approvals", "production", "costs", "documents"].includes(
        search["pestana"],
      )
        ? search["pestana"]
        : undefined,
    foto: typeof search["foto"] === "string" ? search["foto"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Proyectos · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Obras del taller Valverde Sacrum con precio acordado, pagos múltiples, saldo pendiente, porcentaje pagado y estado de producción.",
      },
      { property: "og:title", content: "Proyectos · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Seguimiento de obras sacras: producción, pagos, cobros y ganancia real.",
      },
    ],
  }),
  component: ProyectosPage,
});

const emptyProject = (clientId: string): Project => ({
  id: uid("p"),
  clientId,
  projectKind: "commission",
  sketchRequirement: "required",
  name: "",
  image: OBRA_IMAGES[0] ?? "",
  workType: "Escultura",
  price: 0,
  advance: 0,
  payments: [],
  startDate: todayISO(),
  dueDate: todayISO(),
  status: "Presupuesto",
  notes: "",
  sellerId: "",
  commissionRate: 0,
  commissionBasis: "profit",
  estimatedCost: 0,
  promisedDate: todayISO(),
  phase: "Pendiente",
  files: [],
});

function statusTone(status: ProjectStatus) {
  if (status === "Entregado") return "border-border text-muted-foreground";
  if (status === "Listo para entrega") return "border-gold text-gold";
  return "border-gold/50 text-foreground";
}

function ProyectosPage() {
  const search = Route.useSearch();
  const management = useProjectManagement();
  const navigate = Route.useNavigate();
  const {
    loading,
    projects,
    clients,
    expenses,
    molds,
    sellers,
    laborEntries,
    commissionPayments,
    saveProject,
    deleteProject,
    addPayment,
    deletePayment,
    addProjectFile,
    deleteProjectFile,
  } = useStore();
  const [view, setView] = useState<"cards" | "table">("table");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [editing, setEditing] = useState<Project | null>(null);
  const [voiceDraft, setVoiceDraft] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);
  const voiceOpened = useRef(false);
  const voiceSaving = useRef(false);
  useEffect(() => {
    if (loading || search.voz !== "1" || voiceOpened.current) return;
    const instruction = sessionStorage.getItem(PROJECT_VOICE_DRAFT);
    if (!instruction) return;
    voiceOpened.current = true;
    setEditing({ ...emptyProject(""), ...projectVoiceDraft(instruction, clients) });
    setVoiceDraft(true);
  }, [loading, search.voz, clients]);
  const [errors, setErrors] = useState<
    Partial<Record<"name" | "clientId" | "price" | "advance" | "dueDate", string>>
  >({});
  const [saleProject, setSaleProject] = useState<Project | null>(null);
  const [detailId, setDetailId] = useState<string | null>(search.proyecto ?? null);
  useEffect(() => {
    setDetailId(search.proyecto ?? null);
  }, [search.proyecto]);
  const openDetail = (id: string | null) => {
    setDetailId(id);
    void navigate({ search: { proyecto: id ?? undefined }, replace: true });
  };
  const [fileKind, setFileKind] = useState<FileKind>("Avance");
  const [newPayment, setNewPayment] = useState({
    date: todayISO(),
    amount: 0,
    method: "Transferencia" as PaymentMethod,
    note: "",
  });

  const detail = detailId ? (projects.find((p) => p.id === detailId) ?? null) : null;

  const clientName = (id: string) =>
    clients.find((c) => c.id === id)?.organization ||
    clients.find((c) => c.id === id)?.name ||
    "Sin cliente";

  const sellerName = (id?: string) => sellers.find((s) => s.id === id)?.name ?? "Venta directa";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.code ?? "").toLowerCase().includes(q) ||
        clientName(p.clientId).toLowerCase().includes(q);
      const matchStatus = statusFilter === "todos" || p.status === statusFilter;
      return matchQ && matchStatus;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, clients, query, statusFilter]);

  const submit = async () => {
    if (!editing || voiceSaving.current) return;
    const next: Partial<Record<"name" | "clientId" | "price" | "advance" | "dueDate", string>> = {};
    if (!editing.name.trim()) next.name = "Indique el nombre de la obra.";
    if (!editing.clientId && editing.projectKind !== "own")
      next.clientId = "Seleccione el cliente vinculado.";
    if (editing.price < 0 || (editing.price === 0 && editing.projectKind !== "own"))
      next.price = "El precio acordado debe ser mayor a cero.";
    if (editing.advance < 0 || editing.advance > editing.price)
      next.advance = "El anticipo no puede superar el precio acordado.";
    if (editing.dueDate < editing.startDate)
      next.dueDate = "La entrega no puede ser anterior al inicio.";
    if (voiceDraft) {
      if (!editing.startDate || !editing.dueDate) next.dueDate = "Indique inicio y entrega.";
      if (
        duplicateVoiceProject(
          editing,
          projects.filter((p) => p.id !== editing.id),
        )
      )
        next.name = "Ya existe un proyecto con ese nombre y cliente. Revíselo antes de crear otro.";
    }
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    try {
      if (voiceDraft) {
        voiceSaving.current = true;
        setSavingVoice(true);
      }
      await saveProject(editing);
      if (voiceDraft) {
        sessionStorage.removeItem(PROJECT_VOICE_DRAFT);
        setVoiceDraft(false);
      }
      await management.refetch();
      toast.success("Proyecto guardado", { description: editing.name });
      setEditing(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      voiceSaving.current = false;
      setSavingVoice(false);
    }
  };

  const registerPayment = () => {
    if (!detail) return;
    if (newPayment.amount <= 0) {
      toast.error("El valor del pago debe ser mayor a cero");
      return;
    }
    addPayment(detail.id, { id: uid("pay"), ...newPayment });
    toast.success("Pago registrado", { description: currency(newPayment.amount) });
    setNewPayment({ date: todayISO(), amount: 0, method: "Transferencia", note: "" });
  };

  const realCost = (p: Project) => {
    const mold = p.moldId ? molds.find((m) => m.id === p.moldId) : undefined;
    return (
      projectExpenses(expenses, p.id) +
      projectLabor(laborEntries, p.id) +
      commissionGenerated(p, sellers, { expenses, molds, laborEntries }) +
      (mold ? moldCostPerCopy(mold) : 0)
    );
  };

  return (
    <AppShell
      title="Proyectos"
      subtitle={`${filtered.length} obras · saldo por cobrar ${currency(
        filtered.reduce((s, p) => s + projectBalance(p), 0),
      )}`}
      actions={
        <>
          <Button
            size="icon"
            variant="outline"
            aria-label="Cambiar vista"
            onClick={() => setView(view === "cards" ? "table" : "cards")}
          >
            {view === "cards" ? <Rows3 className="size-4" /> : <LayoutGrid className="size-4" />}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setErrors({});
              setEditing(emptyProject(""));
            }}
          >
            <Plus className="size-4" /> <span className="hidden sm:inline">Nueva obra</span>
          </Button>
        </>
      }
    >
      <ProjectDeliveries onOpen={setDetailId} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por código, obra o cliente"
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los estados</SelectItem>
            {PROJECT_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <details className="mt-5 rounded border p-4">
        <summary className="cursor-pointer font-medium">Ventas por origen</summary>
        <p className="my-2 text-xs text-muted-foreground">
          Valor de venta de todos los proyectos registrados. No incluye cotizaciones para evitar
          duplicados; no representa cobros.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="p-2">Origen</th>
                <th className="p-2">Proyectos</th>
                <th className="p-2">Valor de venta</th>
              </tr>
            </thead>
            <tbody>
              {salesOriginSummary(projects).map((row) => (
                <tr key={row.origin} className="border-t">
                  <td className="p-2">{row.origin}</td>
                  <td className="p-2">{row.count}</td>
                  <td className="p-2">{currency(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      {view === "cards" ? (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <Card key={p.id} className="overflow-hidden pt-0">
              <img
                src={p.image}
                alt={p.name}
                loading="lazy"
                width={1024}
                height={768}
                className="h-44 w-full object-cover"
              />
              <CardContent className="space-y-4 px-5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="font-display truncate text-lg">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {clientName(p.clientId)} · {p.workType}
                    </p>
                  </div>
                  <Badge variant="outline" className={`shrink-0 text-xs ${statusTone(p.status)}`}>
                    {p.status}
                  </Badge>
                </div>
                <Progress value={projectProgress(p)} className="h-1.5" />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Precio acordado</dt>
                    <dd>{currency(p.price)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Total cobrado</dt>
                    <dd>
                      {currency(projectCollected(p))} · {projectPaidPercent(p)}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Saldo pendiente</dt>
                    <dd className="text-gold">{currency(projectBalance(p))}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Entrega prevista</dt>
                    <dd>{longDate(p.dueDate)}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => openDetail(p.id)}>
                    Ver detalle y pagos
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setSaleProject(p)}>
                    Registrar venta
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setErrors({});
                      setEditing(p);
                    }}
                  >
                    <Pencil className="size-4" /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      deleteProject(p.id);
                      toast.success("Proyecto eliminado");
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="mt-6 overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Obra</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Cobrado</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead className="text-right">% pagado</TableHead>
                  <TableHead>Fecha prometida de entrega</TableHead>
                  <TableHead>Ventas / edición</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => openDetail(p.id)}>
                    <TableCell className="max-w-56 truncate">{p.name}</TableCell>
                    <TableCell className="max-w-48 truncate text-muted-foreground">
                      {clientName(p.clientId)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {p.workType}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-xs ${statusTone(p.status)}`}>
                        {p.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{currency(p.price)}</TableCell>
                    <TableCell className="text-right">{currency(projectCollected(p))}</TableCell>
                    <TableCell className="text-right text-gold">
                      {currency(projectBalance(p))}
                    </TableCell>
                    <TableCell className="text-right">{projectPaidPercent(p)}%</TableCell>
                    <TableCell>{longDate(p.dueDate)}</TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSaleProject(p);
                          }}
                        >
                          Registrar venta
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setErrors({});
                            setEditing(p);
                          }}
                        >
                          Editar
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {saleProject && (
        <SaleRegistrationDialog
          key={saleProject.id}
          project={saleProject}
          onClose={() => setSaleProject(null)}
        />
      )}
      {/* Detail dialog */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && openDetail(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">{detail.name}</DialogTitle>
                <DialogDescription>
                  {clientName(detail.clientId)} · {detail.workType}
                </DialogDescription>
              </DialogHeader>
              {management.data && needsSketchApproval(detail, management.sketches) && (
                <p
                  role="alert"
                  className="rounded border border-red-600 bg-red-50 p-3 font-bold text-red-800"
                >
                  ATENCIÓN: BOCETO SIN APROBAR
                </p>
              )}
              <Tabs
                key={`${detail.id}-${search.pestana ?? "general"}`}
                defaultValue={search.pestana ?? "general"}
                className="min-w-0"
              >
                <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
                  <TabsTrigger value="general">Información general</TabsTrigger>
                  <TabsTrigger value="gallery">Galería y bocetos</TabsTrigger>
                  <TabsTrigger value="approvals">Aprobaciones</TabsTrigger>
                  <TabsTrigger value="production">Órdenes de trabajo</TabsTrigger>
                  <TabsTrigger value="costs">Costos y pagos</TabsTrigger>
                  <TabsTrigger value="documents">Documentos</TabsTrigger>
                </TabsList>
                <TabsContent value="general" className="space-y-4">
                  <ProjectSettings project={detail} />
                  {detail.projectKind === "own" ? (
                    <Button asChild variant="outline">
                      <Link to="/inventario">Gestionar venta en Inventario</Link>
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() => {
                        openDetail(null);
                        setSaleProject(detail);
                      }}
                    >
                      Registrar venta
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setErrors({});
                      setEditing(detail);
                    }}
                  >
                    Editar proyecto
                  </Button>
                  <img
                    src={detail.image}
                    alt={detail.name}
                    loading="lazy"
                    width={1024}
                    height={768}
                    className="h-56 w-full rounded-sm object-cover"
                  />
                  <Progress value={projectProgress(detail)} className="h-1.5" />
                  <dl className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Estado</dt>
                      <dd>{detail.status}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Inicio</dt>
                      <dd>{longDate(detail.startDate)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Entrega prevista</dt>
                      <dd>{longDate(detail.dueDate)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Precio acordado</dt>
                      <dd>{currency(detail.price)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Total cobrado</dt>
                      <dd>{currency(projectCollected(detail))}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Saldo pendiente</dt>
                      <dd className="text-gold">{currency(projectBalance(detail))}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Gastos del proyecto</dt>
                      <dd className="text-destructive">
                        {currency(projectExpenses(expenses, detail.id))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Costo real (con molde)</dt>
                      <dd>{currency(realCost(detail))}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Ganancia real</dt>
                      <dd>{currency(detail.price - realCost(detail))}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Porcentaje pagado</dt>
                      <dd>{projectPaidPercent(detail)}%</dd>
                    </div>
                  </dl>

                  <div>
                    <p className="font-display text-lg">Calendario de producción</p>
                    <div className="gold-rule mt-2 mb-4" />
                    <dl className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">Etapa actual</dt>
                        <dd>{detail.phase ?? "Pendiente"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Fecha prometida</dt>
                        <dd>{longDate(detail.promisedDate ?? detail.dueDate)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Vendedor</dt>
                        <dd>{sellerName(detail.sellerId)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Medidas o formato</dt>
                        <dd>{detail.dimensions || "Sin especificar"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Origen de la venta</dt>
                        <dd>{detail.salesOrigin || "Sin especificar"}</dd>
                        <dd>{detail.salesOriginDetail}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Comisión generada / pagada ·{" "}
                          {detail.commissionBasis === "profit" ? "sobre utilidad" : "sobre cobros"}
                        </dt>
                        <dd>
                          {currency(
                            commissionGenerated(detail, sellers, { expenses, molds, laborEntries }),
                          )}{" "}
                          · {currency(commissionPaid(detail.id, commissionPayments))}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Costo estimado</dt>
                        <dd>{currency(detail.estimatedCost ?? 0)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Alerta de entrega</dt>
                        <dd>
                          {detail.status === "Entregado" ? (
                            "Obra entregada"
                          ) : detail.dueDate < todayISO() ? (
                            <span className="text-destructive">Entrega vencida</span>
                          ) : (
                            <span className="text-gold">Entrega próxima</span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {detail.notes && (
                    <p className="text-sm whitespace-pre-line text-muted-foreground italic">
                      {detail.notes}
                    </p>
                  )}
                </TabsContent>
                <TabsContent value="gallery">
                  {" "}
                  <PhotoGallery
                    key={detail.id}
                    kind="project"
                    entityId={detail.id}
                    title="Fotografías del proyecto"
                    selectedPhotoId={search.foto}
                  />
                </TabsContent>
                <TabsContent value="approvals">
                  <SketchApproval project={detail} />
                </TabsContent>
                <TabsContent value="production">
                  <ProductionWorkspace
                    key={detail.id}
                    projectId={detail.id}
                    onEditProject={() => {
                      setErrors({});
                      setEditing(detail);
                    }}
                  />
                </TabsContent>
                <TabsContent value="costs" className="space-y-4">
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt>Gastos registrados</dt>
                      <dd>{currency(projectExpenses(expenses, detail.id))}</dd>
                    </div>
                    <div>
                      <dt>Mano de obra registrada</dt>
                      <dd>{currency(projectLabor(laborEntries, detail.id))}</dd>
                    </div>
                    <div>
                      <dt>Costo real (con molde y comisión)</dt>
                      <dd>{currency(realCost(detail))}</dd>
                    </div>
                    <div>
                      <dt>Costo estimado</dt>
                      <dd>{currency(detail.estimatedCost ?? 0)}</dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/gastos">Gastos y mano de obra</Link>
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/proveedores">Cuentas por pagar</Link>
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/flujo-caja">Flujo de caja</Link>
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Se mantienen los cálculos actuales de Proyectos. Rentabilidad incluye además
                    indirectos calculados; estos valores no son nuevos pagos.
                  </p>
                  <Progress value={projectPaidPercent(detail)} className="h-1.5" />

                  <div>
                    <p className="font-display text-lg">Historial de pagos</p>
                    <div className="gold-rule mt-2 mb-4" />
                    {detail.payments.length === 0 && (
                      <p className="text-sm text-muted-foreground">Aún no hay pagos registrados.</p>
                    )}
                    <ul className="space-y-3">
                      {detail.payments.map((pay) => (
                        <li
                          key={pay.id}
                          className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border pb-3 last:border-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm">
                              {longDate(pay.date)} · {pay.method}
                            </p>
                            {pay.note && (
                              <p className="truncate text-xs text-muted-foreground">{pay.note}</p>
                            )}
                          </div>
                          <p className="shrink-0 text-sm text-gold">{currency(pay.amount)}</p>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Eliminar pago"
                            className="text-destructive hover:text-destructive"
                            onClick={() => {
                              deletePayment(detail.id, pay.id);
                              toast.success("Pago eliminado");
                            }}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Fecha del pago</Label>
                        <Input
                          type="date"
                          value={newPayment.date}
                          onChange={(e) => setNewPayment({ ...newPayment, date: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Valor (USD)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={newPayment.amount}
                          onChange={(e) =>
                            setNewPayment({ ...newPayment, amount: Number(e.target.value) })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Forma de pago</Label>
                        <Select
                          value={newPayment.method}
                          onValueChange={(v) =>
                            setNewPayment({ ...newPayment, method: v as PaymentMethod })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PAYMENT_METHODS.map((mth) => (
                              <SelectItem key={mth} value={mth}>
                                {mth}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Observación</Label>
                        <Input
                          value={newPayment.note}
                          placeholder="Segunda cuota"
                          onChange={(e) => setNewPayment({ ...newPayment, note: e.target.value })}
                        />
                      </div>
                      <Button className="sm:col-span-2" onClick={registerPayment}>
                        <Plus className="size-4" /> Registrar pago
                      </Button>
                    </div>
                  </div>
                </TabsContent>
                <TabsContent value="documents" className="space-y-6">
                  <ProjectDocuments
                    key={detail.id}
                    projectId={detail.id}
                    clientId={detail.clientId}
                  />
                  <div>
                    <p className="font-display text-lg">Referencias históricas de archivos</p>
                    <div className="gold-rule mt-2 mb-4" />
                    <p className="mb-3 text-xs text-muted-foreground">
                      Este apartado antiguo solo registra nombres de archivos; no almacena
                      originales. Use Documentos para cargar y vincular archivos reales.
                    </p>
                    {(detail.files ?? []).length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        No hay referencias históricas de archivos.
                      </p>
                    )}
                    <ul className="space-y-2">
                      {(detail.files ?? []).map((f) => (
                        <li
                          key={f.id}
                          className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border pb-2 last:border-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm">{f.name}</p>
                            <p className="text-xs text-muted-foreground">{longDate(f.date)}</p>
                          </div>
                          <Badge variant="outline" className="shrink-0 text-xs">
                            {f.kind}
                          </Badge>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Eliminar archivo"
                            className="text-destructive hover:text-destructive"
                            onClick={() => {
                              deleteProjectFile(detail.id, f.id);
                              toast.success("Archivo eliminado");
                            }}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Tipo de archivo</Label>
                        <Select value={fileKind} onValueChange={(v) => setFileKind(v as FileKind)}>
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FILE_KINDS.map((k) => (
                              <SelectItem key={k} value={k}>
                                {k}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Adjuntar (demostración)</Label>
                        <Input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            addProjectFile(detail.id, {
                              id: uid("f"),
                              name: file.name,
                              kind: fileKind,
                              date: todayISO(),
                            });
                            toast.success("Archivo adjuntado (demostración)", {
                              description: file.name,
                            });
                            e.target.value = "";
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Form dialog */}
      <Dialog
        open={!!editing}
        onOpenChange={(o) => {
          if (!o && !savingVoice) {
            setEditing(null);
            setVoiceDraft(false);
            sessionStorage.removeItem(PROJECT_VOICE_DRAFT);
          }
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && projects.some((p) => p.id === editing.id) ? "Editar obra" : "Nueva obra"}
            </DialogTitle>
            <DialogDescription>
              {voiceDraft
                ? "Datos preparados desde tu instrucción. Revisa los campos completados y completa solo lo que falta. Confirma para crear el proyecto; no se registran cobros."
                : "El saldo pendiente se calcula automáticamente."}
            </DialogDescription>
          </DialogHeader>

          {voiceDraft && editing && (
            <p className="text-sm">
              {editing.saleMethod === "whatsapp"
                ? "Modalidad: Compra por WhatsApp. "
                : editing.saleMethod === "quote"
                  ? "Modalidad: Con cotización. "
                  : ""}
              {!editing.clientId && editing.projectKind !== "own"
                ? "Cliente sin coincidencia única: selecciona el registro correcto."
                : ""}
            </p>
          )}
          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Tipo de proyecto</Label>
                <select
                  className="w-full rounded border bg-background p-2"
                  value={editing.projectKind ?? ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      projectKind: e.target.value as Project["projectKind"],
                    })
                  }
                >
                  <option value="" disabled>
                    Histórico sin clasificar
                  </option>
                  <option value="commission">Encargo de cliente</option>
                  <option value="own">Producción propia</option>
                </select>
                {editing.projectKind === "own" && (
                  <p className="text-xs text-muted-foreground">
                    Cliente y precio de venta opcionales durante la fabricación. Configure «No
                    aplica» con justificación si no necesita aprobación.
                  </p>
                )}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Nombre de la obra</Label>
                <Input
                  value={editing.name}
                  placeholder="Cristo Resucitado en talla de madera"
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  aria-invalid={!!errors.name}
                />
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>
              <div className="space-y-2">
                <Label>Cliente vinculado</Label>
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
                <Label>Estado</Label>
                <Select
                  value={editing.status}
                  onValueChange={(v) => setEditing({ ...editing, status: v as ProjectStatus })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {projectStatusOptions(editing.workType, editing.status).map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Molde utilizado (amortización)</Label>
                <Select
                  value={editing.moldId ?? "ninguno"}
                  onValueChange={(v) => {
                    if (v === "ninguno") {
                      const { moldId: _drop, ...rest } = editing;
                      setEditing(rest);
                    } else {
                      setEditing({ ...editing, moldId: v });
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguno">Sin molde</SelectItem>
                    {molds.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} — {currency(moldCostPerCopy(m))}/copia
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Precio acordado (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  value={editing.price}
                  onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                  aria-invalid={!!errors.price}
                />
                {errors.price && <p className="text-xs text-destructive">{errors.price}</p>}
              </div>
              {editing.payments.length === 0 ? (
                <div className="space-y-2">
                  <Label>Anticipo recibido (USD)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editing.advance}
                    onChange={(e) => setEditing({ ...editing, advance: Number(e.target.value) })}
                    aria-invalid={!!errors.advance}
                  />
                  {errors.advance && <p className="text-xs text-destructive">{errors.advance}</p>}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>Total cobrado</Label>
                  <p className="text-sm">
                    {currency(projectCollected(editing))} en {editing.payments.length} pagos
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Los pagos se administran en el detalle de la obra.
                  </p>
                </div>
              )}
              <div className="space-y-2">
                <Label>Fecha de inicio</Label>
                <Input
                  type="date"
                  value={editing.startDate}
                  onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Fecha prometida de entrega</Label>
                <Input
                  type="date"
                  value={editing.promisedDate || editing.dueDate}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      promisedDate: e.target.value,
                      dueDate: e.target.value,
                    })
                  }
                  aria-invalid={!!errors.dueDate}
                />
                {errors.dueDate && <p className="text-xs text-destructive">{errors.dueDate}</p>}
              </div>
              <div className="space-y-2">
                <Label>Etapa del calendario de producción</Label>
                <Select
                  value={editing.phase ?? "Pendiente"}
                  onValueChange={(v) => setEditing({ ...editing, phase: v as ProjectPhase })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROJECT_PHASES.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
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
                      setEditing({ ...editing, sellerId: "", commissionRate: 0 });
                      return;
                    }
                    const seller = sellers.find((s) => s.id === v);
                    setEditing({
                      ...editing,
                      sellerId: v,
                      commissionRate: seller?.commissionRate ?? 0,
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
                <Label>Comisión pactada (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={60}
                  step="0.5"
                  value={editing.commissionRate ?? 0}
                  onChange={(e) =>
                    setEditing({ ...editing, commissionRate: Number(e.target.value) })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  {editing.commissionBasis === "profit"
                    ? "Se calcula sobre la utilidad: venta menos costos de producción, antes de comisión."
                    : "Se conserva la regla original: comisión sobre el dinero cobrado."}
                </p>
              </div>
              <div className="space-y-2">
                <Label>Costo estimado en la cotización (USD)</Label>
                <Input
                  type="number"
                  min={0}
                  value={editing.estimatedCost ?? 0}
                  onChange={(e) =>
                    setEditing({ ...editing, estimatedCost: Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Fotografía referencial</Label>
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
                        alt="Referencia de obra"
                        loading="lazy"
                        width={1024}
                        height={768}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
                <Input
                  value={editing.image}
                  onChange={(e) => setEditing({ ...editing, image: e.target.value })}
                  placeholder="o pegue una URL de imagen"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Notas técnicas</Label>
                <Textarea
                  rows={3}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                />
              </div>
              <p className="text-sm text-muted-foreground sm:col-span-2">
                Saldo pendiente calculado:{" "}
                <span className="text-gold">{currency(projectBalance(editing))}</span>
              </p>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="ghost"
              disabled={savingVoice}
              onClick={() => {
                setEditing(null);
                setVoiceDraft(false);
                sessionStorage.removeItem(PROJECT_VOICE_DRAFT);
              }}
            >
              Cancelar
            </Button>
            <Button disabled={savingVoice} onClick={submit}>
              {savingVoice
                ? "Guardando…"
                : voiceDraft
                  ? "Confirmar y crear proyecto"
                  : "Guardar obra"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
