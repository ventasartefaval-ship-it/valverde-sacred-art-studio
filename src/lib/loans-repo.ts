import { supabase } from "@/integrations/supabase/client";
import type { Loan, LoanData, LoanPayment } from "./loans";
const db = supabase as any;
export async function loadLoans(): Promise<LoanData> {
  async function all(table: string) {
    const rows: any[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db
        .from(table)
        .select("*")
        .order("id")
        .range(offset, offset + 499);
      if (error) throw new Error(error.message);
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }
  const [l, p] = await Promise.all([all("loans"), all("loan_payments")]);
  return {
    loans: l.map((x: any) => ({
      ...x,
      principal: Number(x.principal),
      interest: Number(x.interest),
    })),
    payments: p.map((x: any) => ({
      ...x,
      principal: Number(x.principal),
      interest: Number(x.interest),
    })),
  };
}
export async function saveLoan(l: Loan, editing: boolean) {
  const q = editing ? db.from("loans").update(l).eq("id", l.id) : db.from("loans").insert(l);
  const { data, error } = await q.select("id").single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("No se guardó el préstamo. Verifique sus permisos.");
}
export async function addLoanPayment(p: LoanPayment) {
  const { error } = await db.rpc("register_loan_payment", { entry: p });
  if (error) throw new Error(error.message);
}
