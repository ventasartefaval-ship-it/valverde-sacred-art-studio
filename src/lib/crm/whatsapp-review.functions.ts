/* eslint-disable @typescript-eslint/no-explicit-any -- additive reviewed WhatsApp tables */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createWhatsAppStore } from "./whatsapp-store.server";
export const reviewWhatsAppReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    if (
      !process.env["WHATSAPP_OWNER_USER_ID"] ||
      context.userId !== process.env["WHATSAPP_OWNER_USER_ID"]
    )
      throw new Error("La revisión de WhatsApp no está configurada para tu cuenta.");
    // Narrow owner-authenticated RPC: the client cannot select a recipient or change the prepared body.
    const db = context.supabase as any;
    const { error } = await db.rpc("crm_whatsapp_review_reply", { p_id: data.id });
    if (error)
      throw new Error("No se pudo guardar la revisión. Actualiza antes de volver a intentarlo.");
    const store = createWhatsAppStore(process.env);
    await store.dispatchReply(data.id);
    const result = await db.from("crm_whatsapp_outbox").select("status").eq("id", data.id).single();
    if (result.error || !result.data)
      throw new Error(
        "La revisión se guardó, pero no se pudo confirmar el estado del envío. Actualiza; no envíes otra copia.",
      );
    return { status: String((result.data as { status: string }).status) };
  });
