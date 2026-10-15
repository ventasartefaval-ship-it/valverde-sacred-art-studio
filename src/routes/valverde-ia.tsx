import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { ValverdeChat } from "@/components/valverde/ValverdeChat";
export const Route = createFileRoute("/valverde-ia")({
  head: () => ({
    meta: [
      { title: "Valverde IA · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Consulta los registros del taller y el conocimiento validado de Cerebro Valverde con sus fuentes.",
      },
    ],
  }),
  component: ValverdePage,
});
function ValverdePage() {
  const { authed, userEmail } = useStore();
  return (
    <AppShell
      conversation
      title="Valverde IA"
      subtitle="Asistente de consulta del taller"
      actions={
        <Button asChild variant="outline" size="sm">
          <Link to="/cerebro-valverde">Cerebro Valverde</Link>
        </Button>
      }
    >
      {authed && <ValverdeChat key={userEmail} />}
    </AppShell>
  );
}
