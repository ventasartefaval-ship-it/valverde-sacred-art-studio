import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import type { normalizeMetaInsight } from "@/lib/meta-ads/connection.server";
type Period = "last_7d" | "last_30d";
type Snapshot = {
  verifiedAt: string;
  attribution: string;
  period: Period;
  accounts: {
    accountId: string;
    accountName: string;
    currency: string;
    hasMore: boolean;
    campaigns: ReturnType<typeof normalizeMetaInsight>[];
  }[];
};
export function MetaResults({
  aiReady,
  onAnalyze,
}: {
  aiReady: boolean;
  onAnalyze: (period: Period) => void;
}) {
  const [period, setPeriod] = useState<Period>("last_7d");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function load() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setSnapshot(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw Error("Inicia sesión en Valverde.");
      const response = await fetch("/api/meta-ads/insights", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + data.session.access_token,
        },
        body: JSON.stringify({ period }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "No se pudieron leer los resultados de Meta.");
      setSnapshot(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron leer los resultados.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const value = (n: number | null) =>
    n === null ? "Sin dato" : n.toLocaleString("es-EC", { maximumFractionDigits: 2 });
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-primary">Datos reales</p>
        <h3 className="mt-2 text-2xl font-medium">Resultados de Meta</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Lee las cuentas guardadas en Conexión. Consultar resultados no activa ni modifica anuncios.
      </p>
      <label className="block text-sm">
        Período
        <select
          value={period}
          disabled={busy}
          onChange={(e) => {
            setPeriod(e.target.value as Period);
            setSnapshot(null);
            setError("");
          }}
          className="mt-2 w-full rounded-xl border bg-background px-3 py-3"
        >
          <option value="last_7d">Últimos 7 días</option>
          <option value="last_30d">Últimos 30 días</option>
        </select>
      </label>
      <Button disabled={busy} onClick={() => void load()}>
        {busy ? "Leyendo Meta…" : "Consultar resultados reales"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {snapshot && (
        <>
          <p className="text-xs text-muted-foreground">
            Lectura: {new Date(snapshot.verifiedAt).toLocaleString("es-EC")}. Las fechas de cada
            campaña corresponden al período devuelto por Meta.
          </p>
          {snapshot.accounts.map((account) => (
            <section key={account.accountId} className="space-y-3">
              <h4 className="font-medium">
                {account.accountName} · {account.currency}
              </h4>
              <p className="text-xs text-muted-foreground">{account.accountId}</p>
              {!account.campaigns.length && (
                <p className="text-sm">
                  Meta no devolvió resultados de campañas en este período. Esto no demuestra que la
                  cuenta carezca de campañas.
                </p>
              )}
              {account.campaigns.map((c, index) => (
                <article key={c.id || index} className="space-y-3 rounded-xl border p-4">
                  <div>
                    <h5 className="text-sm font-medium">{c.name}</h5>
                    <p className="text-xs text-muted-foreground">
                      {c.since || "Fecha no disponible"} — {c.until || "Fecha no disponible"} ·{" "}
                      {c.currency || account.currency}
                    </p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                    {[
                      ["Gasto", c.spend],
                      ["Impresiones", c.impressions],
                      ["Alcance", c.reach],
                      ["Clics en enlaces", c.linkClicks],
                      ["CTR (todos, %)", c.ctr],
                      ["CPC (todos)", c.cpc],
                    ].map(([label, n]) => (
                      <div key={String(label)}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd>{value(n as number | null)}</dd>
                      </div>
                    ))}
                  </dl>
                  {!!c.actions.length && (
                    <details className="text-xs">
                      <summary className="cursor-pointer">Acciones atribuidas por Meta</summary>
                      <ul className="mt-2 space-y-1">
                        {c.actions.map((a, i) => (
                          <li key={i}>
                            {a.type}: {value(a.value)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </article>
              ))}
              {account.hasMore && (
                <p className="text-xs text-muted-foreground">
                  Lista parcial: se muestran hasta 50 campañas. No representa el total de la cuenta.
                </p>
              )}
            </section>
          ))}
          <p className="text-xs text-muted-foreground">
            {snapshot.attribution} Los formularios y las conversaciones no son ventas ni contactos
            verificados.
          </p>
          <Button disabled={!aiReady || busy} onClick={() => onAnalyze(period)}>
            Analizar con IA
          </Button>
          {!aiReady && (
            <p className="text-sm text-muted-foreground">
              Falta activar la IA. Por ahora puedes consultar los datos reales. No se realiza
              ninguna consulta de IA de pago.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Al analizar, se actualizan los resultados y se comparten las métricas agregadas y los
            nombres de campañas con OpenAI. No se incluyen fichas de contactos ni credenciales.
          </p>
        </>
      )}
    </div>
  );
}
