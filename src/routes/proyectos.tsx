import { createFileRoute } from "@tanstack/react-router";
import { LayoutGrid, Pencil, Plus, Rows3, Search, Trash2 } from "lucide-react";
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
import { projectBalance, projectExpenses, projectProgress, uid, useStore } from "@/lib/store";
import { PROJECT_STATUSES, type Project, type ProjectStatus } from "@/lib/types";

export const Route = createFileRoute("/proyectos")({
  head: () => ({
    meta: [
      { title: "Proyectos · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Obras del taller Valverde Sacrum: tallas, retablos y lienzos con precio acordado, anticipos, saldos y estado de producción.",
      },
      { property: "og:title", content: "Proyectos · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Seguimiento de obras sacras: modelado, policromía, entrega y saldos.",
      },
    ],
  }),
  component: ProyectosPage,
});

const emptyProject = (clientId: string): Project => ({
  id: uid("p"),
  clientId,
  name: "",
  image: OBRA_IMAGES[0] ?? "",
  price: 0,
  advance: 0,
  startDate: todayISO(),
  dueDate: todayISO(),
  status: "Presupuesto",
  notes: "",
});

function statusTone(status: ProjectStatus) {
  if (status === "Entregado") return "border-border text-muted-foreground";
  if (status === "Listo para entrega") return "border-gold text-gold";
  return "border-gold/50 text-foreground";
}

function ProyectosPage() {
  const { projects, clients, expenses, saveProject, deleteProject } = useStore();
  const [view, setView] = useState<"cards" | "table">("cards");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [editing, setEditing] = useState<Project | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"name" | "clientId" | "price" | "advance" | "dueDate", string>>>({});
  const [detail, setDetail] = useState<Project | null>(null);

  const clientName = (id: string) => clients.find((c) => c.id === id)?.organization ?? "Sin cliente";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const matchQ =
        !q || p.name.toLowerCase().includes(q) || clientName(p.clientId).toLowerCase().includes(q);
      const matchStatus = statusFilter === "todos" || p.status === statusFilter;
      return matchQ && matchStatus;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, clients, query, statusFilter]);

  const submit = () => {
    if (!editing) return;
    const next: Partial<Record<"name" | "clientId" | "price" | "advance" | "dueDate", string>> = {};
    if (!editing.name.trim()) next.name = "Indique el nombre de la obra.";
    if (!editing.clientId) next.clientId = "Seleccione el cliente vinculado.";
    if (editing.price <= 0) next.price = "El precio acordado debe ser mayor a cero.";
    if (editing.advance < 0 || editing.advance > editing.price)
      next.advance = "El anticipo no puede superar el precio acordado.";
    if (editing.dueDate < editing.startDate)
      next.dueDate = "La entrega no puede ser anterior al inicio.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveProject(editing);
    toast.success("Proyecto guardado", { description: editing.name });
    setEditing(null);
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
              setEditing(emptyProject(clients[0]?.id ?? ""));
            }}
          >
            <Plus className="size-4" /> <span className="hidden sm:inline">Nueva obra</span>
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar obra o cliente"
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
                      {clientName(p.clientId)}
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
                    <dt className="text-muted-foreground">Anticipo</dt>
                    <dd>{currency(p.advance)}</dd>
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
                  <Button size="sm" variant="outline" onClick={() => setDetail(p)}>
                    Ver detalle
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
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Anticipo</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead>Entrega</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => setDetail(p)}>
                    <TableCell className="max-w-56 truncate">{p.name}</TableCell>
                    <TableCell className="max-w-48 truncate text-muted-foreground">
                      {clientName(p.clientId)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-xs ${statusTone(p.status)}`}>
                        {p.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{currency(p.price)}</TableCell>
                    <TableCell className="text-right">{currency(p.advance)}</TableCell>
                    <TableCell className="text-right text-gold">
                      {currency(projectBalance(p))}
                    </TableCell>
                    <TableCell>{longDate(p.dueDate)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* Detail dialog */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">{detail.name}</DialogTitle>
                <DialogDescription>{clientName(detail.clientId)}</DialogDescription>
              </DialogHeader>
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
                  <dt className="text-xs text-muted-foreground">Anticipo recibido</dt>
                  <dd>{currency(detail.advance)}</dd>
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
                  <dt className="text-xs text-muted-foreground">Ganancia real</dt>
                  <dd>{currency(detail.price - projectExpenses(expenses, detail.id))}</dd>
                </div>
              </dl>
              {detail.notes && <p className="text-sm text-muted-foreground italic">{detail.notes}</p>}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Form dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && projects.some((p) => p.id === editing.id) ? "Editar obra" : "Nueva obra"}
            </DialogTitle>
            <DialogDescription>El saldo pendiente se calcula automáticamente.</DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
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
                <Label>Estado</Label>
                <Select
                  value={editing.status}
                  onValueChange={(v) => setEditing({ ...editing, status: v as ProjectStatus })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROJECT_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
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
              <div className="space-y-2">
                <Label>Fecha de inicio</Label>
                <Input
                  type="date"
                  value={editing.startDate}
                  onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Fecha prevista de entrega</Label>
                <Input
                  type="date"
                  value={editing.dueDate}
                  onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })}
                  aria-invalid={!!errors.dueDate}
                />
                {errors.dueDate && <p className="text-xs text-destructive">{errors.dueDate}</p>}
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
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submit}>Guardar obra</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
