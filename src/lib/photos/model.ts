export type PhotoEntity = "quote" | "project" | "mold" | "sheet" | "model" | "inventory";
export interface Photo {
  id: string;
  entity_kind: PhotoEntity;
  entity_id: string;
  path: string;
  original_name: string;
  category: string;
  photo_date: string;
  description: string;
  is_primary: boolean;
  updated_at: string;
  url: string;
}
export const PHOTO_CATEGORIES = [
  "Referencia artística",
  "Fotografía del espacio",
  "Boceto inicial",
  "Boceto definitivo",
  "Evidencia de aprobación",
  "Captura de WhatsApp",
  "Avance de producción",
  "Referencia del cliente",
  "Boceto / diseño",
  "Referencia aprobada",
  "Proceso",
  "Avance",
  "Corrección",
  "Obra terminada",
  "Instalación / entrega",
  "Modelo a realizar",
  "Rostro",
  "Color",
  "Policromía",
  "Acabado",
  "Base",
  "Detalles particulares",
  "Correcciones solicitadas",
  "Molde",
  "Estado del molde",
  "Pieza desmoldada",
  "Reparaciones",
  "Pieza terminada",
  "Detalles técnicos",
  "Distintos ángulos",
  "Identificación",
];
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";
export function validatePhotoFile(file: Pick<File, "size" | "type" | "name">): string | null {
  if (
    !["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(
      file.type.toLowerCase(),
    )
  )
    return "Solo se admiten fotos JPEG, PNG, WebP o HEIC/HEIF compatibles con el dispositivo. No se admiten documentos.";
  if (file.size <= 0 || file.size > MAX_PHOTO_BYTES)
    return "Cada fotografía debe pesar entre 1 byte y 20 MB.";
  return null;
}
