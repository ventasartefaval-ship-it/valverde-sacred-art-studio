import { supabase } from "@/integrations/supabase/client";
import type { SaleDate, SalesTarget } from "./sales-planning";
const db = supabase as any;
export async function loadSalesPlanning(): Promise<{ dates: SaleDate[]; targets: SalesTarget[] }> {
  async function all(table: string, key: string) {
    const rows: any[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db
        .from(table)
        .select("*")
        .order(key)
        .range(offset, offset + 499);
      if (error) throw new Error(error.message);
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }
  const [dates, targets] = await Promise.all([
    all("sales_dates", "project_id"),
    all("sales_targets", "month"),
  ]);
  return {
    dates,
    targets: targets.map((t) => ({ month: t.month.slice(0, 7), amount: Number(t.amount) })),
  };
}
export async function saveSaleDate(
  project_id: string,
  sale_date: string,
  promised_date: string | null = null,
) {
  const { error } = await db.rpc("save_sale_schedule", {
    p_project: project_id,
    p_sale_date: sale_date,
    p_promised_date: promised_date,
  });
  if (error) throw new Error(error.message);
}
export async function saveSalesTarget(month: string, amount: number) {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Inicia sesión para guardar la meta");
  const { error } = await db
    .from("sales_targets")
    .upsert(
      { owner_user_id: user.id, month: `${month}-01`, amount },
      { onConflict: "owner_user_id,month" },
    )
    .select()
    .single();
  if (error) throw new Error(error.message);
}
