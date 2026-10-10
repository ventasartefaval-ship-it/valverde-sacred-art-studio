import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
export function useCommissionAdmin() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!alive) return;
        if (!session) {
          setAdmin(false);
          return;
        }
        const { data, error } = await (supabase as any).rpc("is_commission_admin");
        if (alive) setAdmin(!error && data === true);
      } catch {
        if (alive) setAdmin(false);
      }
    };
    void refresh();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 0);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);
  return admin;
}
export async function loadCommissionAudit() {
  const { data, error } = await (supabase as any)
    .from("commission_audit")
    .select("id,actor_id,actor_email,entity,record_id,action,created_at,before_data,after_data")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return data as Array<{
    id: string;
    actor_id: string;
    actor_email: string;
    entity: string;
    record_id: string;
    action: string;
    created_at: string;
    before_data: any;
    after_data: any;
  }>;
}
