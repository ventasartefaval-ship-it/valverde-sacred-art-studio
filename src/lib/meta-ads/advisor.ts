export type CampaignBrief = {
  name: string;
  objective: string;
  audience: string;
  period: string;
  currency: string;
  spend: string;
  results: string;
  resultType: string;
  quality: string;
};

export type BudgetProposalInput = {
  campaign: string;
  level: "campaign" | "adset";
  currency: string;
  currentDaily: string;
  proposedDaily: string;
  days: string;
  reason: string;
  evaluation: string;
};

export type BudgetProposal = {
  campaign: string;
  level: BudgetProposalInput["level"];
  currency: string;
  currentDaily: number;
  proposedDaily: number;
  dailyDifference: number;
  currentTotal: number;
  proposedTotal: number;
  totalDifference: number;
  days: number;
  reason: string;
  evaluation: string;
  status: "pending_approval";
};

// Accept a decimal point or comma, never guess thousands separators or currencies.
export function parseManualAmount(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000 ? amount : null;
}

export function formatAmount(value: number, currency: string): string {
  return `${value.toLocaleString("es-EC", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency.toUpperCase()}`;
}

function validCurrency(value: string): boolean {
  return /^[A-Z]{3}$/.test(value.trim().toUpperCase());
}

export function calculateBudgetProposal(
  input: BudgetProposalInput,
): { ok: true; proposal: BudgetProposal } | { ok: false; error: string } {
  const current = parseManualAmount(input.currentDaily);
  const proposed = parseManualAmount(input.proposedDaily);
  const daysText = input.days.trim();
  const days = Number(daysText);
  if (!input.campaign.trim())
    return { ok: false, error: "Indica la campaña o conjunto de anuncios." };
  if (!validCurrency(input.currency))
    return {
      ok: false,
      error: "Usa una moneda de tres letras, por ejemplo USD.",
    };
  if (current === null || proposed === null || current <= 0 || proposed <= 0)
    return {
      ok: false,
      error:
        "Escribe presupuestos diarios mayores que cero, con hasta dos decimales y sin separadores de miles.",
    };
  if (!/^\d+$/.test(daysText) || !Number.isInteger(days) || days < 1 || days > 365)
    return {
      ok: false,
      error: "Indica un período de entre 1 y 365 días completos.",
    };
  if (!input.reason.trim() || !input.evaluation.trim())
    return {
      ok: false,
      error: "Añade el motivo del cambio y cómo decidirás mantenerlo o revertirlo.",
    };
  const currentCents = Math.round(current * 100);
  const proposedCents = Math.round(proposed * 100);
  return {
    ok: true,
    proposal: {
      campaign: input.campaign.trim(),
      level: input.level,
      currency: input.currency.trim().toUpperCase(),
      currentDaily: currentCents / 100,
      proposedDaily: proposedCents / 100,
      dailyDifference: (proposedCents - currentCents) / 100,
      currentTotal: (currentCents * days) / 100,
      proposedTotal: (proposedCents * days) / 100,
      totalDifference: ((proposedCents - currentCents) * days) / 100,
      days,
      reason: input.reason.trim(),
      evaluation: input.evaluation.trim(),
      status: "pending_approval",
    },
  };
}

export function summarizeCampaignBrief(
  brief: CampaignBrief,
): { ok: true; text: string } | { ok: false; error: string } {
  if (!brief.name.trim() || !brief.objective.trim() || !brief.period.trim())
    return {
      ok: false,
      error: "Completa nombre, objetivo y período para contextualizar la revisión.",
    };
  if (!validCurrency(brief.currency))
    return {
      ok: false,
      error: "Indica la moneda con tres letras, por ejemplo USD.",
    };
  const spend = brief.spend.trim() ? parseManualAmount(brief.spend) : null;
  if (brief.spend.trim() && spend === null)
    return {
      ok: false,
      error: "Escribe el gasto con hasta dos decimales y sin separadores de miles.",
    };
  const resultsText = brief.results.trim();
  if (resultsText && !/^\d+$/.test(resultsText))
    return {
      ok: false,
      error: "Los resultados deben ser un número entero mayor o igual a cero.",
    };
  const results = resultsText ? Number(resultsText) : null;
  if (results !== null && (!Number.isSafeInteger(results) || results > 1_000_000_000))
    return { ok: false, error: "Revisa la cantidad de resultados indicada." };
  if (results !== null && !brief.resultType.trim())
    return {
      ok: false,
      error: "Indica qué resultado estás contando: conversaciones, contactos, compras u otro.",
    };
  const facts = [
    `Datos aportados por ti · ${brief.name.trim()}`,
    `Objetivo: ${brief.objective.trim()}. Período: ${brief.period.trim()}.`,
    brief.audience.trim()
      ? `Público y zona: ${brief.audience.trim()}.`
      : "Público y zona: pendientes de indicar.",
    spend !== null
      ? `Gasto informado: ${formatAmount(spend, brief.currency.trim())}.`
      : "Gasto: no informado; no se interpreta como cero.",
    results !== null
      ? `Resultados informados: ${results} ${brief.resultType.trim()}.`
      : "Resultados: no informados; no se interpretan como cero.",
  ];
  if (spend !== null && results !== null && results > 0)
    facts.push(
      `Costo aritmético por resultado: ${formatAmount(spend / results, brief.currency.trim())}.`,
    );
  else if (results === 0)
    facts.push("Con cero resultados no se puede calcular un costo por resultado.");
  facts.push(
    "",
    "Prioridades para revisar:",
    "1. Comprobar que los resultados correspondan al objetivo comercial. Un clic o una conversación no equivale a una venta.",
    brief.quality.trim()
      ? `2. Evaluar la calidad antes de cambiar presupuesto. Tu observación: ${brief.quality.trim()}.`
      : "2. Completar la calidad de los contactos y las ventas atribuibles antes de decidir un aumento.",
    "3. Comparar el mismo período, moneda y tipo de resultado; acordar una métrica y un límite antes de probar un cambio.",
    "",
    "Esto organiza tus datos y calcula su relación aritmética. No los he verificado en Meta y no hay evidencia suficiente para recomendar un aumento automático.",
  );
  return { ok: true, text: facts.join("\n") };
}

export function getLocalAdvisorReply(message: string): string {
  const text = message
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/lead|verific|valid.*contact|captacion/.test(text))
    return "Distinguiremos contacto recibido, contacto validado e interés confirmado. Un formulario por sí solo no verifica identidad ni intención de compra. Podemos preparar preguntas de calificación, comprobar si el contacto responde y registrar el criterio comercial que tú apruebes. No se comprarán seguidores ni se marcarán leads automáticamente como verificados. Esta guía local no consulta datos privados ni ejecuta campañas.";
  if (/saldo|recarga|tarjeta|forma de pago/.test(text))
    return "¿Te refieres al presupuesto diario de una campaña, al límite de gasto de la cuenta o al saldo disponible? Son distintos. Esta guía no consulta tu facturación ni realiza recargas. Para simular un presupuesto, abre «Proponer presupuesto».";
  if (/conect|windsor|permiso|vincul/.test(text))
    return "Meta todavía no está conectado. En «Conexión» puedes ver qué falta: una integración verificada, autorización de tu cuenta y lectura de sus campañas. La aplicación no tiene aún una conexión ni un modelo de IA configurados. No introduzcas contraseñas ni tokens en esta conversación.";
  if (
    /fuentes? oficiales?|normativa|politicas?|ultimas? (?:normas|novedades|reglas|funciones)|recomendaciones? actualizad|informacion actualizad|lo ultimo/.test(
      text,
    )
  )
    return "La verificación de fuentes oficiales en vivo todavía no está disponible en este espacio. No puedo confirmar aquí la última versión de una función, norma o recomendación de Meta o Instagram. Indica qué decisión necesitas tomar y qué documento oficial estás revisando; su vigencia deberá comprobarse antes de usarlo. Falta integrar y verificar la consulta de fuentes actuales y un modelo de IA.";
  if (
    /seguidores|organico|perfil|reels|publicaciones|crecimiento.*instagram|instagram.*crecimiento/.test(
      text,
    )
  )
    return "Podemos preparar una revisión de Instagram enfocada en seguidores relevantes para tu negocio, sin prometer cifras de crecimiento. Comparte el usuario o enlace público, tu objetivo comercial y el público o zona que buscas. Del mismo período, aporta los datos que tengas: alcance, visitas al perfil, seguidores ganados y perdidos, e interacciones o consultas útiles. Para revisar contenido, describe tres publicaciones o reels recientes y sus resultados. Separaremos crecimiento orgánico de resultados pagados. No he abierto tu perfil ni consultado fuentes oficiales actuales: por ahora esta es una guía local, sin conexión a Instagram ni modelo de IA.";
  if (/presupuesto|aument|reduc|redistrib|invert|cuanto.*gastar/.test(text))
    return "Antes de recomendar un cambio necesito el objetivo, el gasto y los resultados del mismo período, la calidad de esos resultados y tu límite de inversión. Añádelos en «Datos de campaña». En «Proponer presupuesto» puedes calcular una propuesta con valores elegidos por ti: diferencia diaria y total del período. La propuesta queda pendiente; no modifica Meta.";
  if (/crear|activa|paus|ejecut|publica|cambia|modifica/.test(text))
    return "Podemos preparar la decisión, pero no ejecutar cambios: Meta no está conectado. Indica la campaña, el objetivo y el cambio que quieres valorar. Antes de aplicarlo necesitarás revisar los valores exactos, el impacto en el gasto y aprobarlo en una integración que permita esa operación.";
  if (/analiz|mejor|revis|result|campana|anuncio|venta|cliente|rendimiento/.test(text))
    return "Para una revisión útil, abre «Datos de campaña» e indica el objetivo comercial, el período y los datos que ves en Meta. Con gasto, cantidad y tipo de resultados calcularé el costo por resultado sin inventar cifras. También necesitamos saber cuántos contactos son útiles o terminan en ventas antes de valorar más presupuesto. Esta orientación local todavía no lee tus campañas ni usa un modelo de IA.";
  return "Empecemos por tu objetivo: ¿quieres conversaciones, solicitudes de cotización o ventas, y en qué zona? Puedes escribir el contexto o usar «Datos de campaña» para organizar cifras reales. Por ahora soy una guía local con pautas preparadas; no consulto Meta ni ejecuto cambios. Para presupuestos, prepara una propuesta con valores explícitos y revisa su impacto antes de decidir.";
}
