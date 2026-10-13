// Solo servidor. Ningún valor almacenado aquí debe devolverse al navegador.
import type { CampaignSnapshot } from "./campaigns.server";

export type EncryptedToken = { iv: number[]; ciphertext: number[] };
export type PendingAuthorization = {
  owner: string;
  browser: string;
  expires: number;
  campaigns?: boolean;
};
export type MailConnection = {
  encrypted: EncryptedToken;
  expires: number;
  accountId?: string;
};
export type CampaignApproval = {
  owner: string;
  snapshot: CampaignSnapshot;
  expires: number;
};
export interface CampaignAttempt {
  owner: string;
  campaignKey: string;
  name: string;
  count: number;
  startedAt: string;
  state: "sending" | "accepted" | "unknown" | "rejected";
  providerStatus?: string;
}
export interface CampaignJournal {
  get(key: string): Promise<CampaignAttempt | null>;
  claim(attempt: CampaignAttempt): Promise<boolean>;
  finish(attempt: CampaignAttempt): Promise<void>;
}
export interface MailRuntimeStore {
  health(): Promise<void>;
  putPending(key: string, value: PendingAuthorization): Promise<void>;
  takePending(
    key: string,
    browser: string,
    now: number,
  ): Promise<PendingAuthorization | null>;
  deletePending(owner: string): Promise<void>;
  getConnection(
    owner: string,
    provider: "mail" | "campaigns",
    now: number,
  ): Promise<MailConnection | null>;
  putConnection(
    owner: string,
    provider: "mail" | "campaigns",
    value: MailConnection,
  ): Promise<void>;
  deleteConnection(
    owner: string,
    provider: "mail" | "campaigns",
  ): Promise<void>;
  putApproval(key: string, value: CampaignApproval): Promise<void>;
  takeApproval(
    key: string,
    owner: string,
    now: number,
  ): Promise<CampaignApproval | null>;
  deleteApprovals(owner: string): Promise<void>;
  journal: CampaignJournal;
}

export function createMemoryRuntime(): MailRuntimeStore {
  const pending = new Map<string, PendingAuthorization>();
  const connections = new Map<string, MailConnection>();
  const approvals = new Map<string, CampaignApproval>();
  const attempts = new Map<string, CampaignAttempt>();
  return {
    async health() {},
    async putPending(key, value) {
      for (const [id, item] of pending)
        if (item.expires <= value.expires - 600_000) pending.delete(id);
      if (pending.size >= 100)
        throw new Error("Demasiadas autorizaciones pendientes.");
      pending.set(key, value);
    },
    async takePending(key, browser, now) {
      const value = pending.get(key);
      if (!value || value.browser !== browser || value.expires <= now)
        return null;
      pending.delete(key); // Atómico antes del primer await.
      return value;
    },
    async deletePending(owner) {
      for (const [id, item] of pending)
        if (item.owner === owner) pending.delete(id);
    },
    async getConnection(owner, provider, now) {
      const key = `${provider}:${owner}`,
        value = connections.get(key);
      if (value && value.expires <= now) connections.delete(key);
      return connections.get(key) ?? null;
    },
    async putConnection(owner, provider, value) {
      connections.set(`${provider}:${owner}`, value);
    },
    async deleteConnection(owner, provider) {
      connections.delete(`${provider}:${owner}`);
    },
    async putApproval(key, value) {
      for (const [id, item] of approvals)
        if (
          item.owner === value.owner ||
          item.expires <= value.expires - 600_000
        )
          approvals.delete(id);
      if (approvals.size >= 100)
        throw new Error("Demasiadas revisiones pendientes.");
      approvals.set(key, value);
    },
    async takeApproval(key, owner, now) {
      const value = approvals.get(key);
      if (!value || value.owner !== owner || value.expires <= now) return null;
      approvals.delete(key);
      return value;
    },
    async deleteApprovals(owner) {
      for (const [id, item] of approvals)
        if (item.owner === owner) approvals.delete(id);
    },
    journal: {
      async get(key) {
        return attempts.get(key) ?? null;
      },
      async claim(value) {
        if (attempts.has(value.campaignKey)) return false;
        attempts.set(value.campaignKey, value);
        return true;
      },
      async finish(value) {
        attempts.set(value.campaignKey, value);
      },
    },
  };
}

export const OAUTH_PATH = "/api/commercial-mail/zoho";
export function productionMailMode() {
  return process.env["ZOHO_RUNTIME_MODE"] === "production";
}
export function connectionLifetime() {
  return productionMailMode() ? 90 * 24 * 60 * 60 * 1000 : 60 * 60 * 1000;
}
// Un origen exacto, registrado también en Zoho. Nunca se aceptan comodines ni el host del cliente.
export function mailEnvironment(request: Request) {
  const url = new URL(request.url);
  const local =
    !productionMailMode() &&
    process.env["ZOHO_LOCAL_TEST_ENABLED"] === "true" &&
    ["localhost", "127.0.0.1"].includes(url.hostname);
  let origin = url.origin;
  if (!local) {
    if (!productionMailMode())
      throw new Error("Agente pendiente de configurar en este servidor.");
    let configured: URL;
    try {
      configured = new URL(
        process.env["ZOHO_PUBLIC_ORIGIN"] || "https://invalid.local",
      );
    } catch {
      throw new Error("Configure el origen HTTPS exacto del agente.");
    }
    if (
      configured.protocol !== "https:" ||
      configured.origin !== process.env["ZOHO_PUBLIC_ORIGIN"] ||
      configured.username ||
      configured.password ||
      configured.origin !== url.origin ||
      ["localhost", "127.0.0.1", "invalid.local"].includes(configured.hostname)
    )
      throw new Error("Configure el origen HTTPS exacto del agente.");
    if (
      !["us", "eu", "in", "au", "jp", "ca"].includes(
        process.env["ZOHO_REGION"] || "",
      )
    )
      throw new Error("Configure la región real de la cuenta Zoho.");
    origin = configured.origin;
    const required = [
      "ZOHO_REGION",
      "ZOHO_CLIENT_ID",
      "ZOHO_CLIENT_SECRET",
      "ZOHO_TOKEN_ENCRYPTION_KEY",
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
    ];
    if (
      required.some((name) => !process.env[name]) ||
      !(
        process.env["SUPABASE_PUBLISHABLE_KEY"] ||
        process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]
      )
    )
      throw new Error(
        "Agente pendiente de configurar: faltan secretos privados del servidor.",
      );
    if (!/^[a-f0-9]{64}$/i.test(process.env["ZOHO_TOKEN_ENCRYPTION_KEY"] || ""))
      throw new Error(
        "Agente pendiente de configurar: revise el cifrado del servidor.",
      );
  }
  if (process.env["ZOHO_REDIRECT_URI"] !== `${origin}${OAUTH_PATH}/callback`)
    throw new Error("Configure la dirección de retorno exacta del agente.");
  return { localOnly: local, mode: local ? "local" : "production" };
}

// PostgREST usa una clave privada del servidor. ACL+RLS impiden toda lectura a anon/authenticated.
// Cada operación privada recibe un owner que las rutas derivan de auth.getUser, nunca del body.
export function createSupabaseRuntime(
  fetcher: typeof fetch = fetch,
  environment: () => Record<string, string | undefined> = () => process.env,
): MailRuntimeStore {
  async function operation<T>(
    name: string,
    owner = "",
    key = "",
    payload: object = {},
  ): Promise<T> {
    const env = environment(),
      secret = env["SUPABASE_SERVICE_ROLE_KEY"];
    const base = new URL(env["SUPABASE_URL"] || "https://invalid.local");
    if (
      base.protocol !== "https:" ||
      base.username ||
      base.password ||
      !secret ||
      base.hostname === "invalid.local"
    )
      throw new Error(
        "Almacenamiento privado del agente pendiente de configurar.",
      );
    const headers: Record<string, string> = {
      apikey: secret,
      "Content-Type": "application/json",
    };
    if (!secret.startsWith("sb_secret_"))
      headers["Authorization"] = `Bearer ${secret}`;
    const response = await fetcher(
      new URL("/rest/v1/rpc/commercial_mail_runtime", base),
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers,
        body: JSON.stringify({
          p_operation: name,
          p_owner: owner || null,
          p_key: key,
          p_payload: { ...payload, region: env["ZOHO_REGION"] || "" },
        }),
      },
    );
    if (!response.ok)
      throw new Error(
        "Almacenamiento privado del agente no disponible; revise la migración y configuración.",
      );
    return response.json() as Promise<T>;
  }
  return {
    async health() {
      if ((await operation("health")) !== true)
        throw new Error("Almacenamiento privado no disponible.");
    },
    putPending: (key, value) =>
      operation("pending_put", value.owner, key, value),
    takePending: (key, browser, now) =>
      operation("pending_take", "", key, { browser, now }),
    deletePending: (owner) => operation("pending_delete", owner),
    getConnection: (owner, provider, now) =>
      operation("connection_get", owner, provider, { now }),
    putConnection: (owner, provider, value) =>
      operation("connection_put", owner, provider, value),
    deleteConnection: (owner, provider) =>
      operation("connection_delete", owner, provider),
    putApproval: (key, value) =>
      operation("approval_put", value.owner, key, value),
    takeApproval: (key, owner, now) =>
      operation("approval_take", owner, key, { now }),
    deleteApprovals: (owner) => operation("approval_delete", owner),
    journal: {
      get: (key) => operation("attempt_get", "", key),
      claim: (value) =>
        operation("attempt_claim", value.owner, value.campaignKey, value),
      finish: (value) =>
        operation("attempt_finish", value.owner, value.campaignKey, value),
    },
  };
}
const localRuntime = createMemoryRuntime();
const durableRuntime = createSupabaseRuntime();
export const mailRuntime = () =>
  productionMailMode() ? durableRuntime : localRuntime;
