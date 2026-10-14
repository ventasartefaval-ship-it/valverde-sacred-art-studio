import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
type Account = { id: string; name: string; currency: string; status: number };
type Campaign = { id: string; name: string; objective: string; status: string };
export function MetaConnection({ onConnection }: { onConnection: (connected: boolean) => void }) {
  const [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [connected, setConnected] = useState(false);
  const pending = useRef(false);
  const [savedAccount, setSavedAccount] = useState("");
  const [chosenAccounts, setChosenAccounts] = useState<string[]>([]);
  const [message, setMessage] = useState("Comprobando la configuración de Meta…");
  const [accounts, setAccounts] = useState<Account[]>([]),
    [selected, setSelected] = useState(""),
    [campaigns, setCampaigns] = useState<Campaign[]>([]),
    [verifiedAt, setVerifiedAt] = useState("");
  async function call(action: string, data: object = {}) {
    const session = await supabase.auth.getSession();
    if (!session.data.session) throw Error("Inicia sesión en Valverde.");
    const response = await fetch("/api/meta-ads/" + action, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + session.data.session.access_token,
      },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok && !(action === "status" && result.setupPending))
      throw Error(
        (result.error || "No se pudo consultar Meta.") +
          (result.diagnostic ? ` (${result.diagnostic})` : ""),
      );
    return result;
  }
  async function action(
    kind: "status" | "start" | "accounts" | "select" | "campaigns" | "disconnect",
  ) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await call(kind, kind === "select" ? { accountIds: chosenAccounts } : {});
      if (kind === "start") {
        const url = new URL(result.authorization);
        if (
          url.protocol !== "https:" ||
          url.hostname !== "www.facebook.com" ||
          !/^\/v\d+\.0\/dialog\/oauth$/.test(url.pathname)
        )
          throw Error("Autorización de Meta no válida.");
        window.location.assign(url.toString());
        return;
      }
      if (kind === "status") {
        setReady(!result.setupPending);
        setConnected(!!result.connected);
        setSelected(result.selected || "");
        setSavedAccount(result.selected || "");
        setChosenAccounts(result.selectedAccounts || (result.selected ? [result.selected] : []));
        onConnection(!!result.connected);
        setMessage(
          result.setupPending
            ? `Falta configuración del servidor${result.missingSettings?.length ? ": " + result.missingSettings.join(", ") : ". Comprueba el dominio y formato de las claves"}. La cuenta todavía no está conectada.`
            : result.connected
              ? "Meta autorizado. Consulta tus cuentas y comprueba cuál deseas usar."
              : "Configuración lista. Conecta Meta para autorizar el acceso.",
        );
      } else if (kind === "accounts") {
        setAccounts(result.accounts);
        setVerifiedAt(result.verifiedAt);
        setMessage(
          result.accounts.length
            ? `Cuentas verificadas en Meta.${result.hasMore ? " Hay más cuentas que las mostradas; revisa el acceso antes de elegir." : ""}`
            : "Meta no devolvió cuentas publicitarias para esta autorización.",
        );
      } else if (kind === "select") {
        setSavedAccount(result.selected);
        setSelected(result.selected);
        setChosenAccounts(result.selectedAccounts);
        setCampaigns([]);
        setMessage("Cuenta seleccionada. Puedes consultar las campañas existentes.");
      } else if (kind === "campaigns") {
        setCampaigns(result.campaigns);
        setVerifiedAt(result.verifiedAt);
        setMessage(
          `Campañas leídas de Meta: ${result.campaigns.length}.${result.hasMore ? " Lista parcial; hay más campañas." : ""}`,
        );
      } else {
        setConnected(false);
        onConnection(false);
        setAccounts([]);
        setCampaigns([]);
        setSelected("");
        setSavedAccount("");
        setChosenAccounts([]);
        setMessage(result.note || "Meta desconectado de Valverde.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo consultar Meta.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    void action("status");
  }, []);
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-primary">Estado real</p>
        <h3 className="mt-2 text-2xl font-medium">Conexión con Meta</h3>
      </div>
      <p className="text-sm leading-relaxed" role="status">
        {message}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !ready} onClick={() => void action("start")}>
          {connected ? "Renovar autorización" : "Conectar con Meta"}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void action("status")}>
          Comprobar conexión
        </Button>
        {connected && (
          <>
            <Button variant="outline" disabled={busy} onClick={() => void action("accounts")}>
              Consultar cuentas
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void action("disconnect")}>
              Desconectar
            </Button>
          </>
        )}
      </div>
      {!!accounts.length && (
        <div className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">
              Selecciona una o dos cuentas publicitarias
            </legend>
            {accounts.map((a) => (
              <label key={a.id} className="flex items-start gap-3 rounded-xl border p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={chosenAccounts.includes(a.id)}
                  disabled={busy || (!chosenAccounts.includes(a.id) && chosenAccounts.length >= 2)}
                  onChange={(e) => {
                    const ids = e.target.checked
                      ? [...chosenAccounts, a.id]
                      : chosenAccounts.filter((id) => id !== a.id);
                    setChosenAccounts(ids);
                    setSelected(ids[0] || "");
                    setCampaigns([]);
                  }}
                />
                <span>
                  {a.name} · {a.currency}
                  <span className="block text-xs text-muted-foreground">{a.id}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <Button disabled={busy || !chosenAccounts.length} onClick={() => void action("select")}>
            Guardar selección de cuentas
          </Button>
        </div>
      )}
      {connected && savedAccount && selected === savedAccount && (
        <Button variant="outline" disabled={busy} onClick={() => void action("campaigns")}>
          Consultar campañas de la cuenta principal
        </Button>
      )}
      {!!campaigns.length && (
        <ul className="space-y-2">
          {campaigns.map((c) => (
            <li key={c.id} className="rounded-xl border p-3">
              <p className="text-sm font-medium">{c.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {c.status} · {c.objective}
              </p>
            </li>
          ))}
        </ul>
      )}
      {verifiedAt && (
        <p className="text-xs text-muted-foreground">
          Última lectura real: {new Date(verifiedAt).toLocaleString("es-EC")}
        </p>
      )}
      <div className="rounded-xl border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
        Esta conexión permite leer campañas y consultar resultados de hasta dos cuentas. La IA se
        activa por separado; las estadísticas orgánicas de Instagram, la recuperación de leads y la
        ejecución de cambios requieren integración adicional. No hay aumentos de presupuesto ni
        cambios automáticos. Introduce contraseñas únicamente en Facebook; las credenciales privadas
        del servidor se configuran en el alojamiento.
      </div>
    </div>
  );
}
