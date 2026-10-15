// Server only: tokens never leave this module or the private runtime.
export const META_PREFIX = "/api/meta-ads";
const COOKIE = "valverde_meta_state";
export type MetaEnv = Record<string, string | undefined>;
type Cipher = { iv: number[]; ciphertext: number[] };
type Connection = {
  encrypted: Cipher;
  expires: number;
  selected?: string;
  selectedAccounts?: string[];
};
export function missingMetaSettings(env: MetaEnv): string[] {
  const required = [
    "META_PUBLIC_ORIGIN",
    "META_APP_ID",
    "META_APP_SECRET",
    "META_OWNER_USER_ID",
    "META_TOKEN_ENCRYPTION_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ];
  const missing = required.filter((name) => !env[name]);
  if (!(env["SUPABASE_URL"] || env["VITE_SUPABASE_URL"])) missing.push("SUPABASE_URL");
  if (!(env["SUPABASE_PUBLISHABLE_KEY"] || env["VITE_SUPABASE_PUBLISHABLE_KEY"]))
    missing.push("SUPABASE_PUBLISHABLE_KEY");
  return missing;
}
export function metaConfig(env: MetaEnv, request: Request) {
  const origin = env["META_PUBLIC_ORIGIN"];
  if (!origin) throw Error("Falta configurar la conexión privada de Meta en el servidor.");
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin || new URL(request.url).origin !== origin)
    throw Error("Origen de Meta no configurado.");
  for (const key of [
    "META_APP_ID",
    "META_APP_SECRET",
    "META_OWNER_USER_ID",
    "META_TOKEN_ENCRYPTION_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ])
    if (!env[key]) throw Error("Falta configurar la conexión privada de Meta en el servidor.");
  if (
    !/^\d+$/.test(env["META_APP_ID"]!) ||
    !/^[a-f0-9]{64}$/i.test(env["META_TOKEN_ENCRYPTION_KEY"]!)
  )
    throw Error("Configuración privada de Meta no válida.");
  const version = env["META_GRAPH_VERSION"] || "v26.0";
  if (!/^v\d+\.0$/.test(version)) throw Error("Versión de Meta no válida.");
  const supabase = (env["SUPABASE_URL"] || env["VITE_SUPABASE_URL"])?.replace(/\/+$/, "");
  const publishable = env["SUPABASE_PUBLISHABLE_KEY"] || env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!supabase || !publishable || new URL(supabase).protocol !== "https:")
    throw Error("Falta configurar el acceso privado al servidor.");
  return {
    origin,
    callback: origin + META_PREFIX + "/callback",
    appId: env["META_APP_ID"]!,
    secret: env["META_APP_SECRET"]!,
    owner: env["META_OWNER_USER_ID"]!,
    key: env["META_TOKEN_ENCRYPTION_KEY"]!,
    supabase,
    publishable,
    service: env["SUPABASE_SERVICE_ROLE_KEY"]!,
    version,
    loginConfig: env["META_LOGIN_CONFIG_ID"],
  };
}
export function metaAuthorization(c: ReturnType<typeof metaConfig>, state: string) {
  const url = new URL(`https://www.facebook.com/${c.version}/dialog/oauth`);
  url.search = new URLSearchParams({
    client_id: c.appId,
    redirect_uri: c.callback,
    response_type: "code",
    state,
    ...(c.loginConfig ? { config_id: c.loginConfig } : { scope: "ads_read,ads_management" }),
  }).toString();
  return url.toString();
}
export async function metaCrypt(value: string | Cipher, owner: string, keyHex: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(keyHex.match(/../g)!, (h) => parseInt(h, 16)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  const additionalData = new TextEncoder().encode("meta:" + owner);
  if (typeof value === "string") {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData },
      key,
      new TextEncoder().encode(value),
    );
    return { iv: Array.from(iv), ciphertext: Array.from(new Uint8Array(bytes)) };
  }
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(value.iv), additionalData },
    key,
    new Uint8Array(value.ciphertext),
  );
  return new TextDecoder().decode(plain);
}
export function createMetaHandler(deps: {
  env: MetaEnv;
  fetcher?: typeof fetch;
  now?: () => number;
  authenticate?: (token: string, config: ReturnType<typeof metaConfig>) => Promise<string | null>;
}) {
  const http = deps.fetcher || fetch,
    now = deps.now || Date.now;
  const reply = (data: object, status = 200, headers: Record<string, string> = {}) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...headers },
    });
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    let c: ReturnType<typeof metaConfig>;
    try {
      c = metaConfig(deps.env, request);
    } catch {
      return reply(
        {
          connected: false,
          setupPending: true,
          missingSettings: missingMetaSettings(deps.env),
          error: "Conexión pendiente: configure los secretos privados de Meta en el servidor.",
        },
        503,
      );
    }
    async function rpc(operation: string, owner: string | null, key = "", payload: object = {}) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        apikey: c.service,
      };
      if (!c.service.startsWith("sb_secret_")) headers["Authorization"] = "Bearer " + c.service;
      const r = await http(c.supabase + "/rest/v1/rpc/meta_private_runtime_rpc", {
        method: "POST",
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          p_operation: operation,
          p_owner: owner,
          p_key: key,
          p_payload: payload,
        }),
      });
      if (!r.ok) throw Error(`private runtime unavailable: ${r.status}`);
      try {
        return await r.json();
      } catch {
        throw Error(`private runtime format: ${r.status}`);
      }
    }
    async function graph(path: string, token: string, params: Record<string, string> = {}) {
      const target = new URL(`https://graph.facebook.com/${c.version}/${path}`);
      target.search = new URLSearchParams(params).toString();
      const r = await http(target.toString(), {
        headers: { Authorization: "Bearer " + token },
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });
      const body = await r.json();
      if (!r.ok || body.error) throw Error("Meta access unavailable");
      return body;
    }
    async function accounts(token: string) {
      const result = await graph("me/adaccounts", token, {
        fields: "id,name,currency,account_status",
        limit: "100",
      });
      if (!Array.isArray(result.data)) throw Error("invalid accounts");
      return {
        accounts: result.data
          .filter((a: any) => /^act_\d+$/.test(a.id) && typeof a.name === "string")
          .map((a: any) => ({
            id: a.id,
            name: a.name,
            currency: String(a.currency || ""),
            status: a.account_status,
          })),
        hasMore: !!result.paging?.next,
      };
    }
    let phase = "server_authentication";
    try {
      if (url.pathname === META_PREFIX + "/callback") {
        phase = "meta_authorization";
      }
      if (url.pathname === META_PREFIX + "/callback") {
        if (request.method !== "GET") return reply({ error: "Método no permitido." }, 405);
        const state = url.searchParams.get("state") || "";
        const cookie = request.headers
          .get("cookie")
          ?.split(";")
          .map((v) => v.trim())
          .find((v) => v.startsWith(COOKIE + "="))
          ?.slice(COOKIE.length + 1);
        if (!/^[a-f0-9]{64}$/.test(state) || !cookie)
          return reply(
            { error: "Autorización inválida o vencida. Vuelva a conectar desde Valverde." },
            400,
          );
        phase = "meta_state_storage";
        const pending = await rpc("pending_take", null, state, { browser: cookie });
        const clear = {
          "Set-Cookie": `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=${META_PREFIX}; Max-Age=0`,
        };
        if (!pending || pending.owner !== c.owner || pending.expires <= now())
          return reply({ error: "Autorización inválida o vencida." }, 400, clear);
        if (url.searchParams.has("error"))
          return reply({ error: "Autorización cancelada en Meta." }, 400, clear);
        const code = url.searchParams.get("code");
        if (!code || code.length > 4096)
          return reply({ error: "Falta autorización de Meta." }, 400, clear);
        const exchange = new URL(`https://graph.facebook.com/${c.version}/oauth/access_token`);
        exchange.search = new URLSearchParams({
          client_id: c.appId,
          client_secret: c.secret,
          redirect_uri: c.callback,
          code,
        }).toString();
        phase = "meta_exchange_transport";
        const response = await http(exchange.toString(), {
          redirect: "manual",
          signal: AbortSignal.timeout(15000),
          cache: "no-store",
        });
        phase = `meta_exchange_response_${response.status}`;
        const token = await response.json();
        if (!response.ok || token.error) {
          const code = token.error?.code;
          const subcode = token.error?.error_subcode;
          if (Number.isSafeInteger(code) && code >= 0 && code < 10000000)
            phase =
              `meta_code_exchange_${code}` +
              (Number.isSafeInteger(subcode) && subcode >= 0 && subcode < 10000000
                ? `_${subcode}`
                : "");
          // Classify known provider errors without returning its message or echoed credentials.
          const detail = typeof token.error?.message === "string" ? token.error.message : "";
          if (/client secret|app secret/i.test(detail)) phase = "meta_app_secret";
          else if (/redirect[_ ]uri|redirect url/i.test(detail))
            phase = "meta_redirect_configuration";
          else if (
            /authorization code|verification code|code has been used|code has expired/i.test(detail)
          )
            phase = "meta_authorization_code";
          throw Error("authorization failed");
        }
        phase = "meta_token_response";
        if (typeof token.access_token !== "string") throw Error("missing access token");
        phase = "meta_token_lifetime";
        if (!(Number(token.expires_in) > 0)) throw Error("missing token lifetime");
        phase = "meta_token_validation";
        const check = await graph("debug_token", c.appId + "|" + c.secret, {
          input_token: token.access_token,
        });
        if (
          !check.data?.is_valid ||
          String(check.data.app_id) !== c.appId ||
          !Array.isArray(check.data.scopes) ||
          !check.data.scopes.some((s: string) => s === "ads_read" || s === "ads_management")
        )
          throw Error("invalid grant");
        const limits = [now() + Number(token.expires_in) * 1000];
        for (const t of [check.data.expires_at, check.data.data_access_expires_at])
          if (Number(t) > 0) limits.push(Number(t) * 1000);
        const expires = Math.min(...limits);
        if (expires <= now()) throw Error("expired");
        phase = "meta_account_read";
        await accounts(token.access_token); // Prove access before persisting authorization.
        phase = "meta_encryption";
        const encrypted = (await metaCrypt(token.access_token, pending.owner, c.key)) as Cipher;
        phase = "meta_connection_storage";
        await rpc("connection_put", pending.owner, pending.owner, { encrypted, expires });
        return new Response(null, {
          status: 303,
          headers: {
            ...clear,
            Location: c.origin + "/agente-meta-ads",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          },
        });
      }
      if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);
      if (request.headers.get("origin") !== c.origin)
        return reply({ error: "Origen no permitido." }, 403);
      const auth = request.headers.get("authorization");
      if (!auth?.startsWith("Bearer ")) return reply({ error: "Inicie sesión en Valverde." }, 401);
      let verifiedOwner: string | null;
      if (deps.authenticate) {
        verifiedOwner = await deps.authenticate(auth.slice(7), c);
      } else {
        const { createClient } = await import("@supabase/supabase-js");
        const client = createClient(c.supabase, c.publishable, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: {
            fetch: (input, init) => {
              const headers = new Headers(init?.headers);
              if (
                c.publishable.startsWith("sb_publishable_") &&
                headers.get("Authorization") === "Bearer " + c.publishable
              )
                headers.delete("Authorization");
              headers.set("apikey", c.publishable);
              return http(input, { ...init, headers });
            },
          },
        });
        const { data, error } = await client.auth.getClaims(auth.slice(7));
        verifiedOwner = error ? null : data?.claims?.sub || null;
      }
      if (!verifiedOwner || verifiedOwner !== c.owner)
        return reply({ error: "Inicie sesión con la cuenta propietaria de Valverde." }, 403);
      const user = { id: verifiedOwner };
      phase = "private_runtime";
      await rpc("health", c.owner);
      phase = "connection_operation";
      const action = url.pathname.slice(META_PREFIX.length + 1);
      if (action === "start") {
        const random = () =>
          Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
            n.toString(16).padStart(2, "0"),
          ).join("");
        const state = random(),
          browser = random();
        await rpc("pending_put", user.id, state, {
          owner: user.id,
          browser,
          expires: now() + 600000,
        });
        return reply({ authorization: metaAuthorization(c, state) }, 200, {
          "Set-Cookie": `${COOKIE}=${browser}; HttpOnly; Secure; SameSite=Lax; Path=${META_PREFIX}; Max-Age=600`,
        });
      }
      if (action === "disconnect") {
        await rpc("disconnect", user.id);
        return reply({
          connected: false,
          setupPending: false,
          note: "Acceso eliminado de Valverde. La autorización de Meta se administra también en Integraciones empresariales.",
        });
      }
      const connection: Connection | null = await rpc("connection_get", user.id);
      if (action === "status")
        return reply({
          connected: !!connection,
          setupPending: false,
          expires: connection?.expires || null,
          selected: connection?.selected || null,
          selectedAccounts: selectedMetaAccounts(connection),
          canExecute: false,
        });
      if (!connection)
        return reply({ error: "Conecte Meta o renueve la autorización vencida." }, 409);
      const token = (await metaCrypt(connection.encrypted, user.id, c.key)) as string;
      if (action === "accounts")
        return reply({
          ...(await accounts(token)),
          connected: true,
          verifiedAt: new Date(now()).toISOString(),
        });
      if (action === "select") {
        if (Number(request.headers.get("content-length")) > 2048)
          return reply({ error: "Solicitud demasiado grande." }, 400);
        const raw = await request.text();
        if (raw.length > 2048) return reply({ error: "Solicitud demasiado grande." }, 400);
        const input = JSON.parse(raw);
        const accountIds = input.accountIds ?? [input.accountId];
        if (
          !Array.isArray(accountIds) ||
          !accountIds.length ||
          accountIds.length > 2 ||
          accountIds.some((id) => typeof id !== "string" || !/^act_\d+$/.test(id)) ||
          new Set(accountIds).size !== accountIds.length
        )
          return reply({ error: "Seleccione una o dos cuentas diferentes." }, 400);
        const available = await accounts(token);
        if (accountIds.some((id) => !available.accounts.some((a: any) => a.id === id)))
          return reply({ error: "Cuenta no autorizada." }, 403);
        await rpc("connection_put", user.id, user.id, {
          ...connection,
          selected: accountIds[0],
          selectedAccounts: accountIds,
        });
        return reply({ selected: accountIds[0], selectedAccounts: accountIds, canExecute: false });
      }
      if (action === "insights" || action === "audit") {
        const raw = await request.text();
        if (raw.length > 8192) return reply({ error: "Solicitud demasiado grande." }, 400);
        const input = JSON.parse(raw || "{}");
        const focus =
          typeof input.focus === "string"
            ? input.focus
                .slice(0, 4000)
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
            : "";
        const period = input.period || "last_7d";
        if (!["last_7d", "last_30d"].includes(period))
          return reply({ error: "Período no válido." }, 400);
        const chosen = selectedMetaAccounts(connection);
        if (!chosen.length)
          return reply({ error: "Seleccione primero una o dos cuentas en Conexión." }, 409);
        const authorized = await accounts(token);
        const snapshots = [];
        for (const id of chosen) {
          const account = authorized.accounts.find((a: any) => a.id === id);
          if (!account)
            return reply(
              { error: "Una cuenta seleccionada ya no está autorizada. Revise Conexión." },
              403,
            );
          const result = await graph(id + "/insights", token, {
            fields:
              "campaign_id,campaign_name,account_currency,date_start,date_stop,spend,impressions,reach,clicks,inline_link_clicks,cpc,cpm,ctr,actions,cost_per_action_type",
            level: "campaign",
            date_preset: period,
            use_unified_attribution_setting: "true",
            limit: "50",
          });
          if (!Array.isArray(result.data)) throw Error("invalid insights");
          const normalized = result.data.slice(0, 50).map(normalizeMetaInsight);
          const focused = focus
            ? normalized.filter(
                (r: any) =>
                  (r.name &&
                    focus.includes(
                      r.name
                        .normalize("NFD")
                        .replace(/[\u0300-\u036f]/g, "")
                        .toLowerCase(),
                    )) ||
                  (r.id && focus.includes(r.id)),
              )
            : [];
          const campaignRows = focused.length ? focused : normalized;
          const relevant = new Set(campaignRows.map((r: any) => r.id));
          let configuration: object | undefined;
          if (action === "audit") {
            const reads: [string, string][] = [
              ["campaigns", "id,name,objective,effective_status,daily_budget,lifetime_budget"],
              [
                "adsets",
                "id,name,campaign_id,effective_status,optimization_goal,destination_type,daily_budget,lifetime_budget,attribution_spec,start_time,end_time",
              ],
              [
                "ads",
                "id,name,campaign_id,adset_id,effective_status,creative{id,title,body,call_to_action_type,video_id}",
              ],
            ];
            const sections = await Promise.all(
              reads.map(async ([edge, fields]) => {
                try {
                  const value = await graph(id + "/" + edge, token, { fields, limit: "30" });
                  if (!Array.isArray(value.data)) throw Error("invalid configuration");
                  return [
                    edge,
                    {
                      available: true,
                      rows: value.data
                        .slice(0, 30)
                        .filter((r: any) =>
                          relevant.has(edge === "campaigns" ? r.id : r.campaign_id),
                        )
                        .map(normalizeMetaConfiguration),
                      hasMore: !!value.paging?.next,
                    },
                  ];
                } catch {
                  return [
                    edge,
                    {
                      available: false,
                      rows: [],
                      error: "No se pudo verificar esta configuración. No inferir valores.",
                    },
                  ];
                }
              }),
            );
            configuration = {
              ...Object.fromEntries(sections),
              budgetUnits:
                "Importes originales de Meta en unidades menores de la moneda de la cuenta; verificar el factor de conversión antes de expresar dinero. No son gasto ni saldo.",
              scope:
                "Se buscaron hasta 30 recursos por sección y se incluyeron solo los relacionados con las métricas adjuntas. Las filas ausentes no demuestran que el recurso no exista. Unir por IDs. No se descargó ni vio el contenido multimedia ni los mensajes privados.",
            };
          }
          snapshots.push({
            ...(configuration ? { configuration } : {}),
            accountId: id,
            accountName: account.name.slice(0, 300),
            currency: account.currency,
            campaigns: campaignRows,
            focused: focused.length > 0,
            hasMore: !!result.paging?.next,
          });
        }
        return reply({
          period,
          verifiedAt: new Date(now()).toISOString(),
          accounts: snapshots,
          attribution:
            "Configuración de atribución de cada conjunto de anuncios en Meta. No sumar tipos de acción que puedan representar el mismo evento.",
          canExecute: false,
        });
      }
      if (action === "campaigns") {
        if (!connection.selected || !/^act_\d+$/.test(connection.selected))
          return reply({ error: "Seleccione primero su cuenta publicitaria." }, 409);
        const result = await graph(connection.selected + "/campaigns", token, {
          fields: "id,name,objective,effective_status,daily_budget,lifetime_budget",
          limit: "50",
        });
        return reply({
          accountId: connection.selected,
          campaigns: Array.isArray(result.data)
            ? result.data.map((a: any) => ({
                id: String(a.id),
                name: String(a.name),
                objective: String(a.objective || ""),
                status: String(a.effective_status || ""),
              }))
            : [],
          hasMore: !!result.paging?.next,
          verifiedAt: new Date(now()).toISOString(),
          canExecute: false,
        });
      }
      return reply({ error: "Operación no disponible." }, 404);
    } catch (error) {
      if (phase === "meta_exchange_transport") {
        const message =
          error &&
          typeof error === "object" &&
          "message" in error &&
          typeof error.message === "string"
            ? error.message
            : "";
        const reason = /redirect/i.test(message)
          ? "redirect"
          : /url|input|parse/i.test(message)
            ? "url"
            : /timeout|abort/i.test(message)
              ? "timeout"
              : /invocation|binding/i.test(message)
                ? "binding"
                : /network|fetch|connect/i.test(message)
                  ? "network"
                  : "other";
        phase += "_" + reason;
      }
      const storageCode =
        error instanceof Error
          ? /^private runtime (?:unavailable|format): (\d{3})$/.exec(error.message)?.[1]
          : undefined;
      return reply(
        {
          diagnostic: storageCode ? "private_storage_" + storageCode : phase,
          error: storageCode
            ? "El servidor no pudo acceder al registro privado de la conexión. No vuelvas a pegar la clave de Meta; falta corregir el acceso interno del servidor."
            : "No se pudo completar la conexión con Meta. Revise permisos, configuración y vigencia de la autorización. No se reintentó automáticamente ni se modificaron campañas.",
        },
        502,
      );
    }
  };
}
// OAuth is a page navigation. Render a safe, readable failure instead of a JSON download.
export async function metaCallbackNavigation(
  request: Request,
  response: Response,
): Promise<Response> {
  if (
    request.method !== "GET" ||
    new URL(request.url).pathname !== META_PREFIX + "/callback" ||
    response.status < 400
  )
    return response;
  let diagnostic = "meta_authorization";
  try {
    const body = await response.json();
    if (
      typeof body.diagnostic === "string" &&
      /^(?:meta_[a-z_]+(?:_\d{1,7}){0,2}|private_storage_\d{3})$/.test(body.diagnostic)
    )
      diagnostic = body.diagnostic;
  } catch {
    /* Never display upstream data or credentials. */
  }
  return new Response(
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conexión a Meta pendiente</title><body><main><h1>No se completó la conexión a Meta</h1><p>La autorización no quedó guardada en Valverde. No se modificaron campañas.</p><p>Código de comprobación: <strong>${diagnostic}</strong> · revisión 5</p><p><a href="/agente-meta-ads">Volver al agente y conectar de nuevo</a></p></main></body></html>`,
    {
      status: response.status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        "Set-Cookie": `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=${META_PREFIX}; Max-Age=0`,
      },
    },
  );
}
export const handleMetaRequest = async (request: Request) =>
  metaCallbackNavigation(request, await createMetaHandler({ env: process.env })(request));

export function selectedMetaAccounts(
  connection: { selected?: string; selectedAccounts?: string[] } | null,
): string[] {
  const ids = connection?.selectedAccounts || (connection?.selected ? [connection.selected] : []);
  return Array.isArray(ids)
    ? [...new Set(ids.filter((id) => typeof id === "string" && /^act_\d+$/.test(id)))].slice(0, 2)
    : [];
}
export function normalizeMetaInsight(row: Record<string, unknown>) {
  const number = (value: unknown): number | null => {
    if (
      (typeof value !== "string" && typeof value !== "number") ||
      value === "" ||
      (typeof value === "string" && !value.trim())
    )
      return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 1e15 ? n : null;
  };
  const actions = (value: unknown) =>
    Array.isArray(value)
      ? value
          .slice(0, 40)
          .flatMap((item) =>
            item &&
            typeof item.action_type === "string" &&
            /^[a-zA-Z0-9_.:-]{1,120}$/.test(item.action_type)
              ? [{ type: item.action_type, value: number(item.value) }]
              : [],
          )
      : [];
  const date = (value: unknown) =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  return {
    id:
      typeof row["campaign_id"] === "string" && /^\d+$/.test(row["campaign_id"])
        ? row["campaign_id"]
        : null,
    name:
      typeof row["campaign_name"] === "string"
        ? row["campaign_name"].slice(0, 300)
        : "Campaña sin nombre",
    currency:
      typeof row["account_currency"] === "string" && /^[A-Z]{3}$/.test(row["account_currency"])
        ? row["account_currency"]
        : null,
    since: date(row["date_start"]),
    until: date(row["date_stop"]),
    spend: number(row["spend"]),
    impressions: number(row["impressions"]),
    reach: number(row["reach"]),
    clicks: number(row["clicks"]),
    linkClicks: number(row["inline_link_clicks"]),
    cpc: number(row["cpc"]),
    cpm: number(row["cpm"]),
    ctr: number(row["ctr"]),
    actions: actions(row["actions"]),
    costPerAction: actions(row["cost_per_action_type"]),
  };
}

// Explicit allowlist: never forward targeting, phone numbers, tokens, URLs or arbitrary upstream fields.
export function normalizeMetaConfiguration(row: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const key of [
    "id",
    "campaign_id",
    "adset_id",
    "name",
    "objective",
    "effective_status",
    "optimization_goal",
    "destination_type",
    "start_time",
    "end_time",
  ])
    if (typeof row[key] === "string")
      result[key] = (row[key] as string).slice(0, key === "name" ? 300 : 100);
  for (const key of ["daily_budget", "lifetime_budget"])
    result[key] =
      typeof row[key] === "string" && /^\d{1,16}$/.test(row[key] as string) ? row[key] : null;
  result["attribution_spec"] = Array.isArray(row["attribution_spec"])
    ? row["attribution_spec"].slice(0, 8).map((item) => ({
        event_type: typeof item?.event_type === "string" ? item.event_type.slice(0, 80) : null,
        window_days:
          Number.isInteger(item?.window_days) && item.window_days >= 0 && item.window_days <= 365
            ? item.window_days
            : null,
      }))
    : null;
  if (row["creative"] && typeof row["creative"] === "object") {
    const creative = row["creative"] as Record<string, unknown>;
    result["creative"] = Object.fromEntries(
      ["id", "title", "body", "call_to_action_type", "video_id"].map((key) => [
        key,
        typeof creative[key] === "string"
          ? creative[key].slice(0, key === "body" ? 1200 : 300)
          : null,
      ]),
    );
  }
  return result;
}
