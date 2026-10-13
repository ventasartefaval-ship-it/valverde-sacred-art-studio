export const MAIL_STATES = ["Pendiente", "Borrador", "Respondió", "Seguimiento", "Baja"] as const;
export interface MailContact {
  id: string;
  clientId: string;
  placeId: string;
  diocese: string;
  email: string;
  consent: "Sin registrar" | "Otorgado" | "Revocado";
  consentNote: string;
  state: (typeof MAIL_STATES)[number];
  nextFollowUp: string;
  threadId: string;
  reply: string;
  subject: string;
  body: string;
  purpose: "individual" | "campaign";
}
export const blankMailContact = (): MailContact => ({
  id: crypto.randomUUID(),
  clientId: "",
  placeId: "",
  diocese: "",
  email: "",
  consent: "Sin registrar",
  consentNote: "",
  state: "Pendiente",
  nextFollowUp: "",
  threadId: "",
  reply: "",
  subject: "",
  body: "",
  purpose: "individual",
});
export function contactForPlace(
  current: MailContact,
  place: { id: string; client_id: string; email: string } | undefined,
  contacts: MailContact[],
): MailContact {
  if (place && current.placeId === place.id) return current;
  if (!place) return { ...blankMailContact(), purpose: current.purpose };
  const existing = contacts.find((c) => c.placeId === place.id);
  if (existing) return existing; // Conserva borrador, historial, consentimiento y bajas.
  const email = place.email.trim();
  if (email && contacts.some((c) => c.email.toLowerCase() === email.toLowerCase()))
    throw new Error("Este correo ya tiene una ficha. Abra la ficha existente para conservar su historial y sus bajas.");
  return {
    ...blankMailContact(),
    purpose: current.purpose,
    placeId: place.id,
    clientId: place.client_id,
    email,
  };
}
export function validateContact(c: MailContact): string | null {
  if (!c.clientId && !c.placeId) return "Vincule un cliente o una iglesia existente.";
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(c.email))
    return "Ingrese un correo institucional válido.";
  if (c.consent === "Otorgado" && !c.consentNote.trim())
    return "Registre la fuente y fecha del consentimiento.";
  if (c.nextFollowUp && !/^\d{4}-\d{2}-\d{2}$/.test(c.nextFollowUp)) return "Fecha no válida.";
  return null;
}
export function prepareDraft(
  c: MailContact,
  institution: string,
  services: string,
  signature: string,
  followUp = false,
) {
  if (c.state === "Baja" || c.consent === "Revocado")
    throw new Error("Contacto dado de baja: no se preparan mensajes.");
  if (!services.trim() || !signature.trim())
    throw new Error("Complete los servicios aprobados y la firma.");
  if (followUp && !c.reply.trim())
    throw new Error("Registre la respuesta antes de preparar el seguimiento.");
  return {
    subject: followUp
      ? `Seguimiento · ${institution}`
      : `Presentación de Valverde Sacrum · ${institution}`,
    body: followUp
      ? `Estimados representantes de ${institution}:\n\nGracias por su respuesta. En relación con su consulta:\n«${c.reply.trim()}»\n\nPodemos conversar sobre ${services.trim()}. Agradeceremos que nos indiquen sus necesidades para preparar una propuesta adecuada.\n\n${signature.trim()}`
      : `Estimados representantes de ${institution}:\n\nNos presentamos como Valverde Sacrum. Ofrecemos ${services.trim()}. Nos gustaría conocer las necesidades de su comunidad y, si lo consideran oportuno, presentarles nuestro trabajo.\n\nQuedamos atentos a su interés. Si prefieren no recibir futuras comunicaciones, pueden indicárnoslo respondiendo a este mensaje.\n\n${signature.trim()}`,
  };
}
export interface IncomingMail {
  messageId: string;
  threadId: string;
  from: string;
  summary: string;
}
export function matchReply(message: IncomingMail, contacts: MailContact[]): MailContact | null {
  // Solo una conversación y remitente exactos permiten vincular automáticamente.
  const matches = contacts.filter(
    (c) =>
      c.threadId &&
      c.threadId === message.threadId &&
      c.email.toLowerCase() === message.from.trim().toLowerCase(),
  );
  return matches.length === 1 ? matches[0]! : null;
}
export function sendMail(): never {
  throw new Error("Envíos reales bloqueados durante las pruebas.");
}
