/**
 * Plantillas SUGERIDAS para seguimiento. No están creadas ni aprobadas en Meta:
 * la propietaria debe revisarlas, crearlas en WhatsApp Manager y esperar aprobación.
 * Sin urgencias inventadas ni promesas de disponibilidad. Precio solo si ya está configurado.
 */
export type SuggestedTemplate = {
  name: string;
  attempt: 1 | 2;
  category: "MARKETING";
  language: "es";
  body: string;
  example: string[];
};
export const SUGGESTED_TEMPLATES: SuggestedTemplate[] = [
  {
    name: "valverde_seguimiento_consulta_1",
    attempt: 1,
    category: "MARKETING",
    language: "es",
    body: "Hola {{1}}, te escribimos de Valverde Sacrum sobre tu consulta por {{2}}. Si te quedó alguna duda sobre la obra, sus medidas o el proceso de encargo, con gusto te ayudamos por este medio.",
    example: ["María", "el medallón de la Sagrada Familia"],
  },
  {
    name: "valverde_seguimiento_consulta_2",
    attempt: 2,
    category: "MARKETING",
    language: "es",
    body: "Hola {{1}}, seguimos a tu disposición en Valverde Sacrum para cualquier pregunta sobre {{2}}. Si prefieres no recibir más mensajes, respóndenos «no más mensajes» y lo respetaremos.",
    example: ["María", "el medallón de la Sagrada Familia"],
  },
];
/** Textos libres sugeridos, solo válidos dentro de las 24 h del último mensaje del cliente. */
export const SUGGESTED_FREE_MESSAGES = {
  1: "Hola, ¿pudiste revisar la información del medallón? Si tienes alguna pregunta, aquí estamos.",
  2: "Seguimos atentos por si deseas continuar con tu consulta. Si prefieres no recibir más mensajes, solo dínoslo.",
} as const;

const FORBIDDEN = [
  /\bultim[oa]s?\b/i,
  /\bquedan? pocos?\b/i,
  /\bsolo hoy\b/i,
  /\burgente\b/i,
  /\bdisponible(s)? (ya|hoy|inmediat)/i,
  /\bentrega inmediata\b/i,
  /\bgarantizad[oa]\b/i,
  /\boferta\b/i,
];
/** Rechaza textos que inventen urgencia o prometan disponibilidad. */
export function followUpTextProblems(text: string): string[] {
  const out: string[] = [];
  if (!text.trim()) out.push("El texto está vacío.");
  if (text.length > 1000) out.push("El texto supera 1000 caracteres.");
  if (FORBIDDEN.some((re) => re.test(text)))
    out.push("Evita urgencias o promesas de disponibilidad que el taller no ha confirmado.");
  return out;
}
