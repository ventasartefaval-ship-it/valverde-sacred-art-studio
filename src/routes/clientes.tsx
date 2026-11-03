import { ClientOpportunities } from "@/components/crm/ClientOpportunities";
import { ClientDossier } from "@/components/projects/ClientDossier";
import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle, Pencil, Plus, Search, Trash2, History } from "lucide-react";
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
import { uid, useStore } from "@/lib/store";
import {
  CLIENT_TYPES,
  DEAL_STAGES,
  type Client,
  type ClientType,
  type DealStage,
} from "@/lib/types";

export const Route = createFileRoute("/clientes")({
  head: () => ({
    meta: [
      { title: "Clientes · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "CRM del taller: parroquias, órdenes religiosas, cofradías y coleccionistas con historial de contactos y seguimientos.",
      },
      { property: "og:title", content: "Clientes · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Fichas de clientes, historial de contactos y seguimientos del taller sacro.",
      },
    ],
  }),
  component: ClientesPage,
});

const emptyClient = (): Client => ({
  id: uid("c"),
  name: "",
  phone: "",
  whatsapp: "",
  organization: "",
  city: "",
  type: "Parroquia",
  interest: "",
  stage: "Nuevo contacto",
  lastContact: todayISO(),
  nextFollowUp: todayISO(),
  notes: "",
  history: [],
});

function stageTone(stage: DealStage) {
  if (stage === "Confirmado" || stage === "En producción") return "border-gold text-gold";
  if (stage === "No interesado") return "border-destructive/50 text-destructive";
  if (stage === "Entregado") return "border-border text-foreground";
  return "border-border text-muted-foreground";
}

function ClientesPage() {
  const { clients, saveClient, deleteClient, addContactLog } = useStore();
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("todos");
  const [typeFilter, setTypeFilter] = useState<string>("todos");
  const [editing, setEditing] = useState<Client | null>(null);
  const [errors, setErrors] = useState<
    Partial<Record<"name" | "organization" | "whatsapp", string>>
  >({});
  const [historyOf, setHistoryOf] = useState<Client | null>(null);
  const [logNote, setLogNote] = useState("");
  const [logChannel, setLogChannel] = useState<Client["history"][number]["channel"]>("WhatsApp");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clients.filter((c) => {
      const matchQ =
        !q ||
        [c.name, c.organization, c.city, c.interest, c.code ?? ""].some((v) =>
          v.toLowerCase().includes(q),
        );
      const matchStage = stageFilter === "todos" || c.stage === stageFilter;
      const matchType = typeFilter === "todos" || c.type === typeFilter;
      return matchQ && matchStage && matchType;
    });
  }, [clients, query, stageFilter, typeFilter]);

  const submit = () => {
    if (!editing) return;
    const next: Partial<Record<"name" | "organization" | "whatsapp", string>> = {};
    if (!editing.name.trim()) next.name = "El nombre es obligatorio.";
    if (!editing.organization.trim()) next.organization = "Indique la parroquia o empresa.";
    if (!/^[0-9]{8,15}$/.test(editing.whatsapp.replace(/\D/g, "")))
      next.whatsapp = "Número de WhatsApp inválido (solo dígitos, con código de país).";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveClient({ ...editing, whatsapp: editing.whatsapp.replace(/\D/g, "") });
    toast.success("Cliente guardado", { description: editing.name });
    setEditing(null);
  };

  const addLog = () => {
    if (!historyOf) return;
    if (logNote.trim().length < 3) {
      toast.error("Escriba una nota de contacto");
      return;
    }
    addContactLog(historyOf.id, {
      id: uid("h"),
      date: todayISO(),
      channel: logChannel,
      note: logNote.trim(),
    });
    setLogNote("");
    toast.success("Contacto registrado");
  };

  const currentHistory = historyOf ? clients.find((c) => c.id === historyOf.id) : null;

  return (
    <AppShell
      title="Clientes"
      subtitle={`${filtered.length} de ${clients.length} registros`}
      actions={
        <Button
          size="sm"
          onClick={() => {
            setErrors({});
            setEditing(emptyClient());
          }}
        >
          <Plus className="size-4" /> <span className="hidden sm:inline">Nuevo cliente</span>
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por código, nombre, parroquia o ciudad"
            className="pl-9"
          />
        </div>
        <Select value={stageFilter} onValueChange={setStageFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los estados</SelectItem>
            {DEAL_STAGES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todo tipo de cliente</SelectItem>
            {CLIENT_TYPES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <RecordTable
        label="Clientes"
        rows={filtered}
        rowKey={(c) => c.id}
        columns={[
          { title: "Cliente", value: (c) => c.name },
          { title: "Organización", value: (c) => c.organization },
          { title: "Ciudad", value: (c) => c.city },
          { title: "Estado", value: (c) => c.stage },
          { title: "Teléfono", value: (c) => c.phone },
          { title: "Próximo seguimiento", value: (c) => longDate(c.nextFollowUp) },
        ]}
        renderDetails={(c) => (
          <Card key={c.id}>
            <CardContent className="space-y-4 px-5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  <p className="font-display truncate text-lg">{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {c.organization} · {c.city}
                  </p>
                </div>
                <Badge variant="outline" className={`shrink-0 text-xs ${stageTone(c.stage)}`}>
                  {c.stage}
                </Badge>
              </div>

              <div className="gold-rule" />

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div className="min-w-0">
                  <dt className="text-muted-foreground">Tipo</dt>
                  <dd className="truncate">{c.type}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-muted-foreground">Teléfono</dt>
                  <dd className="truncate">{c.phone}</dd>
                </div>
                <div className="col-span-2 min-w-0">
                  <dt className="text-muted-foreground">Obra de interés</dt>
                  <dd className="truncate text-gold">{c.interest}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-muted-foreground">Último contacto</dt>
                  <dd>{longDate(c.lastContact)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-muted-foreground">Próximo seguimiento</dt>
                  <dd>{longDate(c.nextFollowUp)}</dd>
                </div>
              </dl>

              {c.notes && <p className="text-xs text-muted-foreground italic">{c.notes}</p>}

              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline">
                  <a href={`https://wa.me/${c.whatsapp}`} target="_blank" rel="noreferrer">
                    <MessageCircle className="size-4" /> WhatsApp
                  </a>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setHistoryOf(c)}>
                  <History className="size-4" /> Historial
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setErrors({});
                    setEditing(c);
                  }}
                >
                  <Pencil className="size-4" /> Editar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={() => {
                    deleteClient(c.id);
                    toast.success("Cliente eliminado");
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      />

      {/* Form dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && clients.some((c) => c.id === editing.id)
                ? "Editar cliente"
                : "Nuevo cliente"}
            </DialogTitle>
            <DialogDescription>Ficha de contacto y estado de la negociación.</DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Nombre</Label>
                <Input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  aria-invalid={!!errors.name}
                />
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>
              <div className="space-y-2">
                <Label>Teléfono</Label>
                <Input
                  value={editing.phone}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>WhatsApp (con código de país)</Label>
                <Input
                  value={editing.whatsapp}
                  placeholder="593998124477"
                  onChange={(e) => setEditing({ ...editing, whatsapp: e.target.value })}
                  aria-invalid={!!errors.whatsapp}
                />
                {errors.whatsapp && <p className="text-xs text-destructive">{errors.whatsapp}</p>}
              </div>
              <div className="space-y-2">
                <Label>Parroquia o empresa</Label>
                <Input
                  value={editing.organization}
                  onChange={(e) => setEditing({ ...editing, organization: e.target.value })}
                  aria-invalid={!!errors.organization}
                />
                {errors.organization && (
                  <p className="text-xs text-destructive">{errors.organization}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Ciudad</Label>
                <Input
                  value={editing.city}
                  onChange={(e) => setEditing({ ...editing, city: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Tipo de cliente</Label>
                <Select
                  value={editing.type}
                  onValueChange={(v) => setEditing({ ...editing, type: v as ClientType })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CLIENT_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Estado de la negociación</Label>
                <Select
                  value={editing.stage}
                  onValueChange={(v) => setEditing({ ...editing, stage: v as DealStage })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DEAL_STAGES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Obra de interés</Label>
                <Input
                  value={editing.interest}
                  onChange={(e) => setEditing({ ...editing, interest: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Fecha del último contacto</Label>
                <Input
                  type="date"
                  value={editing.lastContact}
                  onChange={(e) => setEditing({ ...editing, lastContact: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Próximo seguimiento</Label>
                <Input
                  type="date"
                  value={editing.nextFollowUp}
                  onChange={(e) => setEditing({ ...editing, nextFollowUp: e.target.value })}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Notas</Label>
                <Textarea
                  rows={3}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submit}>Guardar cliente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* History dialog */}
      <Dialog open={!!historyOf} onOpenChange={(o) => !o && setHistoryOf(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Historial de contacto</DialogTitle>
            <DialogDescription>{currentHistory?.name}</DialogDescription>
          </DialogHeader>
          {currentHistory && <ClientDossier clientId={currentHistory.id} />}
          {currentHistory && <ClientOpportunities clientId={currentHistory.id} />}

          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
              <Select
                value={logChannel}
                onValueChange={(v) => setLogChannel(v as typeof logChannel)}
              >
                <SelectTrigger className="w-full sm:w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["WhatsApp", "Llamada", "Visita", "Correo"].map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={logNote}
                onChange={(e) => setLogNote(e.target.value)}
                placeholder="Nota del contacto de hoy"
              />
            </div>
            <Button size="sm" variant="outline" className="w-full" onClick={addLog}>
              <Plus className="size-4" /> Registrar contacto
            </Button>
          </div>

          <ol className="mt-4 space-y-4 border-l border-border pl-5">
            {currentHistory?.history.map((h) => (
              <li key={h.id} className="relative">
                <span className="absolute top-1.5 -left-[1.4rem] size-2 rounded-full bg-gold" />
                <p className="text-xs text-muted-foreground">
                  {longDate(h.date)} · {h.channel}
                </p>
                <p className="text-sm">{h.note}</p>
              </li>
            ))}
            {currentHistory?.history.length === 0 && (
              <li className="text-sm text-muted-foreground">Aún no hay contactos registrados.</li>
            )}
          </ol>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
