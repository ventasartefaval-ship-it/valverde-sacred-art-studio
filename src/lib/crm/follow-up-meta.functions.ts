import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readTemplateStates, submitTemplate, TEMPLATE_KINDS } from "./follow-up-meta.server";

function requireOwner(userId: string) {
  if (!process.env["WHATSAPP_OWNER_USER_ID"] || process.env["WHATSAPP_OWNER_USER_ID"] !== userId)
    throw new Error("Solo la cuenta propietaria del taller puede gestionar las plantillas.");
}
const input = z.object({
  text: z.string().trim().min(1).max(1000),
  image: z.string().max(300).optional(),
});

export const getFollowUpTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ A1: input, A2: input, B1: input, B2: input }))
  .handler(async ({ data, context }) => {
    requireOwner(context.userId);
    return readTemplateStates(process.env, data);
  });

/** Envía una plantilla a revisión de Meta. No envía mensajes a clientes. */
export const submitFollowUpTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ kind: z.enum(TEMPLATE_KINDS), input }))
  .handler(async ({ data, context }) => {
    requireOwner(context.userId);
    let image: { bytes: Uint8Array; type: string } | null = null;
    if (data.kind === "A1") {
      const path = data.input.image ?? "";
      // La imagen debe estar en la carpeta privada de la propia cuenta.
      if (!path.startsWith(context.userId + "/")) throw new Error("Primero sube la imagen del medallón.");
      const { data: blob, error } = await context.supabase.storage.from("crm-follow-up-media").download(path);
      if (error || !blob) throw new Error("No se pudo leer la imagen del medallón.");
      image = { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type || "image/jpeg" };
    }
    return submitTemplate(process.env, data.kind, data.input, image);
  });
