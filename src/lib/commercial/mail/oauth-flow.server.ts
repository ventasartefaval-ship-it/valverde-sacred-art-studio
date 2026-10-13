import {
  encryptToken,
  decryptToken,
  exchangeCode,
  authorizationUrl,
  findInstitutionalAccount,
  revokeRefreshToken,
} from "./zoho.server";
import { campaignAgent } from "./campaign-agent.server";
import { campaignAuthorizationUrl, CampaignError } from "./campaigns.server";

export const OAUTH_PREFIX = "/api/commercial-mail/zoho";
const COOKIE = "valverde_zoho_state";
const TTL = 10 * 60 * 1000;
type Pending = { owner: string; browser: string; expires: number; campaigns?: boolean };
type Connection = {
  accountId: string;
  encrypted: Awaited<ReturnType<typeof encryptToken>>;
  expires: number;
};
interface Dependencies {
  authenticate(request: Request): Promise<string | null>;
  authorize(state: string): string;
  exchange(code: string): Promise<{ accessToken: string; refreshToken: string }>;
  account(token: string): Promise<string>;
  encrypt(token: string, owner: string): Promise<Connection["encrypted"]>;
  revoke(token: string): Promise<void>;
  decrypt(token: Connection["encrypted"], owner: string): Promise<string>;
  now(): number;
  campaignAuthorization?(state: string): string;
  campaigns?: Pick<typeof campaignAgent, "connect" | "handle">;
}
// Almacenamiento efímero para pruebas en un único proceso local. No es persistencia de producción.
export function createOAuthHandler(deps: Dependencies) {
  const pending = new Map<string, Pending>();
  const connections = new Map<string, Connection>();
  function reply(data: object, status = 200, extra: Record<string, string> = {}) {
    return Response.json(data, {
      status,
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...extra },
    });
  }
  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // Solo se habilita explícitamente y en loopback, incluso si estos archivos se publican accidentalmente.
    if (
      process.env["ZOHO_LOCAL_TEST_ENABLED"] !== "true" ||
      !["localhost", "127.0.0.1"].includes(url.hostname)
    )
      return reply({ error: "Conexión Zoho local deshabilitada." }, 503);
    const callback = process.env["ZOHO_REDIRECT_URI"];
    if (!callback || callback !== `${url.origin}${OAUTH_PREFIX}/callback`)
      return reply({ error: "Configure la dirección de retorno local exacta." }, 503);
    for (const [key, value] of pending) if (value.expires <= deps.now()) pending.delete(key);
    for (const [key, value] of connections)
      if (value.expires <= deps.now()) connections.delete(key);
    let failureMessage =
      "No se pudo conectar Zoho. Revise la configuración y vuelva a iniciar la autorización.";
    try {
      if (url.pathname === `${OAUTH_PREFIX}/callback`) {
        if (request.method !== "GET") return reply({ error: "Método no permitido." }, 405);
        const state = url.searchParams.get("state") || "";
        const cookie = request.headers
          .get("cookie")
          ?.split(";")
          .map((v) => v.trim())
          .find((v) => v.startsWith(`${COOKIE}=`))
          ?.slice(COOKIE.length + 1);
        const value = pending.get(state);
        if (!value || !cookie || value.browser !== cookie)
          return reply(
            { error: "Autorización inválida o vencida. Inicie de nuevo desde Gestión comercial." },
            400,
          );
        pending.delete(state); // Consumo atómico antes de cualquier solicitud externa.
        const clearCookie = `${COOKIE}=; HttpOnly; SameSite=Lax; Path=${OAUTH_PREFIX}; Max-Age=0`;
        if (url.searchParams.has("error"))
          return reply({ error: "Autorización cancelada en Zoho." }, 400, {
            "Set-Cookie": clearCookie,
          });
        const code = url.searchParams.get("code");
        if (!code || code.length > 2048)
          return reply({ error: "Falta el código de autorización." }, 400, {
            "Set-Cookie": clearCookie,
          });
        failureMessage =
          "Zoho no completó el intercambio de autorización. Vuelva a Gestión comercial e inicie una nueva autorización; no recargue esta página.";
        const tokens = await deps.exchange(code);
        failureMessage =
          "No se pudo verificar el buzón principal info@valverdesacrum.online. Compruebe la cuenta elegida y su acceso a la API de Zoho Mail.";
        let accountId: string;
        try {
          accountId = await deps.account(tokens.accessToken);
        } catch {
          await deps.revoke(tokens.refreshToken).catch(() => undefined);
          throw new Error("Cuenta no autorizada.");
        }
        failureMessage =
          "No se pudo guardar la conexión local de forma segura. Revise la configuración de cifrado del servidor.";
        if (value.campaigns) {
          failureMessage =
            "No se pudo conectar Zoho Campaigns. Compruebe el acceso de esta cuenta a Campaigns y vuelva a autorizar desde el Manager.";
          try {
            if (!deps.campaigns) throw new Error("Agente no disponible.");
            await deps.campaigns.connect(value.owner, tokens);
          } catch {
            await deps.revoke(tokens.refreshToken).catch(() => undefined);
            throw new Error("Conexión Campaigns no disponible.");
          }
        } else {
          connections.set(value.owner, {
            accountId,
            encrypted: await deps.encrypt(tokens.refreshToken, value.owner),
            expires: deps.now() + 60 * 60 * 1000,
          });
        }
        return new Response(null, {
          status: 303,
          headers: {
            Location: value.campaigns
              ? "/gestion-comercial?campaigns=connected"
              : "/gestion-comercial?zoho=connected",
            "Set-Cookie": clearCookie,
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          },
        });
      }
      const campaignAction = url.pathname.startsWith(`${OAUTH_PREFIX}/campaigns/`)
        ? url.pathname.slice(`${OAUTH_PREFIX}/campaigns/`.length)
        : "";
      const campaignRoute =
        !!deps.campaigns &&
        ["start", "status", "disconnect", "list", "prepare", "send"].includes(campaignAction);
      if (
        !campaignRoute &&
        ![`${OAUTH_PREFIX}/start`, `${OAUTH_PREFIX}/status`, `${OAUTH_PREFIX}/disconnect`].includes(
          url.pathname,
        )
      )
        return reply({ error: "Ruta no disponible. Los envíos están bloqueados." }, 404);
      if (request.method !== "POST" || request.headers.get("origin") !== url.origin)
        return reply({ error: "Solicitud no autorizada." }, 403);
      const owner = await deps.authenticate(request);
      if (!owner) return reply({ error: "Inicie sesión en Valverde Sacrum Manager." }, 401);
      if (campaignRoute && campaignAction !== "start") {
        let body: Record<string, unknown> = {};
        if (["prepare", "send"].includes(campaignAction)) {
          const raw = await request.text();
          if (raw.length > 8192) return reply({ error: "Solicitud demasiado grande." }, 413);
          try {
            const value = JSON.parse(raw);
            if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
            body = value;
          } catch {
            return reply({ error: "Solicitud no válida." }, 400);
          }
        }
        try {
          return reply(await deps.campaigns!.handle(owner, campaignAction, body));
        } catch (error) {
          return reply(
            {
              error:
                error instanceof CampaignError
                  ? error.message
                  : "No se pudo completar la operación del agente. Consulte Zoho antes de repetir un envío.",
            },
            409,
          );
        }
      }
      if (url.pathname.endsWith("/status"))
        return reply({
          connected: connections.has(owner),
          email: connections.has(owner) ? "info@valverdesacrum.online" : null,
          localOnly: true,
        });
      if (url.pathname.endsWith("/disconnect")) {
        const connection = connections.get(owner);
        if (connection) await deps.revoke(await deps.decrypt(connection.encrypted, owner));
        connections.delete(owner);
        for (const [key, value] of pending) if (value.owner === owner) pending.delete(key);
        return reply({ connected: false });
      }
      if (pending.size >= 100)
        return reply({ error: "Demasiadas autorizaciones pendientes. Intente más tarde." }, 429);
      const state = crypto.randomUUID() + crypto.randomUUID();
      const browser = crypto.randomUUID();
      const authorization = campaignRoute
        ? deps.campaignAuthorization!(state)
        : deps.authorize(state);
      pending.set(state, { owner, browser, expires: deps.now() + TTL, campaigns: campaignRoute });
      return reply({ authorization }, 200, {
        "Set-Cookie": `${COOKIE}=${browser}; HttpOnly; SameSite=Lax; Path=${OAUTH_PREFIX}; Max-Age=600${url.protocol === "https:" ? "; Secure" : ""}`,
      });
    } catch {
      // No registrar URLs, códigos, tokens ni respuestas del proveedor.
      return reply({ error: failureMessage }, 502);
    }
  };
}
const handler = createOAuthHandler({
  async authenticate(request) {
    const auth = request.headers.get("authorization");
    if (!auth?.startsWith("Bearer ")) return null;
    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
    const key =
      process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) return null;
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser(auth.slice(7));
    return error ? null : data.user?.id || null;
  },
  authorize: authorizationUrl,
  exchange: exchangeCode,
  account: findInstitutionalAccount,
  encrypt: encryptToken,
  decrypt: decryptToken,
  revoke: revokeRefreshToken,
  now: Date.now,
  campaigns: campaignAgent,
  campaignAuthorization: campaignAuthorizationUrl,
});
export const handleZohoRequest = handler;
