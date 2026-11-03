import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { WhatsAppInbox } from "@/components/crm/WhatsAppInbox";
import { WhatsAppConnection } from "@/components/crm/WhatsAppConnection";
import { WhatsAppLeads } from "@/components/crm/WhatsAppLeads";
import { CrmWorkspace } from "@/components/crm/CrmWorkspace";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/crm")({
  ssr: false,
  head: () => ({ meta: [{ title: "CRM · Valverde Sacrum" }] }),
  component: CrmPage,
});
function CrmPage() {
  const { clients } = useStore();
  return (
    <AppShell title="CRM" subtitle="Consultas, oportunidades y próximos pasos">
      <div className="mb-4 flex flex-wrap gap-4 text-sm">
        <Link to="/clientes" className="underline underline-offset-4">
          Fichas de clientes
        </Link>
        <Link to="/cotizador" className="underline underline-offset-4">
          Cotizaciones
        </Link>
        <Link to="/seguimientos" className="underline underline-offset-4">
          Seguimientos
        </Link>
        <Link to="/ventas" className="underline underline-offset-4">
          Ventas y metas
        </Link>
      </div>
      <div className="space-y-6">
        <WhatsAppConnection />
        <WhatsAppInbox />
        <WhatsAppLeads />
        <CrmWorkspace clients={clients} />
      </div>
    </AppShell>
  );
}
