import { projectDocumentGroups } from "@/lib/documents/project-links";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { documentUrl, loadArchive } from "@/lib/documents/repo";
import type { DocumentRecord, Dossier } from "@/lib/documents/model";

export function ProjectDocuments({ projectId, clientId }: { projectId: string; clientId: string }) {
  const [archive, setArchive] = useState<{
    documents: DocumentRecord[];
    dossiers: Dossier[];
  } | null>(null);
  const [error, setError] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setArchive(null);
    setError("");
    loadArchive()
      .then((data) => {
        if (active) setArchive(data);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [projectId, clientId, revision]);
  const { project: projectDocs, client: clientDocs } = projectDocumentGroups(
    archive?.documents ?? [],
    archive?.dossiers ?? [],
    projectId,
    clientId,
  );
  async function open(d: DocumentRecord) {
    // Open synchronously so mobile browsers retain the user's click authorization.
    const target = window.open("about:blank", "_blank");
    if (!target) {
      setError("Permita abrir ventanas para consultar el archivo original.");
      return;
    }
    target.opener = null;
    setOpening(d.id);
    setError("");
    try {
      target.location.href = await documentUrl(d);
    } catch (e) {
      target.close();
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOpening(null);
    }
  }
  function list(documents: DocumentRecord[]) {
    return documents.length ? (
      <ul className="space-y-3">
        {documents.map((d) => (
          <li
            key={d.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
          >
            <div className="min-w-0">
              <p className="break-words text-sm font-medium">{d.title}</p>
              <p className="text-xs text-muted-foreground">
                {d.document_type} · {d.document_date || "Sin fecha"}
              </p>
              {!d.path && (
                <p className="text-xs text-muted-foreground">Referencia sin archivo adjunto</p>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!d.path || opening !== null}
              onClick={() => void open(d)}
            >
              {opening === d.id ? "Abriendo…" : "Abrir original"}
            </Button>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-sm text-muted-foreground">Sin documentos vinculados.</p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setRevision((n) => n + 1)}>
          Actualizar
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link to="/documentos">Gestionar documentos y vínculos</Link>
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!archive && !error && <p role="status">Cargando documentos…</p>}
      {archive && (
        <>
          <h3 className="font-display text-lg">Documentos del proyecto</h3>
          {list(projectDocs)}
          {!!clientId && (
            <>
              <h3 className="font-display text-lg">Otros documentos del cliente</h3>
              <p className="text-xs text-muted-foreground">
                Pueden corresponder a otras obras. Para asociarlos a esta, edite el vínculo en
                Documentos; no necesita subir nuevamente el archivo.
              </p>
              {list(clientDocs)}
            </>
          )}
        </>
      )}
    </div>
  );
}
