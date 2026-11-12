/** Draft conversation rules. This module never sends messages or writes payments. */
export type AttentionState = {
  mode: "automatic" | "human" | "stopped";
  awaitingPiece: boolean;
  medallionExplained: boolean;
  /** Se ofreció «más información sobre cómo adquirirlo» y se espera la respuesta. */
  infoOffered?: boolean;
  /** Se ofreció enviar los datos de transferencia y se espera la respuesta. */
  paymentOffered?: boolean;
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
/** Primer mensaje aprobado por la dueña (11 nov 2026): agradece, medida, fibra y $245. */
export const INTRO =
  "Hola, gracias por tu interés en nuestro relieve de la Sagrada Familia. Mide 60 cm de diámetro y está elaborado en fibra de vidrio. Tiene un valor de $245.";
export const INTRO_QUESTION = "¿Te gustaría saber más sobre el proceso de compra?";
/** Preguntas enviadas antes; un «sí» a ellas sigue llevando a la información de compra. */
export const PREVIOUS_INTRO_QUESTIONS = ["¿Te gustaría que te dé más información sobre cómo adquirirlo?"];
/** Plazo aprobado por la dueña (7 nov 2026): 10 días desde que se confirma el pedido, sin fecha fija. */
export const DELIVERY = "El relieve está listo en 10 días a partir de la confirmación de tu pedido.";
/** Anticipo aprobado por la dueña (10 nov 2026): 40 % de $245. */
export const DEPOSIT = "Para separarlo solicitamos un anticipo del 40 %: $98.";
/** Medida y peso aprobados por la dueña (10 nov 2026): al preguntar el peso se da también la medida. */
export const SIZE_ANSWER = "Mide 60 cm de diámetro.";
export const WEIGHT_ANSWER = "Pesa 6 libras y mide 60 cm de diámetro.";
/** Evita repetir la medida cuando la respuesta del peso ya la trae incluida. */
const uniqueAnswers = (texts: string[]) =>
  texts.filter((text) => !(text === SIZE_ANSWER && texts.includes(WEIGHT_ANSWER)));
/** La medida y el material ya van en el primer mensaje (11 nov 2026); aquí no se repiten. */
export const DETAILS = `Es apto para interior y exterior, es para colgar y pesa 6 libras. ${DELIVERY} ${DEPOSIT}`;
/** Cierre de venta aprobado por la dueña (10 nov 2026): ofrece sus datos de transferencia. */
export const PAYMENT_QUESTION =
  "¿Deseas que te envíe mis datos para la transferencia y me pasas tus datos para la factura?";
/** La información del relieve va siempre acompañada de la oferta de cierre. */
export const INFO_AND_PAYMENT = `${DETAILS} ${PAYMENT_QUESTION}`;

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
  const anotherPiece = /\b(crucifijo|cruz|retrato|paisaje|virgen|escultura|mural|retablo|busto|cuadro)\b/.exec(
    t,
  );
  if (
    anotherPiece &&
    /\b(no|sin)\b.{0,25}\b(crucifijo|cruz|retrato|paisaje|virgen|escultura|mural|retablo|busto|cuadro)\b/.test(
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
  // Respuesta a «¿Te gustaría saber más sobre el proceso de compra?».
  if (state.infoOffered) {
    state.infoOffered = false;
    if (/^(no|no gracias|no por ahora|por ahora no|todavia no|aun no)[!.,\s]*(gracias)?[!.\s]*$/.test(t)) return stay(null);
    if (
      /^(si|sii+|claro|dale|ok|okay|bueno|por favor|me interesa|me gustaria|de una|porfa|porfavor)\b/.test(t) ||
      /\b(si por favor|mas info(?:rmacion)?|proceso( de compra)?|como (lo )?(adquiero|adquirirlo|compro|comprarlo))\b/.test(t)
    ) {
      state.paymentOffered = true;
      return stay(INFO_AND_PAYMENT);
    }
  }
  // Respuesta a «¿Deseas que te envíe mis datos para la transferencia...?».
  if (state.paymentOffered) {
    state.paymentOffered = false;
    if (/^(no|no gracias|no por ahora|por ahora no|todavia no|aun no)[!.,\s]*(gracias)?[!.\s]*$/.test(t)) return stay(null);
    if (
      /^(si|sii+|claro|dale|ok|okay|bueno|por favor|me interesa|me gustaria|de una|porfa|porfavor)\b/.test(t) ||
      /\b(datos|transferencia|cuenta|factura)\b/.test(t)
    ) {
      // Sin datos de transferencia guardados, una persona del taller los envía; nunca se inventan.
      return {
        state: { ...state, mode: "human", awaitingPiece: false },
        replyDraft:
          "Perfecto. Te paso con la persona del taller para coordinar la transferencia y la factura.",
        handoff: {
          reason: "Datos de transferencia y factura solicitados",
          requestedPiece: null,
          message: original,
        },
      };
    }
  }
  if (state.medallionExplained && /\b(mas info(?:rmacion)?|detalles|como (lo )?(adquiero|adquirirlo|compro|comprarlo))\b/.test(t)) {
    state.paymentOffered = true;
    return stay(INFO_AND_PAYMENT);
  }
  // Preguntas frecuentes aprobadas por la dueña (6 nov 2026): uso, peso y montaje.
  const faq = (
    [
      [/\b(exterior|interior|afuera|intemperie|sol|lluvia)\b/, "Es apto tanto para exterior como para interior."],
      [/\b(pesa|peso|pesado|libras|kilos?)\b/, WEIGHT_ANSWER],
      [/\b(colgar|cuelga|colgarlo|pared|instala(?:r|cion)?)\b/, "Es para colgar."],
    ] as const
  )
    .filter(([re]) => re.test(t))
    .map(([, text]) => text);
  if (faq.length && !/\b(precio|cuesta|cuanto vale|valor|medid[ae]s?|tamano|diametro|entrega|plazo|anticipo|abono)\b/.test(t))
    return stay(uniqueAnswers(faq).join(" "));
  if (
    /\b(medallon|relieve|sagrada familia|precio|cuesta|cuanto|valor|info|informacion|medid[ae]s?|tamano|diametro|material|resina|fibra|rompe|entrega(?:n|s|mos|r)?|plazo|dias|anticipo|abono)\b/.test(
      t,
    )
  ) {
    const asksDelivery = /\b(entrega(?:n|s|mos|r)?|plazo|dias|demora)\b/.test(t);
    // Ya explicado: responde solo lo que se pregunta, sin repetir el párrafo completo.
    if (state.medallionExplained) {
      const parts = [
        [/\b(precio|cuesta|cuanto vale|valor)\b/, "El relieve tiene un valor de $245."],
        [/\b(medid[ae]s?|tamano|diametro)\b/, SIZE_ANSWER],
        [/\b(material|resina|fibra|rompe)\b/, "Está elaborado en fibra de vidrio, un material resistente."],
        [/\b(entrega(?:n|s|mos|r)?|plazo|dias|demora)\b/, DELIVERY],
        [/\b(anticipo|abono)\b/, DEPOSIT],
        [/\b(exterior|interior|afuera|intemperie|sol|lluvia)\b/, "Es apto tanto para exterior como para interior."],
        [/\b(pesa|peso|pesado|libras|kilos?)\b/, WEIGHT_ANSWER],
        [/\b(colgar|cuelga|colgarlo|pared|instala(?:r|cion)?)\b/, "Es para colgar."],
      ] as const;
      const answer = uniqueAnswers(parts.filter(([re]) => re.test(t)).map(([, text]) => text));
      if (answer.length) return stay(answer.join(" "));
      // Ya se explicó y no preguntó nada nuevo: nunca repetir el párrafo completo.
      return stay("¿Qué más te gustaría saber del relieve? Con gusto te ayudo.");
    }
    state.medallionExplained = true;
    state.infoOffered = true;
    return stay(`${INTRO}${asksDelivery ? ` ${DELIVERY}` : ""} ${INTRO_QUESTION}`);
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
      return stay("Gracias. ¿Qué más te gustaría saber del relieve?");
    }
  }
  if (/^(hola|buen(?:os dias|as tardes|as noches)|saludos|buen dia)[!.\s]*$/.test(t)) {
    if (state.medallionExplained) return stay("Hola, ¿qué más te gustaría saber del relieve?");
    state.medallionExplained = true;
    state.infoOffered = true;
    return stay(`${INTRO} ${INTRO_QUESTION}`);
  }
  if (/^(gracias|muchas gracias|ok|okay|listo|de acuerdo)[!.\s]*$/.test(t)) return stay(null);
  return pass("Consulta fuera de las respuestas aprobadas");
}
