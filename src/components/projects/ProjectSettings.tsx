import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import type { Project } from "@/lib/types";
import { QUALITY_CHECKS } from "@/lib/projects/model";
import { projectAudit } from "@/lib/projects/repo";
import { useProjectManagement } from "@/lib/projects/use-project-management";
export function ProjectSettings({ project }: { project: Project }) {
  const { saveProject } = useStore();
  const management = useProjectManagement();
  const [draft, setDraft] = useState(project),
    [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<Awaited<ReturnType<typeof projectAudit>>>([]),
    [auditError, setAuditError] = useState("");
  useEffect(() => {
    setDraft(project);
  }, [project]);
  async function save() {
    if (draft.sketchRequirement === "not_applicable" && !draft.sketchJustification?.trim()) {
      toast.error("Justifique por qué no aplica la aprobación del boceto.");
      return;
    }
    setBusy(true);
    try {
      await saveProject(draft);
      await management.refetch();
      toast.success("Configuración y controles guardados");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const toggle = (key: "qualityChecks" | "criticalDocuments", label: string, checked: boolean) =>
    setDraft({
      ...draft,
      [key]: checked
        ? [...(draft[key] ?? []), label]
        : (draft[key] ?? []).filter((s) => s !== label),
    });
  return (
    <section className="space-y-4 rounded border p-4">
      <h3 className="font-display text-lg">Clasificación y controles de la obra</h3>
      {management.error && (
        <p role="alert" className="text-sm text-destructive">
          {management.error.message}
        </p>
      )}
      <label className="grid gap-1 text-sm">
        Tipo de proyecto
        <select
          className="rounded border bg-background p-2"
          value={draft.projectKind ?? ""}
          onChange={(e) =>
            setDraft({ ...draft, projectKind: e.target.value as Project["projectKind"] })
          }
        >
          <option value="" disabled>
            Histórico sin clasificar
          </option>
          <option value="commission">Encargo de cliente</option>
          <option value="own">Producción propia</option>
        </select>
      </label>
      <p className="text-xs text-muted-foreground">
        Cambiar la clasificación conserva el cliente, los cobros y la relación comercial existente.
        El comprador se registra en Inventario cuando se vende una obra propia.
      </p>
      <label className="grid gap-1 text-sm">
        Modalidad de venta
        <select
          className="rounded border bg-background p-2"
          value={draft.saleMethod ?? ""}
          onChange={(e) =>
            setDraft({ ...draft, saleMethod: e.target.value as Project["saleMethod"] })
          }
        >
          <option value="" disabled>
            Sin especificar
          </option>
          <option value="quote">Con cotización</option>
          <option value="whatsapp">Compra por WhatsApp</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Aprobación del boceto
        <select
          className="rounded border bg-background p-2"
          value={draft.sketchRequirement ?? ""}
          onChange={(e) =>
            setDraft({
              ...draft,
              sketchRequirement: e.target.value as Project["sketchRequirement"],
            })
          }
        >
          <option value="" disabled>
            Por definir
          </option>
          <option value="required">Requiere aprobación documentada</option>
          <option value="not_applicable">No aplica</option>
        </select>
      </label>
      {draft.sketchRequirement === "not_applicable" && (
        <label className="grid gap-1 text-sm">
          Justificación obligatoria
          <Input
            value={draft.sketchJustification ?? ""}
            onChange={(e) => setDraft({ ...draft, sketchJustification: e.target.value })}
          />
        </label>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-medium">Control técnico · {project.workType}</legend>
        {QUALITY_CHECKS[project.workType].map((c) => (
          <label key={c} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.qualityChecks?.includes(c) ?? false}
              onChange={(e) => toggle("qualityChecks", c, e.target.checked)}
            />
            {c === "Factura (referencia)" ? "Factura" : c}
          </label>
        ))}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-medium">Documentación crítica requerida para esta obra</legend>
        {["Cotización", "Contrato", "Factura (referencia)", "Acta de entrega-recepción"].map(
          (c) => (
            <label key={c} className="flex gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.criticalDocuments?.includes(c) ?? false}
                onChange={(e) => toggle("criticalDocuments", c, e.target.checked)}
              />
              {c === "Factura (referencia)" ? "Factura" : c}
            </label>
          ),
        )}
      </fieldset>
      <Button
        disabled={busy || !!management.error || management.isPending}
        onClick={() => void save()}
      >
        Guardar configuración y controles
      </Button>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open)
            void projectAudit(project.id)
              .then((data) => {
                setAudit(data);
                setAuditError("");
              })
              .catch((err) => setAuditError(err.message));
        }}
      >
        <summary>Historial de cambios importantes</summary>
        {auditError && <p role="alert">{auditError}</p>}
        {audit.map((a) => (
          <div key={a.id} className="border-b py-2 text-xs">
            <p>
              {new Date(a.created_at).toLocaleString("es-EC")} · {a.action}
            </p>
            <details>
              <summary>Consultar valores registrados</summary>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap">
                {JSON.stringify({ antes: a.before_data, después: a.after_data }, null, 2)}
              </pre>
            </details>
          </div>
        ))}
      </details>
    </section>
  );
}
