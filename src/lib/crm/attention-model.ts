/** Draft conversation rules. This module never sends messages or writes payments. */
export type AttentionState = {
  mode: "automatic" | "human" | "stopped";
  awaitingPiece: boolean;
  medallionExplained: boolean;
  city?: string;
};
export type AttentionPlan = {
  state: AttentionState;
  replyDraft: string | null;
  handoff: null | { reason: string; requestedPiece: string | null; message: string };
};
export const initialAttentionState = (): AttentionState => ({
  mode: "automatic",
  awaitingPiece: false,
  medallionExplained: false,
});
const folded = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const ATTENTION_POLICY_VERSION = "medallion-2026-11-01-15nov";
const facts =
  "El medallón de la Sagrada Familia en tono beige tiene un valor de $285 y mide 60 cm de diámetro. Está elaborado en resina y fibra de vidrio, materiales que lo hacen resistente y duradero.";
/** Plazo aprobado por la dueña (7 nov 2026): 10 días desde que se confirma el pedido, sin fecha fija. */
export const DELIVERY = "El medallón está listo en 10 días a partir de la confirmación de tu pedido.";

/** The caller must first verify the official number, approved ad and stored session.
 * A handoff acknowledgement can only be sent after durable CRM storage succeeds.
 * `enabled` must remain false in production until setup and owner approval finish.
 */
export function planAttention(input: {
  state: AttentionState;
  text: string;
  enabled: boolean;
  eligibleConversation: boolean;
  /** Trusted server date; never take this value from a customer's message. */
  today?: string;
}): AttentionPlan {
  const state = { ...input.state };
  const stay = (replyDraft: string | null): AttentionPlan => ({ state, replyDraft, handoff: null });
  if (!input.enabled || !input.eligibleConversation || state.mode !== "automatic") return stay(null);
  const original = input.text.trim();
  if (!original || original.length > 4000) return stay(null);
  const t = folded(original);
  const pass = (reason: string, requestedPiece: string | null = null): AttentionPlan => ({
    state: { ...state, mode: "human", awaitingPiece: false },
    replyDraft: requestedPiece
      ? "Claro, con gusto realizamos obras sobre pedido. Te paso con la persona del taller para que revise contigo los detalles."
      : "Te paso con la persona del taller para que continúe atendiéndote.",
    handoff: { reason, requestedPiece, message: original },
  });
  if (
    /\b(no (me )?(escribas|contactes|envies)|deja de (escribir|enviar)|darme de baja|cancelar mensajes|no quiero (mas )?mensajes)\b/.test(
      t,
    )
  )
    return {
      state: { ...state, mode: "stopped", awaitingPiece: false },
      replyDraft: "De acuerdo, detendremos las respuestas automáticas de esta conversación.",
      handoff: null,
    };
  if (/\b(persona|humano|duen[oa]|propietari[oa]|fabricio|asesor|reclamo|reembolso|devolucion|defecto|queja)\b/.test(t))
    return pass("Atención personal solicitada");

  // Negated product requests remain ambiguous: a person resolves them without a false sale.
  const anotherPiece = /\b(crucifijo|cruz|retrato|paisaje|virgen|escultura|mural|retablo|busto|cuadro|relieve)\b/.exec(
    t,
  );
  if (
    anotherPiece &&
    /\b(no|sin)\b.{0,25}\b(crucifijo|cruz|retrato|paisaje|virgen|escultura|mural|retablo|busto|cuadro|relieve)\b/.test(
      t,
    )
  )
    return pass("Consulta que necesita aclaración");
  if (anotherPiece) return pass("Otra pieza solicitada", anotherPiece[1]);
  if (state.awaitingPiece) return pass("Tipo de pieza indicado", original);
  if (
    /\b(otra[s]? (cosa[s]?|pieza[s]?|obra[s]?|opcion(?:es)?)|hacen (mas|algo)|que (mas|otras) (hacen|tienen))\b/.test(t)
  ) {
    state.awaitingPiece = true;
    return stay("¿Qué tipo de pieza buscas?");
  }
  if (/\b(fotos?|fotografias?|imagenes?|videos?|catalogo)\b/.test(t))
    return pass("Foto o referencia solicitada; requiere atención personal");
  if (
    /\b(pintad[oa]|pintura|colores?|personalizad[oa]|a medida|descuento|rebaja|tarjeta|cuotas|envio|envios|flete)\b/.test(
      t,
    )
  )
    return pass("Condiciones o encargo por confirmar");
  if (/\bno (quiero|deseo|voy a) (comprar|reservar|separar|encargar)\b/.test(t)) return stay(null);
  if (
    /\b(quiero (comprar|reservar|separar|encargar)|como (pago|abono|reservo)|datos (para|del)|cuenta (para|bancaria)|ya (pague|transferi|deposite)|comprobante|hagamos el pedido)\b/.test(
      t,
    )
  )
    return pass("Intención de compra o abono; requiere confirmación humana");
  // Preguntas frecuentes aprobadas por la dueña (6 nov 2026): uso, peso y montaje.
  const faq = (
    [
      [/\b(exterior|interior|afuera|intemperie|sol|lluvia)\b/, "Es apto tanto para exterior como para interior."],
      [/\b(pesa|peso|pesado|libras|kilos?)\b/, "Pesa 6 libras."],
      [/\b(colgar|cuelga|colgarlo|pared|instala(?:r|cion)?)\b/, "Es para colgar."],
    ] as const
  )
    .filter(([re]) => re.test(t))
    .map(([, text]) => text);
  if (faq.length && !/\b(precio|cuesta|cuanto vale|valor|medid[ae]s?|tamano|diametro|entrega|plazo|anticipo|abono)\b/.test(t))
    return stay(faq.join(" "));
  if (
    /\b(medallon|sagrada familia|precio|cuesta|cuanto|valor|medid[ae]s?|tamano|diametro|material|resina|fibra|rompe|entrega(?:n|s|mos|r)?|plazo|dias|anticipo|abono)\b/.test(
      t,
    )
  ) {
    const asksDelivery = /\b(entrega(?:n|s|mos|r)?|plazo|dias|demora|listo|lista)\b/.test(t);
    // Ya explicado: responde solo lo que se pregunta, sin repetir el párrafo completo.
    if (state.medallionExplained) {
      const parts = [
        [/\b(precio|cuesta|cuanto|valor)\b/, "El medallón tiene un valor de $285."],
        [/\b(medid[ae]s?|tamano|diametro)\b/, "Mide 60 cm de diámetro."],
        [/\b(material|resina|fibra|rompe)\b/, "Está elaborado en resina y fibra de vidrio, materiales resistentes."],
        [/\b(entrega(?:n|s|mos|r)?|plazo|dias|demora|listo|lista)\b/, DELIVERY],
        [/\b(anticipo|abono)\b/, "Para ordenar la obra solicitamos un anticipo del 50 %: $142,50."],
        [/\b(exterior|interior|afuera|intemperie|sol|lluvia)\b/, "Es apto tanto para exterior como para interior."],
        [/\b(pesa|peso|pesado|libras|kilos?)\b/, "Pesa 6 libras."],
        [/\b(colgar|cuelga|colgarlo|pared|instala(?:r|cion)?)\b/, "Es para colgar."],
      ] as const;
      const answer = parts.filter(([re]) => re.test(t)).map(([, text]) => text);
      if (answer.length) return stay(answer.join(" "));
      // Ya se explicó y no preguntó nada nuevo: nunca repetir el párrafo completo.
      return stay("¿Qué más te gustaría saber del medallón? Con gusto te ayudo.");
    }
    state.medallionExplained = true;
    return stay(facts + (asksDelivery ? ` ${DELIVERY}` : "") + (state.city ? "" : " ¿De qué ciudad nos escribes?"));
  }
  if (state.medallionExplained && !state.city) {
    const declared =
      /^(?:soy de|te escribo (?:de|desde)|escribo desde|estoy en|desde|de)\s+([\p{L}][\p{L} .'-]{1,159})[.!]?$/iu.exec(
        original,
      );
    const commonCities =
      /^(quito|guayaquil|cuenca|ambato|manta|portoviejo|machala|loja|ibarra|riobamba|latacunga|tulcan|esmeraldas|santo domingo|babahoyo|quevedo|salinas|santa elena|daule|samborondon|milagro|yaguachi|durán|duran|otavalo|puyo|tena|macas|zamora|guaranda|azogues|nueva loja|puerto francisco de orellana|galapagos)[.!\s]*$/;
    const city =
      declared?.[1]?.trim().replace(/[.!]+$/, "") ??
      (commonCities.test(t) ? original.replace(/[.!]+$/, "").trim() : "");
    if (city) {
      state.city = city;
      return stay("Gracias. ¿Qué más te gustaría saber del medallón?");
    }
  }
  if (/^(hola|buen(?:os dias|as tardes|as noches)|saludos|buen dia)[!.\s]*$/.test(t))
    return stay(
      "Hola, soy el asistente virtual de Valverde Sacrum. ¿Qué te gustaría saber del medallón de la Sagrada Familia?",
    );
  if (/^(gracias|muchas gracias|ok|okay|listo|de acuerdo)[!.\s]*$/.test(t)) return stay(null);
  return pass("Consulta fuera de las respuestas aprobadas");
}
