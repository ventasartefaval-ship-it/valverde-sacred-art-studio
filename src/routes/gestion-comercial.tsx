import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { MailWorkspace } from "@/components/commercial/MailWorkspace";
import { CommercialMap } from "@/components/commercial/CommercialMap";
import {
  blankPlace,
  directionsUrl,
  DIRECTORY_URL,
  STATUSES,
  type Place,
  type PlaceDraft,
} from "@/lib/commercial/model";
import { loadPlaces, savePlace, importDirectory, directoryCount } from "@/lib/commercial/repo";

export const Route = createFileRoute("/gestion-comercial")({
  ssr: false,
  head: () => ({ meta: [{ title: "Gestión comercial · Valverde Sacrum Manager" }] }),
  component: Page,
});
function Page() {
  const { authed, userEmail } = useStore();
  return (
    <AppShell title="Gestión comercial" subtitle="Guayaquil · Iglesias, parroquias y visitas">
      {authed && <Workspace key={userEmail} />}
    </AppShell>
  );
}
const selectClass = "h-10 w-full rounded border bg-background px-2 text-sm";
function Workspace() {
  const data = useStore();
  const [places, setPlaces] = useState<Place[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(""),
    [sector, setSector] = useState(""),
    [vicariate, setVicariate] = useState(""),
    [seller, setSeller] = useState(""),
    [status, setStatus] = useState(""),
    [view, setView] = useState("Listado");
  const [draft, setDraft] = useState<PlaceDraft | null>(null),
    [previous, setPrevious] = useState<Place | undefined>(),
    [visitResult, setVisitResult] = useState(""),
    [visitDate, setVisitDate] = useState("");
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setPlaces(await loadPlaces());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const edit = useCallback((p: Place) => {
    setPrevious(p);
    const { id, updated_at, ...value } = p;
    void id;
    void updated_at;
    setDraft(value);
    setVisitResult("");
    setVisitDate(new Date().toLocaleDateString("en-CA"));
  }, []);
  const filtered = useMemo(
    () =>
      places.filter(
        (p) =>
          (!search ||
            `${p.name} ${p.address} ${p.email}`
              .toLocaleLowerCase()
              .includes(search.toLocaleLowerCase())) &&
          (!sector || p.sector === sector) &&
          (!vicariate || p.vicariate === vicariate) &&
          (!seller || p.seller_id === seller) &&
          (!status || p.status === status),
      ),
    [places, search, sector, vicariate, seller, status],
  );
  const choices = (key: "sector" | "vicariate") =>
    [...new Set(places.map((p) => p[key]).filter(Boolean))].sort();
  const field = (key: keyof PlaceDraft, label: string, type = "text") => (
    <label className="grid gap-1 text-sm">
      {label}
      <Input
        type={type}
        value={String(draft?.[key] ?? "")}
        onChange={(e) => setDraft((p) => (p ? { ...p, [key]: e.target.value } : p))}
      />
    </label>
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    try {
      let value = { ...draft };
      if (visitResult.trim()) {
        if (!visitDate) throw new Error("Indique la fecha de visita.");
        value = {
          ...value,
          status: value.next_visit ? "Seguimiento" : "Visitada",
          visits: [
            ...value.visits,
            {
              id: crypto.randomUUID(),
              date: visitDate,
              seller_id: value.seller_id,
              result: visitResult.trim(),
              next_visit: value.next_visit || "",
            },
          ],
        };
      }
      await savePlace(value, previous);
      setDraft(null);
      toast.success("Ficha guardada");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function importAll() {
    setBusy(true);
    try {
      await importDirectory();
      toast.success("Directorio incorporado. Las fichas existentes se conservaron.");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <details>
        <summary className="cursor-pointer font-medium">Correo comercial · Borradores y seguimiento</summary>
        <MailWorkspace places={places} />
      </details>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            setPrevious(undefined);
            setDraft(blankPlace());
            setVisitResult("");
            setVisitDate(new Date().toLocaleDateString("en-CA"));
          }}
          disabled={loading || !!error}
        >
          Registrar iglesia
        </Button>
        <Button
          variant="outline"
          onClick={() => void importAll()}
          disabled={busy || loading || !!error}
        >
          Incorporar directorio ({directoryCount})
        </Button>
        <Button variant="outline" onClick={() => void reload()} disabled={busy || loading}>
          Actualizar
        </Button>
        <a
          className="self-center text-sm underline"
          href={DIRECTORY_URL}
          target="_blank"
          rel="noreferrer"
        >
          Ver fuente oficial
        </a>
      </div>
      <p className="text-sm text-muted-foreground">
        Directorio de la Arquidiócesis consultado el 11/10/2026. Sectores, vicarías y correos
        según la fuente (correos publicados, sin comprobar actividad del buzón). Incorporar no
        duplica ni reemplaza fichas existentes. Las parroquias se registran como prospectos;
        puede vincular un cliente cuando corresponda.
      </p>
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : loading ? (
        <p>Cargando directorio…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded border p-4">{places.length} iglesias y parroquias</div>
            <div className="rounded border p-4">
              {places.filter((p) => p.latitude !== null).length} ubicaciones confirmadas
            </div>
            <div className="rounded border p-4">
              {places.filter((p) => p.status === "Seguimiento").length} con seguimiento
            </div>
            <div className="rounded border p-4">
              {places.filter((p) => p.email).length} con correo ·{" "}
              {places.filter((p) => !p.email).length} pendientes
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              aria-label="Buscar iglesia"
              placeholder="Buscar iglesia, dirección o correo"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Filtrar sector"
              className={selectClass}
              value={sector}
              onChange={(e) => setSector(e.target.value)}
            >
              <option value="">Todos los sectores</option>
              {choices("sector").map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar vicaría"
              className={selectClass}
              value={vicariate}
              onChange={(e) => setVicariate(e.target.value)}
            >
              <option value="">Todas las vicarías</option>
              {choices("vicariate").map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar vendedor"
              className={selectClass}
              value={seller}
              onChange={(e) => setSeller(e.target.value)}
            >
              <option value="">Todos los vendedores</option>
              {data.sellers.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar estado"
              className={selectClass}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">Todos los estados</option>
              {STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            {["Listado", "Mapa"].map((v) => (
              <Button
                key={v}
                variant={view === v ? "default" : "outline"}
                onClick={() => setView(v)}
              >
                {v}
              </Button>
            ))}
            <span className="self-center text-sm">
              {filtered.length} resultados · {filtered.filter((p) => p.latitude === null).length}{" "}
              ubicaciones pendientes
            </span>
          </div>
          {view === "Mapa" && <CommercialMap places={filtered} onSelect={edit} />}
          {!filtered.length && (
            <p className="rounded border p-8">
              {places.length
                ? "No hay coincidencias con estos filtros."
                : "Aún no hay iglesias registradas. Incorpore el directorio oficial o registre una iglesia."}
            </p>
          )}
          {view === "Listado" && filtered.length > 0 && (
            <div className="overflow-x-auto rounded border">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted">
                  <tr>
                    {[
                      "Iglesia / parroquia",
                      "Sector / vicaría",
                      "Vendedor",
                      "Estado / próxima visita",
                      "Ubicación",
                      "Acciones",
                    ].map((h) => (
                      <th className="p-3" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => (
                    <tr className="border-t" key={p.id}>
                      <td className="p-3 font-medium">
                        {p.name}
                        <p className="text-xs font-normal text-muted-foreground">
                          {p.address || "Dirección pendiente"}
                        </p>
                        <p className="text-xs font-normal">
                          {p.email ? (
                            <a className="underline" href={`mailto:${p.email}`}>
                              {p.email}
                            </a>
                          ) : (
                            <span className="text-muted-foreground">Correo pendiente</span>
                          )}
                        </p>
                      </td>
                      <td className="p-3">
                        {p.sector || "Sin sector"}
                        <p className="text-xs">{p.vicariate || "Sin vicaría"}</p>
                      </td>
                      <td className="p-3">
                        {data.sellers.find((s) => s.id === p.seller_id)?.name || "Sin asignar"}
                      </td>
                      <td className="p-3">
                        {p.status}
                        <p>{p.next_visit || "Sin fecha"}</p>
                      </td>
                      <td className="p-3">
                        {p.latitude === null ? "Ubicación pendiente" : "Confirmada"}
                        {directionsUrl(p) && (
                          <a
                            className="block underline"
                            href={directionsUrl(p)!}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Cómo llegar · Google Maps
                          </a>
                        )}
                      </td>
                      <td className="p-3">
                        <Button variant="outline" size="sm" onClick={() => edit(p)}>
                          Ficha / visita
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <Dialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle>
            {previous ? "Ficha y visitas" : "Registrar iglesia o parroquia"}
          </DialogTitle>
          {draft && (
            <form onSubmit={submit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {field("name", "Nombre *")}
                {field("phone", "Teléfono")}
                <label className="grid gap-1 text-sm">
                  Correo electrónico
                  <Input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  />
                  {draft.email.trim() ? (
                    <a className="text-xs underline" href={`mailto:${draft.email.trim()}`}>
                      Redactar correo
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">Correo pendiente</span>
                  )}
                </label>
                {field("sector", "Sector")}
                {field("vicariate", "Vicaría")}
                {field("address", "Dirección")}
                {field("maps_url", "Enlace Google Maps")}
                {(["latitude", "longitude"] as const).map((key, i) => (
                  <label className="grid gap-1 text-sm" key={key}>
                    {i ? "Longitud confirmada" : "Latitud confirmada"}
                    <Input
                      type="number"
                      step="any"
                      min={i ? -180 : -90}
                      max={i ? 180 : 90}
                      value={draft[key] ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          [key]: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Vendedor responsable
                  <select
                    className={selectClass}
                    value={draft.seller_id}
                    onChange={(e) => setDraft({ ...draft, seller_id: e.target.value })}
                  >
                    <option value="">Sin asignar</option>
                    {data.sellers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Cliente relacionado
                  <select
                    className={selectClass}
                    value={draft.client_id}
                    onChange={(e) => setDraft({ ...draft, client_id: e.target.value })}
                  >
                    <option value="">Prospecto / sin cliente</option>
                    {data.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Estado
                  <select
                    className={selectClass}
                    value={draft.status}
                    onChange={(e) =>
                      setDraft({ ...draft, status: e.target.value as PlaceDraft["status"] })
                    }
                  >
                    {STATUSES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Próxima visita
                  <Input
                    type="date"
                    value={draft.next_visit || ""}
                    onChange={(e) => setDraft({ ...draft, next_visit: e.target.value || null })}
                  />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                Copie las coordenadas del punto exacto en Google Maps. Un enlace sin coordenadas
                permite abrir Google Maps, pero no crea un marcador aquí.
              </p>
              <label className="grid gap-1">
                Observaciones
                <textarea
                  className="rounded border p-2"
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                />
              </label>
              <fieldset className="space-y-2 rounded border p-3">
                <legend>Registrar visita (opcional)</legend>
                <label>
                  Fecha de visita
                  <Input
                    type="date"
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                  />
                </label>
                <label className="grid gap-1">
                  Resultado
                  <textarea
                    className="rounded border p-2"
                    value={visitResult}
                    onChange={(e) => setVisitResult(e.target.value)}
                  />
                </label>
                <p className="text-xs">
                  Al guardar un resultado se registra la visita con el vendedor asignado y la
                  próxima fecha.
                </p>
              </fieldset>
              {draft.visits.length > 0 && (
                <div>
                  <h3>Historial de visitas</h3>
                  {draft.visits.map((v) => (
                    <div key={v.id} className="border-b py-2 text-sm">
                      <strong>{v.date}</strong> ·{" "}
                      {data.sellers.find((s) => s.id === v.seller_id)?.name || "Sin vendedor"}
                      <p>{v.result}</p>
                      {v.next_visit && <p>Seguimiento: {v.next_visit}</p>}
                    </div>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <Button type="submit" disabled={busy}>
                  {busy ? "Guardando…" : "Guardar ficha"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDraft(null)}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
