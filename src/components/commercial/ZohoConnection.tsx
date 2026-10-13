import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export function ZohoConnection() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    "Zoho todavía no conectado. Conexión disponible solo en pruebas locales.",
  );
  async function action(kind: "start" | "status" | "disconnect") {
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Inicie sesión en la versión local del sistema.");
      const response = await fetch(`/api/commercial-mail/zoho/${kind}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo consultar la conexión Zoho.");
      if (kind === "start") {
        const url = new URL(result.authorization);
        if (
          url.protocol !== "https:" ||
          ![
            "accounts.zoho.com",
            "accounts.zoho.eu",
            "accounts.zoho.in",
            "accounts.zoho.com.au",
            "accounts.zoho.jp",
            "accounts.zohocloud.ca",
          ].includes(url.hostname)
        )
          throw new Error("Destino OAuth no válido.");
        window.location.assign(url.toString());
      } else
        setMessage(
          result.connected
            ? "Buzón institucional conectado en modo lectura local. Envíos bloqueados."
            : "Zoho sin conectar.",
        );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 rounded border p-3">
      <p className="text-sm" role="status">
        {message}
      </p>
      <p className="text-sm text-muted-foreground">
        Se solicitará únicamente lectura de cuenta y mensajes. La sesión de prueba caduca en una
        hora y se pierde al reiniciar el servidor. La importación de respuestas aún no está
        habilitada.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void action("start")}>
          Autorizar lectura de Zoho
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void action("status")}>
          Comprobar conexión
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void action("disconnect")}>
          Desconectar y revocar
        </Button>
      </div>
    </div>
  );
}
