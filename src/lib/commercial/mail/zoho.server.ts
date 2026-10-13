// Adaptador de solo lectura; nunca importar desde código del navegador.
const REGIONS = {
  us: ["https://accounts.zoho.com", "https://mail.zoho.com"],
  eu: ["https://accounts.zoho.eu", "https://mail.zoho.eu"],
  in: ["https://accounts.zoho.in", "https://mail.zoho.in"],
  au: ["https://accounts.zoho.com.au", "https://mail.zoho.com.au"],
  jp: ["https://accounts.zoho.jp", "https://mail.zoho.jp"],
  ca: ["https://accounts.zohocloud.ca", "https://mail.zohocloud.ca"],
} as const;
export const READ_SCOPES = "ZohoMail.accounts.READ,ZohoMail.messages.READ";
function config() {
  const region = process.env["ZOHO_REGION"] as keyof typeof REGIONS;
  if (!REGIONS[region]) throw new Error("Configure una región Zoho admitida.");
  const clientId = process.env["ZOHO_CLIENT_ID"];
  const secret = process.env["ZOHO_CLIENT_SECRET"];
  const redirect = process.env["ZOHO_REDIRECT_URI"];
  if (!clientId || !secret || !redirect) throw new Error("Falta configuración OAuth del servidor.");
  const url = new URL(redirect);
  if (
    url.protocol !== "https:" &&
    !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))
  )
    throw new Error("Callback OAuth no seguro.");
  return { clientId, secret, redirect, accounts: REGIONS[region][0], mail: REGIONS[region][1] };
}
export function authorizationUrl(state: string, scopes = READ_SCOPES) {
  if (state.length < 32) throw new Error("Estado OAuth insuficiente.");
  const c = config();
  const url = new URL("/oauth/v2/auth", c.accounts);
  url.search = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirect,
    response_type: "code",
    scope: scopes,
    access_type: "offline",
    // La prueba pierde sus tokens al caducar/reiniciar. Zoho necesita un nuevo
    // consentimiento para devolver refresh_token cuando ya hubo autorización.
    prompt: "consent",
    state,
  }).toString();
  return url.toString();
}
// El futuro callback debe comprobar y consumir state ligado al usuario ANTES de llamar aquí.
export async function exchangeCode(code: string) {
  const c = config();
  const response = await fetch(`${c.accounts}/oauth/v2/token`, {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams({
      code,
      client_id: c.clientId,
      client_secret: c.secret,
      redirect_uri: c.redirect,
      grant_type: "authorization_code",
    }),
  });
  const result = await response.json();
  if (!response.ok || result.error || !result.access_token || !result.refresh_token)
    throw new Error("No se pudo autorizar Zoho.");
  return { accessToken: String(result.access_token), refreshToken: String(result.refresh_token) };
}
export async function listMessages(accessToken: string, accountId: string) {
  if (!/^\d+$/.test(accountId)) throw new Error("Cuenta Zoho no válida.");
  const c = config();
  const response = await fetch(
    `${c.mail}/api/accounts/${accountId}/messages/view?limit=50&includesent=false`,
    {
      redirect: "error",
      headers: { Authorization: `Zoho-oauthtoken ${accessToken}` },
    },
  );
  if (!response.ok) throw new Error("No se pudo consultar Zoho.");
  return response.json() as Promise<unknown>;
}
export function sendMail(): never {
  throw new Error("Envíos Zoho deshabilitados durante las pruebas.");
}
export async function refreshAccessToken(refreshToken: string) {
  const c = config();
  const response = await fetch(`${c.accounts}/oauth/v2/token`, {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: c.clientId,
      client_secret: c.secret,
      grant_type: "refresh_token",
    }),
  });
  const result = await response.json();
  if (!response.ok || result.error || !result.access_token)
    throw new Error("No se pudo renovar la autorización Zoho.");
  return String(result.access_token);
}
// AES-GCM con contexto del propietario: nunca devolver estos valores al cliente.
async function encryptionKey() {
  const encoded = process.env["ZOHO_TOKEN_ENCRYPTION_KEY"];
  if (!encoded || !/^[0-9a-f]{64}$/i.test(encoded))
    throw new Error("Configure una clave de cifrado de 32 bytes en hexadecimal.");
  const bytes = Uint8Array.from(encoded.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptToken(token: string, ownerId: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(ownerId) },
    await encryptionKey(),
    new TextEncoder().encode(token),
  );
  return { iv: Array.from(iv), ciphertext: Array.from(new Uint8Array(ciphertext)) };
}
export async function decryptToken(value: { iv: number[]; ciphertext: number[] }, ownerId: string) {
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(value.iv),
      additionalData: new TextEncoder().encode(ownerId),
    },
    await encryptionKey(),
    new Uint8Array(value.ciphertext),
  );
  return new TextDecoder().decode(plaintext);
}

export async function findInstitutionalAccount(accessToken: string): Promise<string> {
  const c = config();
  const response = await fetch(`${c.mail}/api/accounts`, {
    redirect: "error",
    headers: { Authorization: `Zoho-oauthtoken ${accessToken}` },
  });
  const result = await response.json();
  if (!response.ok || result.status?.code !== 200 || !Array.isArray(result.data))
    throw new Error("No se pudo verificar el buzón.");
  const matches = result.data.filter(
    (account: {
      primaryEmailAddress?: string;
      accountId?: string;
      enabled?: boolean;
      type?: string;
    }) =>
      account.primaryEmailAddress?.toLowerCase() === "info@valverdesacrum.online" &&
      account.enabled === true &&
      account.type === "ZOHO_ACCOUNT" &&
      /^\d+$/.test(String(account.accountId)),
  );
  if (matches.length !== 1)
    throw new Error(
      "Debe autorizar el buzón principal info@valverdesacrum.online; los alias y grupos requieren revisión.",
    );
  return String(matches[0].accountId);
}
export async function revokeRefreshToken(token: string) {
  const c = config();
  const response = await fetch(`${c.accounts}/oauth/v2/token/revoke`, {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams({ token }),
  });
  if (!response.ok) throw new Error("No se pudo revocar la autorización.");
}
