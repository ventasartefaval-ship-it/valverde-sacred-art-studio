import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { MetaAdsWorkspace } from "@/components/meta-ads/MetaAdsWorkspace";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/agente-meta-ads")({
  head: () => ({ meta: [{ title: "Agente Meta Ads e Instagram | Valverde Sacrum" }] }),
  component: MetaAdsAgentPage,
});
function MetaAdsAgentPage() {
  const { authed, userEmail } = useStore();
  return (
    <AppShell title="Agente Meta Ads" subtitle="Publicidad e Instagram" conversation>
      {authed && <MetaAdsWorkspace key={userEmail} />}
    </AppShell>
  );
}
