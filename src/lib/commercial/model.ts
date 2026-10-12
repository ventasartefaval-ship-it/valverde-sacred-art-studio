export const DIRECTORY_URL = "https://communio.arquidiocesisdeguayaquil.org.ec/info/directorio/";
export const STATUSES = ["Pendiente", "Visitada", "Seguimiento"] as const;
export type Visit = {
  id: string;
  date: string;
  seller_id: string;
  result: string;
  next_visit: string;
};
export type PlaceDraft = {
  source_id: string | null;
  name: string;
  vicariate: string;
  sector: string;
  address: string;
  phone: string;
  email: string;
  maps_url: string;
  source_url: string;
  latitude: number | null;
  longitude: number | null;
  seller_id: string;
  client_id: string;
  status: (typeof STATUSES)[number];
  notes: string;
  next_visit: string | null;
  visits: Visit[];
};
export type Place = PlaceDraft & { id: string; updated_at: string };
export const blankPlace = (): PlaceDraft => ({
  source_id: null,
  name: "",
  vicariate: "",
  sector: "",
  address: "",
  phone: "",
  email: "",
  maps_url: "",
  source_url: "",
  latitude: null,
  longitude: null,
  seller_id: "",
  client_id: "",
  status: "Pendiente",
  notes: "",
  next_visit: null,
  visits: [],
});
export function safeMapsUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      ["maps.app.goo.gl", "maps.google.com", "www.google.com", "google.com", "goo.gl"].includes(
        u.hostname,
      )
    );
  } catch {
    return false;
  }
}
export function validatePlace(p: PlaceDraft): string | null {
  if (!p.name.trim()) return "Ingrese el nombre de la iglesia o parroquia.";
  if (!STATUSES.includes(p.status)) return "Estado no válido.";
  if ((p.latitude === null) !== (p.longitude === null)) return "Ingrese ambas coordenadas.";
  if (
    p.latitude !== null &&
    (!Number.isFinite(p.latitude) ||
      Math.abs(p.latitude) > 90 ||
      !Number.isFinite(p.longitude) ||
      Math.abs(p.longitude!) > 180)
  )
    return "Las coordenadas no son válidas.";
  if (p.maps_url && !safeMapsUrl(p.maps_url)) return "Use un enlace HTTPS de Google Maps.";
  const email = (p.email ?? "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "El correo electrónico no es válido.";
  return null;
}
export function directionsUrl(p: PlaceDraft): string | null {
  if (p.latitude !== null && p.longitude !== null)
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${p.latitude},${p.longitude}`)}`;
  return safeMapsUrl(p.maps_url) ? p.maps_url : null;
}
