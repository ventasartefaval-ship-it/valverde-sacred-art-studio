/** Attribution never infers platform, audience or campaign from a phone or city. */
export type AdMapping = { ad_id: string; label: string; ad_name: string; campaign_name: string };
export type AdOrigin = { adId: string | null; status: string; label?: string; adName?: string; campaignName?: string };
export function describeAdOrigin(origin?: AdOrigin): string {
  if (!origin) return "Origen del anuncio no verificado";
  if (!origin.adId) return origin.status === "missing" ? "Sin referencia de anuncio recibida" : "Sin ID de anuncio verificable";
  const name = origin.label || origin.adName;
  return `${name || "Anuncio de Meta · ID desconocido"} · ID ${origin.adId}${origin.campaignName ? " · Campaña: " + origin.campaignName : ""}`;
}
export function validateAdMapping(value: AdMapping): AdMapping {
  const result = Object.fromEntries(Object.entries(value).map(([k,v]) => [k,v.trim()])) as AdMapping;
  if (!/^\d{1,40}$/.test(result.ad_id) || !result.label || [result.label,result.ad_name,result.campaign_name].some(x => x.length > 240)) throw new Error("Indica un ID de anuncio válido y una etiqueta de hasta 240 caracteres.");
  return result;
}
