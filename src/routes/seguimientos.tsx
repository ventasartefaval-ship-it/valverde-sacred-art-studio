import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { FollowUpsBoard } from "@/components/crm/FollowUpsBoard";
import { FollowUpAutomation } from "@/components/crm/FollowUpAutomation";

export const Route = createFileRoute("/seguimientos")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Seguimientos · Valverde Sacrum" },
      { name: "description", content: "Contactos pendientes, próximos seguimientos y oportunidades vencidas." },
      { property: "og:title", content: "Seguimientos · Valverde Sacrum" },
      { property: "og:description", content: "Contactos pendientes, próximos seguimientos y oportunidades vencidas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SeguimientosPage,
});

function SeguimientosPage() {
  return (
    <AppShell title="Seguimientos" subtitle="Contactos pendientes, próximos y vencidos">
      <div className="space-y-6">
        <FollowUpAutomation />
        <FollowUpsBoard />
      </div>
    </AppShell>
  );
}
