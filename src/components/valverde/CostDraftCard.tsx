import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { currency, longDate } from "@/lib/format";
import {
  GENERAL_CATEGORIES,
  LABOR_ROLES,
  PRODUCTION_STAGES,
  type LaborRole,
  type ProductionStage,
} from "@/lib/types";
import {
  COST_KIND_LABEL,
  draftMissing,
  type CostDraft,
  type CostKind,
} from "@/lib/valverde/cost-intent";

export type DraftStatus = "pending" | "saving" | "saved" | "cancelled" | "error";

export interface DraftState {
  draft: CostDraft;
  notes: string[];
  status: DraftStatus;
  error?: string;
  savedId?: string;
}

interface Props {
  state: DraftState;
  projects: { id: string; name: string; code?: string }[];
  onChange: (d: CostDraft) => void;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

export function CostDraftCard({ state, projects, onChange, onConfirm, onCancel }: Props) {
  const [editing, setEditing] = useState(false);
  const lock = useRef(false);
  const { draft: d, status } = state;
  const missing = draftMissing(d);
  const project = projects.find((p) => p.id === d.projectId);
  const closed = status === "saved" || status === "cancelled";
  const set = (patch: Partial<CostDraft>) => onChange({ ...d, ...patch });

  const confirm = async () => {
    if (lock.current || status === "saving" || closed || missing.length) return;
    lock.current = true;
    try {
      await onConfirm();
    } finally {
      lock.current = false;
    }
  };

  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-4 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value || "—"}</span>
    </div>
  );

  return (
    <div
      className="w-full rounded-sm border border-gold/50 bg-card p-4"
      aria-label="Ficha previa de registro"
    >
      <p className="tracking-brand text-[0.65rem] text-gold">Ficha previa · por confirmar</p>

      {!editing ? (
        <div className="mt-3 divide-y divide-border">
          {row("Tipo", COST_KIND_LABEL[d.kind])}
          {row("Importe", currency(d.amount))}
          {row("Concepto", d.concept)}
          {row("Fecha", longDate(d.date))}
          {row(d.kind === "mano_obra" ? "Persona" : "Proveedor / persona", d.person)}
          {d.kind !== "operativo" &&
            row("Obra", project ? `${project.code ?? ""} ${project.name}`.trim() : "")}
          {d.kind === "produccion" && row("Etapa", d.stage)}
          {d.kind === "mano_obra" && row("Tipo de trabajo", d.role)}
          {d.kind === "operativo" && row("Categoría", d.category)}
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Tipo</Label>
            <Select value={d.kind} onValueChange={(v) => set({ kind: v as CostKind })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(COST_KIND_LABEL) as CostKind[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {COST_KIND_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Importe (USD)</Label>
            <Input
              type="number"
              min={0}
              step="0.01"
              value={d.amount || ""}
              onChange={(e) => set({ amount: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1">
            <Label>Concepto</Label>
            <Input value={d.concept} onChange={(e) => set({ concept: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>Fecha</Label>
            <Input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>{d.kind === "mano_obra" ? "Persona" : "Proveedor / persona"}</Label>
            <Input value={d.person} onChange={(e) => set({ person: e.target.value })} />
          </div>
          {d.kind !== "operativo" && (
            <div className="space-y-1">
              <Label>Obra</Label>
              <Select value={d.projectId} onValueChange={(v) => set({ projectId: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccione la obra" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {`${p.code ?? ""} ${p.name}`.trim()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {d.kind === "produccion" && (
            <div className="space-y-1">
              <Label>Etapa</Label>
              <Select value={d.stage} onValueChange={(v) => set({ stage: v as ProductionStage })}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccione la etapa" />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCTION_STAGES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {d.kind === "mano_obra" && (
            <div className="space-y-1">
              <Label>Tipo de trabajo</Label>
              <Select value={d.role} onValueChange={(v) => set({ role: v as LaborRole })}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccione" />
                </SelectTrigger>
                <SelectContent>
                  {LABOR_ROLES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {d.kind === "operativo" && (
            <div className="space-y-1">
              <Label>Categoría</Label>
              <Select value={d.category} onValueChange={(v) => set({ category: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccione" />
                </SelectTrigger>
                <SelectContent>
                  {GENERAL_CATEGORIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}

      <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
        <li>
          Registrar un costo no registra un pago. Este registro no crea cuenta por pagar ni abono.
        </li>
        {state.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
        {missing.length > 0 && !closed && (
          <li className="text-destructive">Falta completar: {missing.join(", ")}. Use Editar.</li>
        )}
      </ul>

      {status === "error" && (
        <p className="mt-3 text-sm text-destructive">No se guardó. {state.error}</p>
      )}
      {status === "saved" && (
        <p className="mt-3 text-sm">
          Registrado y comprobado en la base de datos. Identificador:{" "}
          <span className="font-mono text-xs">{state.savedId}</span>
        </p>
      )}
      {status === "cancelled" && (
        <p className="mt-3 text-sm text-muted-foreground">Registro cancelado. No se guardó nada.</p>
      )}

      {!closed && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => void confirm()}
            disabled={status === "saving" || missing.length > 0}
          >
            {status === "saving"
              ? "Guardando…"
              : status === "error"
                ? "Reintentar registro"
                : "Confirmar registro"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={status === "saving"}
            onClick={() => setEditing(!editing)}
          >
            {editing ? "Ver ficha" : "Editar"}
          </Button>
          <Button size="sm" variant="ghost" disabled={status === "saving"} onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      )}
    </div>
  );
}
