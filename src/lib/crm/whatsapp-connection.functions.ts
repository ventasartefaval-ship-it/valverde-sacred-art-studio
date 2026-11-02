import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inspectWhatsAppConnection, connectWhatsAppAccount } from "./whatsapp-connection.server";
import type { WhatsAppConnection } from "./whatsapp-connection.server";
import { createWhatsAppStore } from "./whatsapp-store.server";
function requireOwner(userId: string) {
  if (!process.env["WHATSAPP_OWNER_USER_ID"] || process.env["WHATSAPP_OWNER_USER_ID"] !== userId)
    throw new Error("Esta conexión solo puede revisarla la cuenta propietaria del taller.");
}
async function verifyInbox(status: WhatsAppConnection): Promise<WhatsAppConnection> {
  if (status.status !== "ready" && status.status !== "subscription_missing") return status;
  try {
    // An owner/number-scoped empty read verifies the actual private storage path.
    // It does not create a test contact, opportunity or message.
    await createWhatsAppStore(process.env).snapshot("00000000");
    return status;
  } catch {
    return {
      ...status,
      status: "check_failed",
      message:
        "Meta está enlazado, pero el servidor no pudo abrir el guardado privado de mensajes. El agente todavía no está operativo.",
    };
  }
}
export const checkWhatsAppConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    requireOwner(context.userId);
    return verifyInbox(await inspectWhatsAppConnection(process.env));
  });
export const linkWhatsAppConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    requireOwner(context.userId);
    return verifyInbox(await connectWhatsAppAccount(process.env));
  });
