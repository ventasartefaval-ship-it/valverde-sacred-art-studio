import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { KnowledgeWorkspace } from "@/components/valverde/KnowledgeWorkspace";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/cerebro-valverde")({
  head: () => ({ meta: [{ title: "Cerebro Valverde · Valverde Sacrum Manager" }] }),
  component: CerebroPage,
});
function CerebroPage() {
  const { authed, userEmail } = useStore();
  return (
    <AppShell title="Cerebro Valverde" subtitle="Conocimiento y experiencia del taller">
      {authed && <KnowledgeWorkspace key={userEmail} />}
    </AppShell>
  );
}
