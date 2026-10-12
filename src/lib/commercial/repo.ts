import { supabase } from "@/integrations/supabase/client";
import { blankPlace, DIRECTORY_URL, validatePlace, type Place, type PlaceDraft } from "./model";
import directory from "./directory.json";
// Persistencia independiente de la sincronización de los módulos existentes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (supabase as any).from("commercial_places");
export async function loadPlaces(): Promise<Place[]> {
  const { data, error } = await table()
    .select(
      "id,updated_at,source_id,name,vicariate,sector,address,phone,email,maps_url,source_url,latitude,longitude,seller_id,client_id,status,notes,next_visit,visits",
    )
    .order("name");
  if (error)
    throw new Error("No se pudo cargar Gestión comercial. Revise la conexión y vuelva a intentar.");
  return (data as Place[]).map((p) => ({ ...p, email: p.email ?? "" }));
}
export async function savePlace(draft: PlaceDraft, previous?: Place): Promise<void> {
  const trimmed = { ...draft, email: (draft.email ?? "").trim() };
  const invalid = validatePlace(trimmed);
  if (invalid) throw new Error(invalid);
  const value = { ...trimmed, name: draft.name.trim() };
  const query = previous
    ? table().update(value).eq("id", previous.id).eq("updated_at", previous.updated_at)
    : table().insert(value);
  const { error, data } = await query.select("id").single();
  if (error || !data)
    throw new Error(
      "No se pudo guardar. Actualice la lista; otro usuario pudo modificar la ficha.",
    );
}
export const directoryCount = directory.length;
export async function importDirectory(): Promise<void> {
  const values = directory.map((p) => ({ ...blankPlace(), ...p, source_url: DIRECTORY_URL }));
  const { error } = await table().upsert(values, {
    onConflict: "owner_user_id,source_id",
    ignoreDuplicates: true,
  });
  if (error) throw new Error("No se pudo importar el directorio. Intente nuevamente.");
}
