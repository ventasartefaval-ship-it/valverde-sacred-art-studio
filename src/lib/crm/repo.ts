/* eslint-disable @typescript-eslint/no-explicit-any -- additive CRM tables await reviewed type generation */
import { supabase } from "@/integrations/supabase/client";
import {
  normalizeActivity,
  normalizeOpportunity,
  opportunityFromRow,
  type CrmApi,
  type CrmActivity,
  type CrmSaveRequest,
  type Opportunity,
} from "./model";
const db = supabase as any;
export class CrmNotActivatedError extends Error {}
export class CrmSaveUncertainError extends Error {}
const unavailable = (e: { code?: string } | null) =>
  ["42P01", "42883", "PGRST202", "PGRST205"].includes(e?.code ?? "");
const notActivated = () =>
  new CrmNotActivatedError(
    "El CRM está preparado, pero falta activar su almacenamiento. Tus clientes y pagos siguen disponibles.",
  );
export async function loadOpportunities(): Promise<Opportunity[]> {
  const rows: Opportunity[] = [];
  let cursor: { created_at: string; id: string } | null = null;
  for (;;) {
    let query = db
      .from("crm_opportunities")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(200);
    if (cursor) {
      query = query.or(
        "created_at.lt." +
          cursor.created_at +
          ",and(created_at.eq." +
          cursor.created_at +
          ",id.lt." +
          cursor.id +
          ")",
      );
    }
    const { data, error } = await query;
    if (unavailable(error)) throw notActivated();
    if (error)
      throw new Error(
        "No se pudieron cargar las oportunidades. Revisa la conexión y vuelve a intentar.",
      );
    rows.push(...(data ?? []).map(opportunityFromRow));
    if ((data ?? []).length < 200) return rows;
    const last = data[data.length - 1] as { created_at: string; id: string };
    if (!/^[0-9T:.Z+-]+$/.test(last.created_at) || !/^[0-9a-f-]{36}$/i.test(last.id))
      throw new Error(
        "No se pudo completar la lectura del CRM. Actualiza antes de usar los totales.",
      );
    cursor = last;
  }
}
export async function loadCrmHistory(id: string): Promise<CrmActivity[]> {
  const { data, error } = await db
    .from("crm_activities")
    .select("id,opportunity_id,action,from_stage,to_stage,channel,note,contacted_on,created_at")
    .eq("opportunity_id", id)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(200);
  if (error) throw new Error("No se pudo cargar el historial de esta oportunidad.");
  return data ?? [];
}
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, sorted(item)]),
    );
  return value;
}
export async function saveCrmOpportunity(request: CrmSaveRequest): Promise<Opportunity> {
  const value = normalizeOpportunity(request.value);
  const activity = normalizeActivity(request.activity);
  const payload = { value, activity, expected_version: request.expected_version };
  let failure: { code?: string; message?: string } | null = null;
  try {
    const { data, error } = await db.rpc("save_crm_opportunity", {
      p_id: request.id,
      p_expected_version: request.expected_version,
      p_request_id: request.request_id,
      p_value: value,
      p_activity: activity,
    });
    if (!error && data?.id === request.id) return opportunityFromRow(data);
    if (unavailable(error)) throw notActivated();
    failure = error;
    if (error?.code === "P0001") throw new Error(error.message);
  } catch (error) {
    if (error instanceof CrmNotActivatedError || failure?.code === "P0001") throw error;
  }
  // One exact operation can be read after a lost response; no automatic write retry.
  try {
    const { data, error } = await db
      .from("crm_operations")
      .select("opportunity_id,payload,result")
      .eq("request_id", request.request_id)
      .maybeSingle();
    if (
      !error &&
      data?.opportunity_id === request.id &&
      data.result?.id === request.id &&
      JSON.stringify(sorted(data.payload)) === JSON.stringify(sorted(payload))
    )
      return opportunityFromRow(data.result);
  } catch {
    /* An unreadable confirmation is not a successful save. */
  }
  throw new CrmSaveUncertainError(
    "No se pudo confirmar el guardado. Conserva esta ficha y pulsa Reintentar guardado; se comprobará la misma operación para evitar duplicados.",
  );
}
export const crmApi: CrmApi = {
  load: loadOpportunities,
  history: loadCrmHistory,
  save: saveCrmOpportunity,
};
