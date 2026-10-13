import { ZohoConnection } from "./ZohoConnection";
import { CampaignAgent } from "./CampaignAgent";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import type { Place } from "@/lib/commercial/model";
import {
  blankMailContact,
  contactForPlace,
  MAIL_STATES,
  prepareDraft,
  validateContact,
  type MailContact,
} from "@/lib/commercial/mail/model";
import { loadLocalMail, saveLocalMail } from "@/lib/commercial/mail/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
const selectClass = "h-10 w-full rounded border bg-background px-2 text-sm";
export function MailWorkspace({ places }: { places: Place[] }) {
  const { clients, userEmail } = useStore();
  const [contacts, setContacts] = useState<MailContact[]>([]);
  const [draft, setDraft] = useState<MailContact>(blankMailContact);
  const [services, setServices] = useState("");
  const [signature, setSignature] = useState("Valverde Sacrum\ninfo@valverdesacrum.online");
  const [error, setError] = useState("");
  const [purpose, setPurpose] = useState<MailContact["purpose"]>("individual");
  useEffect(() => {
    try {
      setContacts(loadLocalMail(userEmail));
    } catch {
      setError("No se pudieron leer los datos locales. No se sobrescribirán.");
    }
  }, [userEmail]);
  const institution =
    clients.find((c) => c.id === draft.clientId)?.organization ||
    clients.find((c) => c.id === draft.clientId)?.name ||
    places.find((p) => p.id === draft.placeId)?.name ||
    "";
  function save() {
    const invalid = validateContact(draft);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    if (
      contacts.some(
        (c) => c.id !== draft.id && c.email.toLowerCase() === draft.email.trim().toLowerCase(),
      )
    ) {
      toast.error("Este correo ya tiene una ficha. Edite la existente.");
      return;
    }
    const value = {
      ...draft,
      email: draft.email.trim().toLowerCase(),
      state: draft.consent === "Revocado" ? ("Baja" as const) : draft.state,
    };
    const next = [...contacts.filter((c) => c.id !== value.id), value];
    try {
      saveLocalMail(userEmail, next);
      setContacts(next);
      setDraft(value);
      toast.success("Guardado en este navegador");
    } catch {
      toast.error("No se pudo guardar en este navegador.");
    }
  }
  function generate(followUp: boolean) {
    try {
      if (!institution) throw new Error("Seleccione un cliente o una iglesia.");
      const message = prepareDraft(draft, institution, services, signature, followUp);
      setDraft({ ...draft, ...message, state: followUp ? "Seguimiento" : "Borrador" });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const text = (
    key: "diocese" | "email" | "consentNote" | "threadId" | "subject",
    label: string,
  ) => (
    <label className="grid gap-1 text-sm">
      {label}
      <Input value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
    </label>
  );
  return (
    <section className="space-y-4 rounded border p-4" aria-label="Correo comercial">
      <h2 className="font-display text-xl">Correo comercial</h2>
      <div className="space-y-2 rounded border p-3" aria-label="Acceso al correo institucional">
        <p className="text-sm">Correo institucional: info@valverdesacrum.online</p>
        <div className="flex flex-wrap gap-3">
          <a
            className="inline-flex min-h-10 items-center text-sm underline"
            href="https://campaigns.zoho.com/campaigns/newui/org942667780#/portal/ws/0/channels/email-campaigns"
            target="_blank"
            rel="noopener noreferrer"
          >
            Ver envíos en Zoho Campaigns
          </a>
          <a
            className="inline-flex min-h-10 items-center text-sm underline"
            href="https://mail.zoho.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Leer respuestas en Zoho Mail
          </a>
        </div>
        <p className="text-sm text-muted-foreground">
          Inicie sesión en Zoho con la cuenta institucional. Las respuestas se consultan en la
          bandeja de entrada; todavía no se importan al Manager.
        </p>
      </div>
      {import.meta.env.DEV && (
        <>
          <ZohoConnection />
          <CampaignAgent userEmail={userEmail} />
        </>
      )}
      <p className="text-sm text-muted-foreground">
        Fichas y borradores guardados únicamente en este navegador; no se sincronizan
        entre equipos. No registre correspondencia sensible en equipos compartidos.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={purpose === "individual" ? "default" : "outline"}
          onClick={() => setPurpose("individual")}
        >
          Correspondencia individual
        </Button>
        <Button
          variant={purpose === "campaign" ? "default" : "outline"}
          onClick={() => setPurpose("campaign")}
        >
          Campañas · Zoho Campaigns
        </Button>
        <Button variant="outline" onClick={() => setDraft({ ...blankMailContact(), purpose })}>
          Nueva ficha de correo
        </Button>
      </div>
      {purpose === "campaign" && (
        <p className="text-sm">
          Prepare el mensaje con los datos existentes y registre el consentimiento. La lista,
          las bajas, la revisión y el envío se gestionan en Zoho Campaigns.
          Guardar una ficha no envía correos.
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {contacts
          .filter((c) => c.purpose === purpose)
          .map((c) => (
            <Button key={c.id} variant="outline" onClick={() => setDraft(c)}>
              {c.email} · {c.state}
            </Button>
          ))}
      </div>
      <p className="text-sm">
        Ficha actual: {draft.purpose === "campaign" ? "Campaña" : "Correspondencia individual"}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          Cliente existente
          <select
            className={selectClass}
            value={draft.clientId}
            onChange={(e) => setDraft({ ...draft, clientId: e.target.value })}
          >
            <option value="">Seleccionar</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.organization || c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Iglesia o parroquia existente
          <select
            className={selectClass}
            value={draft.placeId}
            onChange={(e) => {
              const p = places.find((p) => p.id === e.target.value);
              try {
                const next = contactForPlace(draft, p, contacts);
                setDraft(next);
                setPurpose(next.purpose);
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            <option value="">Seleccionar</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {text("diocese", "Diócesis / arquidiócesis")}
        {text("email", "Correo institucional")}
        <label className="grid gap-1 text-sm">
          Consentimiento
          <select
            className={selectClass}
            value={draft.consent}
            onChange={(e) =>
              setDraft({
                ...draft,
                consent: e.target.value as MailContact["consent"],
                ...(e.target.value === "Revocado" ? { state: "Baja" as const } : {}),
              })
            }
          >
            {["Sin registrar", "Otorgado", "Revocado"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {text("consentNote", "Fuente y fecha del consentimiento o baja")}
        <label className="grid gap-1 text-sm">
          Estado del correo
          <select
            className={selectClass}
            value={draft.state}
            onChange={(e) => setDraft({ ...draft, state: e.target.value as MailContact["state"] })}
          >
            {MAIL_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Próximo seguimiento
          <Input
            type="date"
            value={draft.nextFollowUp}
            onChange={(e) => setDraft({ ...draft, nextFollowUp: e.target.value })}
          />
        </label>
        {text("threadId", "Identificador de conversación (opcional)")}
      </div>
      <label className="grid gap-1 text-sm">
        Respuesta recibida · Registro manual
        <Textarea
          value={draft.reply}
          onChange={(e) =>
            setDraft({
              ...draft,
              reply: e.target.value,
              state: draft.state === "Baja" ? "Baja" : "Respondió",
            })
          }
        />
      </label>
      <label className="grid gap-1 text-sm">
        Servicios aprobados para este borrador
        <Textarea
          placeholder="Escriba los servicios que desea presentar"
          value={services}
          onChange={(e) => setServices(e.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm">
        Firma
        <Textarea value={signature} onChange={(e) => setSignature(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => generate(false)}>
          Preparar presentación
        </Button>
        <Button variant="outline" onClick={() => generate(true)}>
          Preparar seguimiento
        </Button>
      </div>
      {text("subject", "Asunto · Borrador para revisar")}
      <label className="grid gap-1 text-sm">
        Mensaje · Revise y personalice antes de aprobar
        <Textarea
          rows={9}
          value={draft.body}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
        />
      </label>
      <Button disabled={!!error} onClick={save}>
        Guardar ficha y borrador local
      </Button>
    </section>
  );
}
