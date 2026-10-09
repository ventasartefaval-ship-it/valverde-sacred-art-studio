import { supabase } from "@/integrations/supabase/client";
export interface SupplierPayment {
  id: string;
  purchaseId: string;
  date: string;
  amount: number;
  kind: string;
  note: string;
  correctedAmount?: number;
}
export function paymentReadError(error: { code?: string; message?: string }) {
  if (["42P01", "PGRST205"].includes(error.code || ""))
    return "No está habilitado el historial de abonos fechados de Proveedores y Pagos (migración 0017). Los acumulados anteriores no permiten calcular un período.";
  if (["42501", "PGRST301", "PGRST302"].includes(error.code || ""))
    return "No tienes una sesión o permisos válidos para leer los pagos. Vuelve a iniciar sesión.";
  return `No se pudo leer el historial de pagos${error.code ? " (código " + error.code + ")" : ""}. Comprueba la conexión y vuelve a intentar.`;
}
export async function loadSupplierPayments(): Promise<SupplierPayment[]> {
  const rows: SupplierPayment[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await (supabase as any)
      .from("supplier_payment_entries")
      .select("*")
      .order("created_at")
      .order("id")
      .range(page * 500, page * 500 + 499);
    if (error) throw new Error(paymentReadError(error));
    rows.push(
      ...data.map((r: any) => ({
        id: r.id,
        purchaseId: r.purchase_id,
        date: r.payment_date || "",
        amount: Number(r.amount),
        kind: r.kind,
        note: r.note,
        ...(r.corrected_amount != null ? { correctedAmount: Number(r.corrected_amount) } : {}),
      })),
    );
    if (data.length < 500) return rows;
  }
}
export async function recordSupplierPayment(
  id: string,
  amount: number,
  date: string,
  note: string,
  expectedPaid: number,
) {
  const { error } = await (supabase as any).rpc("record_supplier_payment", {
    p_purchase_id: id,
    p_amount: amount,
    p_date: date,
    p_note: note,
    p_expected_paid: expectedPaid,
  });
  if (error) throw new Error(error.code === "P0001" ? error.message : paymentReadError(error));
}

export async function correctSupplierEntry(
  id: string,
  amount: number,
  expected: number,
  reason: string,
) {
  const { error } = await (supabase as any).rpc("correct_supplier_entry", {
    p_id: id,
    p_amount: amount,
    p_expected: expected,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}
export async function cancelSupplierAccount(
  id: string,
  paid: number,
  total: number,
  reason: string,
) {
  const { error } = await (supabase as any).rpc("cancel_supplier_account", {
    p_id: id,
    p_expected_paid: paid,
    p_expected_total: total,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
}
