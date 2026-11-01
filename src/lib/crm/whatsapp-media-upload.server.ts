import type { WhatsAppEnv } from "./whatsapp-webhook.server";
/** Run only for an exact file the owner approved for sharing with customers.
 * Uploading to Meta does not send it to a customer or enable automation.
 */
export async function uploadApprovedWhatsAppMedia(
  input: { file: Blob; name: string; approved: boolean },
  env: WhatsAppEnv,
  http: typeof fetch = fetch,
): Promise<{ mediaId: string; type: "image" | "video" }> {
  const token = env["WHATSAPP_ACCESS_TOKEN"],
    phone = env["WHATSAPP_PHONE_NUMBER_ID"],
    version = env["WHATSAPP_GRAPH_VERSION"];
  if (
    !input.approved ||
    !token ||
    !/^[0-9]+$/.test(phone ?? "") ||
    !/^v[0-9]+\.0$/.test(version ?? "")
  )
    throw new Error("Falta aprobar el archivo y completar el acceso de WhatsApp.");
  const mime = input.file.type;
  // Deliberately conservative limits for the initial catalog.
  const limit = mime === "video/mp4" ? 10 * 1024 * 1024 : 4 * 1024 * 1024;
  if (
    !["image/jpeg", "image/png", "video/mp4"].includes(mime) ||
    input.file.size < 12 ||
    input.file.size > limit
  )
    throw new Error("Usa fotos JPEG o PNG de hasta 4 MB, o videos MP4 de hasta 10 MB.");
  const b = new Uint8Array(await input.file.slice(0, 12).arrayBuffer());
  const valid =
    mime === "image/jpeg"
      ? b[0] === 255 && b[1] === 216 && b[2] === 255
      : mime === "image/png"
        ? [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v)
        : new TextDecoder().decode(b.slice(4, 8)) === "ftyp";
  if (!valid) throw new Error("El contenido no corresponde al formato del archivo.");
  const body = new FormData();
  body.set("messaging_product", "whatsapp");
  body.set("type", mime);
  const name = input.name.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 120) || "obra";
  body.set("file", input.file, name);
  const response = await http("https://graph.facebook.com/" + version + "/" + phone + "/media", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("Meta no aceptó el archivo. No se envió a ningún cliente.");
  const data = await response.json();
  if (typeof data?.id !== "string" || !/^[0-9]{1,40}$/.test(data.id))
    throw new Error("No se pudo confirmar la carga del archivo en Meta.");
  return { mediaId: data.id, type: mime === "video/mp4" ? "video" : "image" };
}
