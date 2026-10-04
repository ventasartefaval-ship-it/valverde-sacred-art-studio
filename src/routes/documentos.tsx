import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { DocumentWorkspace } from "@/components/documents/DocumentWorkspace";
export const Route = createFileRoute("/documentos")({
  head: () => ({ meta: [{ title: "Documentos · Valverde Sacrum Manager" }] }),
  component: () => (
    <AppShell title="Documentos" subtitle="Asistente Documental Valverde">
      <DocumentWorkspace />
    </AppShell>
  ),
});
