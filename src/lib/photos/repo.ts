import { supabase } from "@/integrations/supabase/client";
import type { Photo, PhotoEntity } from "./model";
import { preparePhoto } from "./image";
// Metadatos independientes; no intervienen en syncData de los módulos operativos.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const table = () => db.from("work_photos");
const bucket = () => supabase.storage.from("work-photos");
export async function loadPhotos(kind: PhotoEntity, id: string): Promise<Photo[]> {
  const { data, error } = await table()
    .select(
      "id,entity_kind,entity_id,path,original_name,category,photo_date,description,is_primary,updated_at",
    )
    .eq("entity_kind", kind)
    .eq("entity_id", id)
    .is("deleted_at", null)
    .order("is_primary", { ascending: false })
    .order("created_at");
  if (error)
    throw new Error("No se pudieron cargar las fotografías. Actualice e intente de nuevo.");
  if (!data.length) return [];
  const { data: urls, error: signError } = await bucket().createSignedUrls(
    data.map((p: Photo) => p.path),
    3600,
  );
  if (signError) throw new Error("No se pudieron abrir las fotografías privadas.");
  return data.map((p: Photo) => ({
    ...p,
    url: urls?.find((u) => u.path === p.path)?.signedUrl || "",
  }));
}
export async function uploadPhoto(
  kind: PhotoEntity,
  id: string,
  file: File,
  category: string,
  date: string,
): Promise<void> {
  const blob = await preparePhoto(file);
  const contentHash = crypto.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
    : null;
  if (contentHash) {
    const { data: existing, error } = await table()
      .select("id")
      .eq("entity_kind", kind)
      .eq("entity_id", id)
      .eq("content_hash", contentHash)
      .is("deleted_at", null)
      .limit(1);
    if (error)
      throw new Error(
        "No se pudo comprobar si la fotografía ya existe. Actualice la gestión de proyectos antes de subirla.",
      );
    if (existing?.length) return;
  }
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Inicie sesión para subir fotos.");
  const path = `${user.id}/${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await bucket().upload(path, blob, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (uploadError)
    throw new Error("No se pudo subir la foto. Revise la conexión e intente de nuevo.");
  const { error } = await table().insert({
    entity_kind: kind,
    entity_id: id,
    path,
    original_name: file.name,
    category,
    photo_date: date,
    ...(contentHash ? { content_hash: contentHash } : {}),
  });
  if (error) {
    await bucket().remove([path]);
    if (error.code === "23505" && contentHash) return;
    throw new Error("No se pudo asociar la foto. Guarde primero el registro y vuelva a intentar.");
  }
}
export async function editPhoto(
  photo: Photo,
  patch: Pick<Photo, "category" | "photo_date" | "description">,
): Promise<void> {
  const { data, error } = await table()
    .update(patch)
    .eq("id", photo.id)
    .eq("updated_at", photo.updated_at)
    .is("deleted_at", null)
    .select("id")
    .single();
  if (error || !data)
    throw new Error("La foto cambió o no pudo guardarse. Actualice antes de reintentar.");
}
export async function primaryPhoto(photo: Photo): Promise<void> {
  const { error } = await db.rpc("set_primary_work_photo", { photo_id: photo.id });
  if (error) throw new Error("No se pudo marcar la imagen principal.");
}
export async function removePhoto(photo: Photo): Promise<void> {
  const { data, error } = await table()
    .update({ deleted_at: new Date().toISOString(), is_primary: false })
    .eq("id", photo.id)
    .eq("updated_at", photo.updated_at)
    .is("deleted_at", null)
    .select("id")
    .single();
  if (error || !data)
    throw new Error("La foto cambió o no pudo eliminarse. Actualice antes de reintentar.");
  // No elimina el archivo compartido mientras la cotización/proyecto u otra ficha lo utilice.
  const { data: references, error: readError } = await table()
    .select("id")
    .eq("path", photo.path)
    .is("deleted_at", null)
    .limit(1);
  if (!readError && !references?.length) await bucket().remove([photo.path]);
}
