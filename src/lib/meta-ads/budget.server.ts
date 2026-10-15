import type { AgentEnvironment } from "./runtime";
export async function reserveMetaAgentBudget(
  env: AgentEnvironment,
  owner: string,
  amount: number,
): Promise<boolean> {
  const url = (env["SUPABASE_URL"] || env["VITE_SUPABASE_URL"] || "").replace(/\/+$/, "");
  const key = env["SUPABASE_SERVICE_ROLE_KEY"];
  const limit = Number(env["META_ADS_MONTHLY_LIMIT_USD"]) * 1e6;
  if (
    !url.startsWith("https://") ||
    !key ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !Number.isSafeInteger(limit) ||
    limit <= 0 ||
    limit > 5e6
  )
    throw Error("Falta configurar el control de gasto de la IA.");
  const response = await fetch(url + "/rest/v1/rpc/meta_agent_reserve_budget", {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      ...(!key.startsWith("sb_secret_") ? { Authorization: "Bearer " + key } : {}),
    },
    body: JSON.stringify({ p_owner: owner, p_amount_microusd: amount, p_limit_microusd: limit }),
  });
  if (!response.ok)
    throw Error("No se pudo comprobar el límite de gasto. La IA no realizó la consulta.");
  const accepted = await response.json();
  if (typeof accepted !== "boolean")
    throw Error("Respuesta inválida del control de gasto. La consulta no se envió.");
  return accepted;
}

async function requestBudgetRpc(env: AgentEnvironment, operation: string, data: object) {
  const url = (env["SUPABASE_URL"] || env["VITE_SUPABASE_URL"] || "").replace(/\/+$/, "");
  const key = env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url.startsWith("https://") || !key)
    throw Error("Falta configurar el control de gasto de la IA.");
  const r = await fetch(url + "/rest/v1/rpc/" + operation, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      ...(!key.startsWith("sb_secret_") ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw Error("No se pudo comprobar el control de gasto de IA.");
  const result = await r.json();
  if (typeof result !== "boolean") throw Error("Respuesta inválida del control de gasto.");
  return result;
}
export async function reserveMetaAgentRequest(
  env: AgentEnvironment,
  owner: string,
  request: string,
  amount: number,
) {
  const limit = Number(env["META_ADS_MONTHLY_LIMIT_USD"]) * 1e6;
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !Number.isSafeInteger(limit) ||
    limit <= 0 ||
    limit > 5e6
  )
    throw Error("Control de gasto inválido.");
  return requestBudgetRpc(env, "meta_agent_reserve_request", {
    p_owner: owner,
    p_request: request,
    p_amount_microusd: amount,
    p_limit_microusd: limit,
  });
}
export async function settleMetaAgentRequest(
  env: AgentEnvironment,
  owner: string,
  request: string,
  consumed: number,
) {
  if (!Number.isSafeInteger(consumed) || consumed < 0) throw Error("Consumo inválido.");
  return requestBudgetRpc(env, "meta_agent_settle_request", {
    p_owner: owner,
    p_request: request,
    p_consumed_bound_microusd: consumed,
  });
}
