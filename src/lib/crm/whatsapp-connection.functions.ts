import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inspectWhatsAppConnection, connectWhatsAppAccount } from "./whatsapp-connection.server";
function requireOwner(userId: string) {
  if (!process.env["WHATSAPP_OWNER_USER_ID"] || process.env["WHATSAPP_OWNER_USER_ID"] !== userId)
    throw new Error("Esta conexión solo puede revisarla la cuenta propietaria del taller.");
}
export const checkWhatsAppConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    requireOwner(context.userId);
    return inspectWhatsAppConnection(process.env);
  });
export const linkWhatsAppConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    requireOwner(context.userId);
    return connectWhatsAppAccount(process.env);
  });
