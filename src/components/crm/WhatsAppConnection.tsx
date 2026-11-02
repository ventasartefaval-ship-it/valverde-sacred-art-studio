import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { WhatsAppConnection as Connection } from "@/lib/crm/whatsapp-connection.server";
export function WhatsAppConnection() {
  const [result, setResult] = useState<Connection | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pending = useRef(false);
  async function check(link = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Inicia sesión en Valverde para revisar la conexión.");
      const functions = await import("@/lib/crm/whatsapp-connection.functions");
      const fn = link ? functions.linkWhatsAppConnection : functions.checkWhatsAppConnection;
      setResult(await fn({ headers: { Authorization: "Bearer " + data.session.access_token } }));
    } catch {
      setResult(null);
      setError(
        "No se pudo confirmar la conexión. Comprueba que ingresaste con la cuenta propietaria del taller.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      data-connection-revision={result?.revision}
      className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5"
      aria-label="Conexión de WhatsApp"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg">Conexión de WhatsApp</h2>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void check()}>
          {busy ? "Comprobando…" : "Comprobar conexión"}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {error ||
          result?.message ||
          "Comprueba el acceso al número y el enlace con Meta. Esta comprobación no envía mensajes."}
      </p>
      {result && (
        <p className="text-sm">
          {result.sendEnabled ? "Envío habilitado." : "Envío desactivado."}{" "}
          {result.initialReview
            ? "Las primeras cinco respuestas requieren tu aprobación."
            : "Revisión inicial desactivada."}
        </p>
      )}
      {result?.status === "subscription_missing" && (
        <Button disabled={busy} onClick={() => void check(true)}>
          Enlazar cuenta con el agente
        </Button>
      )}
    </section>
  );
}
