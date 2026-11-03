/**
 * Plantillas oficiales de Meta para el seguimiento automático.
 * Solo consulta estado y envía plantillas a revisión. Nunca envía mensajes a clientes.
 */
import { followUpTextProblems } from "./follow-up-templates";

type Env = Record<string, string | undefined>;
/** A1/A2 = «Solo consultó/no respondió» 1.º y 2.º; B1/B2 = «Interesado» 1.º y 2.º. */
export const TEMPLATE_KINDS = ["A1", "A2", "B1", "B2"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];
export type MetaTemplateState = {
  kind: TemplateKind;
  name: string;
  status: "APPROVED" | "PENDING" | "REJECTED" | "NOT_SUBMITTED" | "OTHER";
  detail: string;
};
export type TemplateInput = { text: string; image?: string | undefined };

function config(env: Env) {
  const business = env["WHATSAPP_BUSINESS_ID"] ?? "",
    app = env["WHATSAPP_APP_ID"] ?? "",
    version = env["WHATSAPP_GRAPH_VERSION"] ?? "",
    token = env["WHATSAPP_ACCESS_TOKEN"]?.trim() ?? "";
  if (!/^\d{1,30}$/.test(business) || !/^v\d{1,3}\.0$/.test(version) || !token)
    throw new Error("Falta completar la configuración privada de WhatsApp.");
  const graph = `https://graph.facebook.com/${version}/`;
  return { graph, app, base: `${graph}${business}/message_templates`, token };
}

/** Nombre estable derivado del texto (y la imagen): si cambian, es otra plantilla para Meta. */
export async function templateName(kind: TemplateKind, text: string, image = "") {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text.trim() + "|" + image));
  const hex = [...new Uint8Array(digest)].slice(0, 4).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `valverde_seguimiento_${kind.toLowerCase()}_${hex}`;
}

export function validateTemplateText(text: string) {
  const problems = followUpTextProblems(text);
  if (/\{\{/.test(text)) problems.push("El texto no debe tener variables.");
  return problems;
}

export async function readTemplateStates(
  env: Env,
  inputs: Record<TemplateKind, TemplateInput>,
  http: typeof fetch = fetch,
): Promise<MetaTemplateState[]> {
  const c = config(env);
  const out: MetaTemplateState[] = [];
  for (const kind of TEMPLATE_KINDS) {
    const name = await templateName(kind, inputs[kind].text, inputs[kind].image ?? "");
    const url = `${c.base}?name=${name}&fields=name,status,rejected_reason,language&limit=10`;
    const r = await http.call(globalThis, url, {
      headers: { Authorization: "Bearer " + c.token },
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    // No se devuelven cuerpos de Meta: pueden contener datos sensibles.
    if (!r.ok) throw new Error(`Meta no permitió leer las plantillas (código ${r.status}).`);
    const body = (await r.json().catch(() => null)) as {
      data?: { name: string; status: string; rejected_reason?: string }[];
    } | null;
    const t = body?.data?.find((x) => x.name === name);
    const raw = t?.status ?? "";
    const status: MetaTemplateState["status"] = !t
      ? "NOT_SUBMITTED"
      : raw === "APPROVED" || raw === "PENDING" || raw === "REJECTED"
        ? raw
        : "OTHER";
    const reason = t?.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : "";
    out.push({ kind, name, status, detail: status === "OTHER" ? raw : reason });
  }
  return out;
}

/** Sube la imagen de ejemplo a Meta (subida reanudable) y devuelve el identificador para la plantilla. */
async function uploadExample(c: ReturnType<typeof config>, bytes: Uint8Array, type: string, http: typeof fetch) {
  if (!/^\d{1,30}$/.test(c.app)) throw new Error("Falta el identificador de la app de Meta.");
  const start = await http.call(
    globalThis,
    `${c.graph}${c.app}/uploads?file_length=${bytes.byteLength}&file_type=${encodeURIComponent(type)}&file_name=medallon`,
    { method: "POST", headers: { Authorization: "Bearer " + c.token }, signal: AbortSignal.timeout(10000) },
  );
  const session = (await start.json().catch(() => null)) as { id?: string } | null;
  if (!start.ok || !session?.id?.startsWith("upload:")) throw new Error(`Meta no aceptó la imagen (código ${start.status}).`);
  const put = await http.call(globalThis, `${c.graph}${session.id}`, {
    method: "POST",
    headers: { Authorization: "OAuth " + c.token, file_offset: "0" },
    body: bytes as unknown as BodyInit,
    signal: AbortSignal.timeout(20000),
  });
  const done = (await put.json().catch(() => null)) as { h?: string } | null;
  if (!put.ok || !done?.h) throw new Error(`Meta no aceptó la imagen (código ${put.status}).`);
  return done.h;
}

export async function submitTemplate(
  env: Env,
  kind: TemplateKind,
  input: TemplateInput,
  image: { bytes: Uint8Array; type: string } | null,
  http: typeof fetch = fetch,
) {
  const problems = validateTemplateText(input.text);
  if (problems.length) throw new Error(problems.join(" "));
  if (kind === "A1" && !image) throw new Error("Primero sube la imagen del medallón.");
  const c = config(env);
  const name = await templateName(kind, input.text, input.image ?? "");
  const components: unknown[] = [];
  if (kind === "A1" && image) {
    const handle = await uploadExample(c, image.bytes, image.type, http);
    components.push({ type: "HEADER", format: "IMAGE", example: { header_handle: [handle] } });
  }
  components.push({ type: "BODY", text: input.text.trim() });
  const r = await http.call(globalThis, c.base, {
    method: "POST",
    headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" },
    body: JSON.stringify({ name, language: "es", category: "MARKETING", components }),
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    const body = (await r.json().catch(() => null)) as { error?: { error_user_msg?: string; code?: number } } | null;
    const msg = body?.error?.error_user_msg ?? "";
    throw new Error(
      `Meta no aceptó la plantilla (código ${r.status}${body?.error?.code ? "/" + body.error.code : ""}). ${msg}`.trim(),
    );
  }
  return { name };
}
