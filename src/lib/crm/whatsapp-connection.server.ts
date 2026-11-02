type Env = Record<string, string | undefined>;
export type WhatsAppConnection = {
  revision: "transport-manual-2";
  status:
    | "configuration_missing"
    | "access_denied"
    | "api_not_enabled"
    | "subscription_missing"
    | "ready"
    | "check_failed";
  message: string;
  receiveEnabled: boolean;
  sendEnabled: boolean;
  initialReview: boolean;
};
type Config = { phone: string; business: string; app: string; base: string; token: string };
function config(env: Env): Config | null {
  const phone = env["WHATSAPP_PHONE_NUMBER_ID"] ?? "",
    business = env["WHATSAPP_BUSINESS_ID"] ?? "",
    app = env["WHATSAPP_APP_ID"] ?? "",
    version = env["WHATSAPP_GRAPH_VERSION"] ?? "",
    token = env["WHATSAPP_ACCESS_TOKEN"]?.trim() ?? "";
  if (
    ![phone, business, app].every((x) => /^\d{1,30}$/.test(x)) ||
    !/^v\d{1,3}\.0$/.test(version) ||
    !token
  )
    return null;
  return { phone, business, app, base: `https://graph.facebook.com/${version}/`, token };
}
async function graph(c: Config, path: string, http: typeof fetch, method: "GET" | "POST" = "GET") {
  const response = await http.call(globalThis, c.base + path, {
    method,
    headers: { Authorization: "Bearer " + c.token },
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  // Never return provider payloads or exception text: these can contain credentials.
  const body = await response.json().catch(() => null);
  return { ok: response.ok, body };
}
export async function inspectWhatsAppConnection(
  env: Env,
  http: typeof fetch = fetch,
): Promise<WhatsAppConnection> {
  const flags = {
    receiveEnabled: env["WHATSAPP_RECEIVE_ENABLED"] === "true",
    sendEnabled: env["WHATSAPP_SEND_ENABLED"] === "true",
    initialReview: env["WHATSAPP_INITIAL_REVIEW_ENABLED"] !== "false",
  };
  const result = (status: WhatsAppConnection["status"], message: string): WhatsAppConnection => ({
    revision: "transport-manual-2",
    status,
    message,
    ...flags,
  });
  const c = config(env);
  if (!c)
    return result("configuration_missing", "Falta completar la configuración privada de WhatsApp.");
  if (!/^E[A-Za-z0-9_-]{30,4095}$/.test(c.token))
    return result(
      "access_denied",
      "La clave de acceso guardada no tiene el formato de un identificador de Meta. Hay que volver a copiar el identificador de acceso completo al campo privado, sin títulos ni texto adicional.",
    );
  try {
    const number = await graph(c, c.phone + "?fields=id,platform_type,is_on_biz_app", http);
    if (!number.ok)
      return result(
        "access_denied",
        "Meta todavía no permite que esta clave acceda al número del taller. Revisa su vigencia y los permisos del usuario del sistema.",
      );
    if (number.body?.id !== c.phone)
      return result(
        "check_failed",
        "Meta no confirmó el número configurado. La automatización sigue sin verificarse.",
      );
    if (number.body?.platform_type !== "CLOUD_API")
      return result(
        "api_not_enabled",
        "El número todavía no está confirmado en la API de WhatsApp. Hace falta completar su conexión conservando WhatsApp Business en el celular.",
      );
    const account = await graph(c, c.business + "/phone_numbers?fields=id&limit=100", http);
    if (
      !account.ok ||
      !Array.isArray(account.body?.data) ||
      !account.body.data.some((x: { id?: unknown }) => x.id === c.phone)
    )
      return result(
        "access_denied",
        "La clave no confirmó que el número pertenezca a la cuenta de WhatsApp configurada.",
      );
    const apps = await graph(c, c.business + "/subscribed_apps", http);
    if (!apps.ok || !Array.isArray(apps.body?.data))
      return result(
        "access_denied",
        "Meta no permitió comprobar la suscripción del agente a esta cuenta de WhatsApp.",
      );
    if (
      !apps.body.data.some(
        (x: { id?: unknown; whatsapp_business_api_data?: { id?: unknown } }) =>
          (x.whatsapp_business_api_data?.id ?? x.id) === c.app,
      )
    )
      return result(
        "subscription_missing",
        "El número está autorizado para la API. Falta enlazar la cuenta al agente de Valverde.",
      );
    return result(
      "ready",
      "Meta confirmó el número y la suscripción del agente. Falta comprobar una consulta real del anuncio en esta bandeja.",
    );
  } catch (error) {
    const detail =
      error && typeof error === "object" ? (error as { name?: unknown; message?: unknown }) : {};
    const name = typeof detail.name === "string" ? detail.name : "";
    const message = typeof detail.message === "string" ? detail.message : "";
    if (name === "AbortError" || name === "TimeoutError")
      return result(
        "check_failed",
        "Meta no respondió dentro del tiempo de comprobación. No se enviaron mensajes.",
      );
    if (/ByteString|invalid header|Headers.*invalid/i.test(message))
      return result(
        "access_denied",
        "La clave guardada contiene caracteres que impiden autenticar con Meta. Hay que volver a copiar el identificador de acceso completo al campo privado.",
      );
    if (/Illegal invocation|illegal receiver|bound to context/i.test(message))
      return result(
        "check_failed",
        "El servidor no pudo iniciar la consulta a Meta. Hace falta ajustar la conexión del servidor; no se enviaron mensajes.",
      );
    if (/Invalid redirect value|unsupported redirect/i.test(message))
      return result(
        "check_failed",
        "La versión del servidor aún no admite la configuración de red actual. Hace falta completar su publicación; no se enviaron mensajes.",
      );
    return result(
      "check_failed",
      "El servidor no pudo completar la conexión segura con Meta. No se enviaron mensajes; vuelve a comprobar el estado.",
    );
  }
}
export async function connectWhatsAppAccount(
  env: Env,
  http: typeof fetch = fetch,
): Promise<WhatsAppConnection> {
  const before = await inspectWhatsAppConnection(env, http);
  if (before.status !== "subscription_missing") return before;
  const c = config(env)!;
  try {
    // Configuration only, never /messages. Verify before retrying after an uncertain result.
    await graph(c, c.business + "/subscribed_apps", http, "POST");
  } catch {
    /* Read the resulting state; never repeat an ambiguous write here. */
  }
  return inspectWhatsAppConnection(env, http);
}
