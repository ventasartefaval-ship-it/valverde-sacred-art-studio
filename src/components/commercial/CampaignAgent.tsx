import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import type {
  CampaignSnapshot,
  CampaignSummary,
} from "@/lib/commercial/mail/campaigns.server";

const ACCOUNT_HOSTS = [
  "accounts.zoho.com",
  "accounts.zoho.eu",
  "accounts.zoho.in",
  "accounts.zoho.com.au",
  "accounts.zoho.jp",
  "accounts.zohocloud.ca",
];
export function CampaignAgent({ userEmail }: { userEmail: string }) {
  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    "Conecte Zoho Campaigns para activar el agente de envío.",
  );
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [selected, setSelected] = useState("");
  const [snapshot, setSnapshot] = useState<CampaignSnapshot | null>(null);
  const [approval, setApproval] = useState("");
  const [blocked, setBlocked] = useState("");
  async function request(action: string, body?: object) {
    const { data } = await supabase.auth.getSession();
    if (!data.session)
      throw new Error("Inicie sesión en Valverde Sacrum Manager.");
    const response = await fetch(
      `/api/commercial-mail/zoho/campaigns/${action}`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          "Content-Type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    const result = await response.json();
    if (!response.ok && !(action === "status" && result.setupPending))
      throw new Error(result.error || "No se pudo consultar Zoho Campaigns.");
    return result;
  }
  useEffect(() => {
    let active = true;
    setConnected(false);
    setReady(false);
    setCampaigns([]);
    setSelected("");
    setSnapshot(null);
    setApproval("");
    setBlocked("");
    request("status")
      .then((result) => {
        if (!active) return;
        setConnected(result.connected);
        setReady(!result.setupPending);
        setLocalOnly(!!result.localOnly);
        setMessage(
          result.setupPending
            ? result.error || "Agente pendiente de configurar en el servidor."
            : result.connected
              ? "Agente conectado a Zoho Campaigns."
              : "Conecte Zoho Campaigns para activar el agente de envío.",
        );
      })
      .catch(() => {
        if (active)
          setMessage(
            "No se pudo verificar el agente. Compruebe la configuración del servidor.",
          );
      });
    return () => {
      active = false;
    };
  }, [userEmail]);
  async function action(
    kind: "start" | "list" | "prepare" | "send" | "disconnect",
  ) {
    setBusy(true);
    try {
      if (kind === "start") {
        const result = await request("start");
        const url = new URL(result.authorization);
        if (
          url.protocol !== "https:" ||
          !ACCOUNT_HOSTS.includes(url.hostname) ||
          url.username ||
          url.password
        )
          throw new Error("Destino de autorización no válido.");
        window.location.assign(url.toString());
      } else if (kind === "list") {
        const result = await request("list");
        setCampaigns(result.campaigns);
        setSnapshot(null);
        setApproval("");
        setBlocked("");
        setSelected(
          result.campaigns.length === 1 ? result.campaigns[0].key : "",
        );
        setMessage(
          result.campaigns.length
            ? "Seleccione la campaña preparada en Zoho."
            : "No hay campañas recientes.",
        );
      } else if (kind === "prepare") {
        setApproval("");
        setSnapshot(null);
        setBlocked("");
        const result = await request("prepare", { key: selected });
        setSnapshot(result.snapshot);
        setApproval(result.approval);
        setBlocked(result.blocked);
        setMessage(
          result.blocked ||
            "Datos comprobados. El botón autoriza una sola solicitud de envío; Zoho aplicará su revisión antes de entregar los correos.",
        );
      } else if (kind === "send") {
        const currentApproval = approval;
        setApproval(""); // No reintentar si se pierde la respuesta de red.
        const result = await request("send", {
          approval: currentApproval,
          authorized: true,
        });
        setMessage(result.message);
        setBlocked(
          result.attempt?.state === "rejected"
            ? "Solicitud rechazada por Zoho. Complete la revisión y el lanzamiento en Zoho Campaigns."
            : "Este intento quedó registrado. Consulte la campaña en Zoho para ver las entregas.",
        );
      } else {
        await request("disconnect");
        setConnected(false);
        setCampaigns([]);
        setSnapshot(null);
        setApproval("");
        setMessage("Agente desconectado de Zoho Campaigns.");
      }
    } catch (error) {
      setMessage(
        kind === "send"
          ? `${(error as Error).message} Consulte el estado en Zoho antes de repetir la operación.`
          : (error as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="space-y-3 rounded border p-3"
      aria-label="Agente de envío comercial"
    >
      <h3 className="font-medium">Agente de envío · Zoho Campaigns</h3>
      <p className="text-sm" role="status">
        {message}
      </p>
      <p className="text-sm text-muted-foreground">
        Solicita el envío de la campaña que revise y autorice aquí. Zoho
        controla su revisión, las bajas y la entrega. Cada envío necesita su
        autorización; no se repite automáticamente.
        {localOnly &&
          " La conexión de prueba local dura una hora y se pierde al reiniciar el servidor."}
        {!localOnly &&
          ready &&
          " La conexión se conserva de forma privada en el servidor y está disponible desde el teléfono."}
        No necesita un modelo de IA para enviar.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || !ready}
          variant="outline"
          onClick={() => action("start")}
        >
          {connected
            ? "Renovar conexión de Campaigns"
            : "Conectar agente de envío"}
        </Button>
        {connected && (
          <>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => action("list")}
            >
              Consultar campañas
            </Button>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => action("disconnect")}
            >
              Desconectar agente
            </Button>
          </>
        )}
        <a
          className="text-sm underline self-center"
          href="https://campaigns.zoho.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir Zoho Campaigns
        </a>
      </div>
      {campaigns.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Campaña para enviar"
            className="h-10 max-w-full rounded border bg-background px-2 text-sm"
            value={selected}
            disabled={busy}
            onChange={(e) => {
              setSelected(e.target.value);
              setSnapshot(null);
              setApproval("");
              setBlocked("");
            }}
          >
            <option value="">Seleccionar campaña</option>
            {campaigns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name} · {c.status}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            disabled={busy || !selected}
            onClick={() => action("prepare")}
          >
            Revisar envío
          </Button>
        </div>
      )}
      {snapshot && (
        <div className="space-y-2 text-sm">
          <p>
            <strong>{snapshot.name}</strong> · Estado en Zoho: {snapshot.status}
          </p>
          <p>
            De: {snapshot.from} · Respuestas: {snapshot.replyTo}
          </p>
          <p>Asunto: {snapshot.subject}</p>
          <p>
            Destinatarios: {snapshot.count} ·{" "}
            {snapshot.lists.map((l) => l.name).join(", ")}
          </p>
          {snapshot.preview && (
            <a
              className="underline"
              href={snapshot.preview}
              target="_blank"
              rel="noopener noreferrer"
            >
              Ver mensaje en Zoho
            </a>
          )}
          {blocked && <p role="alert">{blocked}</p>}
          <Button
            disabled={busy || !approval || !!blocked}
            onClick={() => action("send")}
          >
            Enviar esta campaña a {snapshot.count} destinatarios
          </Button>
        </div>
      )}
    </div>
  );
}
