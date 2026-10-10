import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loadPhotos } from "@/lib/photos/repo";
import type { Photo } from "@/lib/photos/model";
import { loadArchive } from "@/lib/documents/repo";
import type { DocumentRecord } from "@/lib/documents/model";
import type { Project } from "@/lib/types";
import { todayISO } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useProjectManagement } from "@/lib/projects/use-project-management";
import { approveSketch, createSketch } from "@/lib/projects/repo";
import { latestSketch, needsSketchApproval, type SketchVersion } from "@/lib/projects/model";

export function SketchApproval({ project }: { project: Project }) {
  const { clients } = useStore();
  const management = useProjectManagement();
  const [photos, setPhotos] = useState<Photo[]>([]),
    [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [photo, setPhoto] = useState(""),
    [evidence, setEvidence] = useState("");
  const [date, setDate] = useState(todayISO),
    [medium, setMedium] = useState<NonNullable<SketchVersion["acceptance"]>>("Documento firmado");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const current = latestSketch(management.sketches, project.id);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      Promise.all([loadPhotos("project", project.id), loadArchive()])
        .then(([p, d]) => {
          if (active) {
            setPhotos(p);
            setDocs(d.documents.filter((x) => x.project_id === project.id && x.path));
            setError("");
          }
        })
        .catch((e) => {
          if (active) setError(String(e.message));
        });
    };
    refresh();
    window.addEventListener("work-photos-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("work-photos-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [project.id]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      await management.refetch();
      toast.success("Aprobación actualizada");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  function print() {
    if (!current) return;
    const win = window.open("", "_blank");
    if (!win) {
      setError("Permita abrir ventanas para preparar el documento.");
      return;
    }
    win.opener = null;
    const doc = win.document;
    doc.title = `Aprobación del boceto · ${project.name}`;
    const style = doc.createElement("style");
    style.textContent =
      "body{font:16px Georgia,serif;max-width:760px;margin:40px auto;padding:24px;color:#222}img{max-width:100%;max-height:420px;object-fit:contain}p{line-height:1.6}@media print{button{display:none}}";
    doc.head.append(style);
    for (const text of [
      "VALVERDE SACRUM — APROBACIÓN DEL BOCETO",
      `Proyecto: ${project.name} (${project.code || project.id})`,
      `Cliente: ${clients.find((c) => c.id === project.clientId)?.organization || clients.find((c) => c.id === project.clientId)?.name || "Sin cliente"}`,
      `Boceto: versión ${current.version}`,
      `Medidas y materiales: ${project.dimensions || "Según especificaciones anexas"}`,
    ]) {
      const p = doc.createElement("p");
      p.textContent = text;
      doc.body.append(p);
    }
    const selected = photos.find((p) => p.id === current.photo_id);
    if (selected) {
      const img = doc.createElement("img");
      img.src = selected.url;
      img.alt = `Boceto versión ${current.version}`;
      doc.body.append(img);
    }
    for (const text of [
      "Declaro que he revisado y acepto el boceto de esta versión para la producción de la obra. Cualquier modificación posterior requiere una nueva aceptación.",
      "Nombre de quien aprueba: __________________________",
      "Fecha: __________________   Firma: __________________",
      "Este documento por sí solo no registra la aprobación. Conserve y adjunte la aceptación firmada o la confirmación escrita del cliente.",
    ]) {
      const p = doc.createElement("p");
      p.textContent = text;
      doc.body.append(p);
    }
    const button = doc.createElement("button");
    button.textContent = "Imprimir o guardar PDF";
    button.onclick = () => win.print();
    doc.body.append(button);
  }
  return (
    <section className="space-y-4">
      <h3 className="font-display text-xl">Aprobación del boceto</h3>
      {management.data && needsSketchApproval(project, management.sketches) && (
        <p
          role="alert"
          className="rounded border border-red-600 bg-red-50 p-3 font-bold text-red-800"
        >
          ATENCIÓN: BOCETO SIN APROBAR
        </p>
      )}
      {(error || management.error) && (
        <p role="alert" className="text-destructive">
          {error || management.error?.message}
        </p>
      )}
      {project.sketchRequirement === "not_applicable" && (
        <p>No aplica: {project.sketchJustification}</p>
      )}
      {!project.sketchRequirement && (
        <p className="text-sm text-muted-foreground">
          Defina en Información general si esta obra requiere boceto. El registro histórico no se ha
          clasificado automáticamente.
        </p>
      )}
      <label className="grid gap-2 text-sm">
        Seleccionar boceto definitivo de la galería
        <select
          className="rounded border bg-background p-2"
          value={photo}
          onChange={(e) => setPhoto(e.target.value)}
        >
          <option value="">Seleccione fotografía existente</option>
          {photos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.original_name} · {p.category}
            </option>
          ))}
        </select>
      </label>
      <Button
        disabled={busy || !photo || !!management.error || management.isPending}
        onClick={() =>
          void run(async () => {
            await createSketch(project.id, photo);
            setPhoto("");
            setEvidence("");
          })
        }
      >
        {current ? "Registrar nueva versión (requiere aprobación)" : "Registrar boceto definitivo"}
      </Button>
      {current && (
        <>
          <p>
            Versión {current.version} ·{" "}
            {current.approved_at
              ? `Aprobada el ${new Date(current.approved_at).toLocaleDateString("es-EC")}`
              : "Pendiente de aprobación"}
          </p>
          {photos.find((p) => p.id === current.photo_id) && (
            <img
              className="max-h-64 w-full object-contain"
              src={photos.find((p) => p.id === current.photo_id)!.url}
              alt={`Boceto definitivo versión ${current.version}`}
            />
          )}
          <Button variant="outline" onClick={print}>
            Preparar documento de aprobación
          </Button>
          {!current.approved_at && (
            <div className="grid gap-3 rounded border p-3">
              <p className="text-sm">
                Aprueba:{" "}
                {clients.find((c) => c.id === project.clientId)?.organization ||
                  clients.find((c) => c.id === project.clientId)?.name ||
                  "Seleccione el cliente en Información general"}
              </p>
              <label className="grid gap-1 text-sm">
                Fecha de aprobación
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className="grid gap-1 text-sm">
                Medio de aceptación
                <select
                  className="rounded border bg-background p-2"
                  value={medium}
                  onChange={(e) => setMedium(e.target.value as typeof medium)}
                >
                  {["Documento firmado", "WhatsApp", "Correo electrónico"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Evidencia de aceptación
                <select
                  className="rounded border bg-background p-2"
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                >
                  <option value="">Seleccione evidencia existente</option>
                  {docs.map((d) => (
                    <option key={d.id} value={`document:${d.id}`}>
                      {d.title}
                    </option>
                  ))}
                  {photos
                    .filter(
                      (p) =>
                        p.id !== current.photo_id &&
                        ["Evidencia de aprobación", "Captura de WhatsApp"].includes(p.category),
                    )
                    .map((p) => (
                      <option key={p.id} value={`photo:${p.id}`}>
                        {p.original_name}
                      </option>
                    ))}
                </select>
              </label>
              <p className="text-xs text-muted-foreground">
                Adjunte la confirmación en Galería como «Evidencia de aprobación» o «Captura de
                WhatsApp», o en Documentos vinculada a este proyecto. El boceto solo no acredita
                aceptación.
              </p>
              <Button
                disabled={busy || !evidence || !date || !project.clientId}
                onClick={() =>
                  void run(async () => {
                    const [kind, id] = evidence.split(":");
                    await approveSketch(current.id, {
                      client_id: project.clientId,
                      approved_at: `${date}T00:00:00-05:00`,
                      acceptance: medium,
                      evidence_document_id: kind === "document" ? id! : null,
                      evidence_photo_id: kind === "photo" ? id! : null,
                    });
                  })
                }
              >
                Registrar aprobación con evidencia
              </Button>
            </div>
          )}
        </>
      )}
      <details>
        <summary>Historial de versiones</summary>
        {management.sketches
          .filter((s) => s.project_id === project.id)
          .sort((a, b) => b.version - a.version)
          .map((s) => (
            <p className="py-1 text-sm" key={s.id}>
              Versión {s.version} ·{" "}
              {s.approved_at ? `${s.acceptance} · ${s.approved_at.slice(0, 10)}` : "Sin aprobar"}
            </p>
          ))}
      </details>
      <Link to="/documentos" className="text-sm underline">
        Abrir archivo documental
      </Link>
    </section>
  );
}
