/**
 * Plantillas SUGERIDAS para seguimiento. No están creadas ni aprobadas en Meta:
 * la propietaria debe revisarlas, crearlas en WhatsApp Manager y esperar aprobación.
 * Sin urgencias inventadas ni promesas de disponibilidad. Precio solo si ya está configurado.
 */
export const LEAD_LABELS = ["Solo consultó", "Interesado", "Listo para comprar", "Cliente"] as const;
export type LeadLabel = (typeof LEAD_LABELS)[number];
export type SuggestedTemplate = {
  name: string;
  type: "A" | "B";
  audience: LeadLabel;
  category: "MARKETING";
  language: "es";
  body: string;
};
/** Textos de la propietaria (editables en Seguimientos). A = no respondió; B = interesado. */
export const FOLLOW_UP_TEXT = {
  A: "Hola, ¿cómo estás? Te saludamos de Valverde Sacrum. Queríamos saber si tuviste oportunidad de revisar nuestro medallón de la Sagrada Familia. ¿Tienes alguna pregunta o te gustaría conocer las formas de pago?",
  A2: "Hola, te saludamos nuevamente de Valverde Sacrum. Queríamos saber si todavía estás interesado en el medallón de la Sagrada Familia. Con gusto podemos ayudarte a reservar el tuyo.",
  B: "Hola, ¿cómo estás? Queríamos saber si ya decidiste qué acabado prefieres para tu medallón, blanco o beige. También podemos ayudarte a coordinar el pago y el envío.",
  // Propuesta para revisar: la propietaria no dio un texto para el día 7 de interesados.
  B2: "Hola, te saludamos nuevamente de Valverde Sacrum. Seguimos atentos para ayudarte con tu medallón de la Sagrada Familia. Si quieres, coordinamos contigo el acabado, el pago y el envío.",
} as const;
export const SUGGESTED_TEMPLATES: SuggestedTemplate[] = [
  { name: "valverde_seguimiento_a1", type: "A", audience: "Solo consultó", category: "MARKETING", language: "es", body: FOLLOW_UP_TEXT.A },
  { name: "valverde_seguimiento_a2", type: "A", audience: "Solo consultó", category: "MARKETING", language: "es", body: FOLLOW_UP_TEXT.A2 },
  { name: "valverde_seguimiento_b1", type: "B", audience: "Interesado", category: "MARKETING", language: "es", body: FOLLOW_UP_TEXT.B },
  { name: "valverde_seguimiento_b2", type: "B", audience: "Interesado", category: "MARKETING", language: "es", body: FOLLOW_UP_TEXT.B2 },
];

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
