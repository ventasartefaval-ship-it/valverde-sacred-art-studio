import { validatePhotoFile } from "./model";
/** Decodifica y vuelve a codificar píxeles: elimina metadatos EXIF/GPS y no admite SVG/documentos. */
export async function preparePhoto(file: File): Promise<Blob> {
  const error = validatePhotoFile(file);
  if (error) throw new Error(error);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error(
        "El dispositivo no pudo leer esta foto. Si es HEIC/HEIF, expórtela como JPEG e intente nuevamente.",
      );
    }
    if (
      !img.naturalWidth ||
      !img.naturalHeight ||
      img.naturalWidth * img.naturalHeight > 80_000_000
    )
      throw new Error("La imagen es demasiado grande. Use una foto de menor resolución.");
    const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo preparar la fotografía.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la fotografía."))),
        "image/jpeg",
        0.88,
      ),
    );
    if (blob.size > 10 * 1024 * 1024) throw new Error("La foto procesada supera 10 MB.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
