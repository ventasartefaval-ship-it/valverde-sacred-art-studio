import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { loadArchive, documentUrl } from "@/lib/documents/repo";
import type { DocumentRecord } from "@/lib/documents/model";
export function ClientDossier({ clientId }: { clientId: string }) {
  const { projects } = useStore();
  const related = projects.filter((p) => p.clientId === clientId);
  const [archive, setArchive] = useState<Awaited<ReturnType<typeof loadArchive>> | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setArchive(null);
    setError("");
    loadArchive()
      .then((data) => {
        if (active) setArchive(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [clientId]);
  const documents =
    archive?.documents.filter((d) => {
      const dossier = archive.dossiers.find((s) => s.id === d.dossier_id);
      return (
        d.client_id === clientId ||
        dossier?.client_id === clientId ||
        related.some((p) => p.id === d.project_id || p.id === dossier?.project_id)
      );
    }) ?? [];
  async function open(d: DocumentRecord) {
    const win = window.open("about:blank", "_blank");
    if (!win) {
      toast.error("Permita abrir ventanas para consultar el original");
      return;
    }
    win.opener = null;
    try {
      win.location.href = await documentUrl(d);
    } catch (e) {
      win.close();
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-display text-lg">Proyectos y documentos del cliente</h3>
      {related.map((p) => (
        <Link
          key={p.id}
          to="/proyectos"
          search={{ proyecto: p.id }}
          className="block text-sm underline"
        >
          {p.name} · {p.status}
        </Link>
      ))}
      {!related.length && (
        <p className="text-sm text-muted-foreground">Sin proyectos vinculados.</p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!archive && !error && <p>Cargando documentos…</p>}
      {documents.map((d) => (
        <div
          key={d.id}
          className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm"
        >
          <span>
            {d.title} · {d.document_type}
          </span>
          <Button size="sm" variant="outline" disabled={!d.path} onClick={() => void open(d)}>
            {d.path ? "Abrir original" : "Referencia sin archivo"}
          </Button>
        </div>
      ))}
    </section>
  );
}
