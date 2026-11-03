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
/** Textos de la propietaria. Tipo A → «Solo consultó»; tipo B → «Interesado». */
export const FOLLOW_UP_TEXT = {
  A: "Hola, ¿cómo estás? Te saludamos de Valverde Sacrum. Queríamos saber qué te pareció nuestro medallón de la Sagrada Familia y si tienes alguna pregunta adicional. También podemos ayudarte con las formas de pago.",
  B: "Hola, ¿cómo estás? Queríamos ayudarte a avanzar con tu medallón de la Sagrada Familia. ¿Lo prefieres en acabado blanco o beige? También podemos coordinar la forma de pago y el envío. ¿Te gustaría que preparemos los detalles de tu pedido?",
} as const;
export const SUGGESTED_TEMPLATES: SuggestedTemplate[] = [
  { name: "valverde_seguimiento_a", type: "A", audience: "Solo consultó", category: "MARKETING", language: "es", body: FOLLOW_UP_TEXT.A },
  { name: "valverde_seguimiento_b", type: "B", audience: "Interesado", category: "MARKETING", language: "es", body: FOLLOW_UP_TEXT.B },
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
