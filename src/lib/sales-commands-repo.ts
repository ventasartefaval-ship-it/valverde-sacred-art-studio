import { supabase } from "@/integrations/supabase/client";
import type { CommercialTarget } from "./valverde/sales-query";
const db = supabase as any;
// New financial writes remain off until the migration and transactional tests are verified.
export const SALES_COMMAND_WRITES_ENABLED = false;
export const SALES_COMMAND_BLOCK =
  "Guardado de nuevas ventas y metas personalizadas deshabilitado: falta autorizar y verificar la migración 0023. Puedes revisar el borrador sin modificar datos.";
export async function loadPeriodTargets(): Promise<CommercialTarget[]> {
  if (!SALES_COMMAND_WRITES_ENABLED) return [];
  const { data, error } = await db.from("sales_period_targets").select("*");
  if (error) throw new Error(error.message);
  return data.map((t: any) => ({ from: t.date_from, to: t.date_to, amount: Number(t.amount) }));
}
export async function savePeriodTarget(from: string, to: string, amount: number) {
  if (!SALES_COMMAND_WRITES_ENABLED) throw new Error(SALES_COMMAND_BLOCK);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Inicia sesión");
  const { error } = await db
    .from("sales_period_targets")
    .upsert(
      {
        owner_user_id: user.id,
        date_from: from,
        date_to: to,
        amount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "owner_user_id,date_from,date_to" },
    );
  if (error) throw new Error(error.message);
}
export async function registerConfirmedSale(request: string, data: Record<string, unknown>) {
  if (!SALES_COMMAND_WRITES_ENABLED) throw new Error(SALES_COMMAND_BLOCK);
  const { error } = await db.rpc("register_confirmed_sale", { p_request: request, p_data: data });
  if (error) throw new Error(error.message);
}
