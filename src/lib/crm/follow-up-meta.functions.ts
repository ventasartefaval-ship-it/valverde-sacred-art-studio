import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readTemplateStates, submitTemplate } from "./follow-up-meta.server";

function requireOwner(userId: string) {
  if (!process.env["WHATSAPP_OWNER_USER_ID"] || process.env["WHATSAPP_OWNER_USER_ID"] !== userId)
    throw new Error("Solo la cuenta propietaria del taller puede gestionar las plantillas.");
}
const text = z.string().trim().min(1).max(1000);

export const getFollowUpTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ A: text, B: text }).parse(d))
  .handler(async ({ data, context }) => {
    requireOwner(context.userId);
    return readTemplateStates(process.env, data);
  });

/** Envía una plantilla a revisión de Meta. No envía mensajes a clientes. */
export const submitFollowUpTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ kind: z.enum(["A", "B"]), text }).parse(d))
  .handler(async ({ data, context }) => {
    requireOwner(context.userId);
    return submitTemplate(process.env, data.kind, data.text);
  });
