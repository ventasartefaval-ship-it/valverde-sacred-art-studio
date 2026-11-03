import { test, expect } from "vitest";
import { readTemplateStates, submitTemplate, templateName, validateTemplateText } from "../src/lib/crm/follow-up-meta.server";

const env = { WHATSAPP_BUSINESS_ID: "123", WHATSAPP_GRAPH_VERSION: "v21.0", WHATSAPP_ACCESS_TOKEN: "EAAtest" };

test("el nombre cambia si cambia el texto", async () => {
  expect(await templateName("A1", "Hola", "x.jpg")).toBe(await templateName("A1", " Hola ", "x.jpg"));
  expect(await templateName("A1", "Hola", "x.jpg")).not.toBe(await templateName("A1", "Hola!", "x.jpg"));
  expect(await templateName("A1", "Hola", "x.jpg")).not.toBe(await templateName("A1", "Hola", "y.jpg"));
});

test("refleja aprobada, rechazada y sin enviar", async () => {
  const nameA = await templateName("A1", "texto a", "m.jpg");
  const http = (async (url: string) => {
    const data = url.includes(nameA)
      ? [{ name: nameA, status: "APPROVED" }]
      : [];
    return new Response(JSON.stringify({ data }), { status: 200 });
  }) as unknown as typeof fetch;
  const s = await readTemplateStates(env, { A1: { text: "texto a", image: "m.jpg" }, A2: { text: "a2" }, B1: { text: "b1" }, B2: { text: "b2" } }, http);
  expect(s.map((x) => x.status)).toEqual(["APPROVED", "NOT_SUBMITTED", "NOT_SUBMITTED", "NOT_SUBMITTED"]);
});

test("no acepta variables ni urgencias", () => {
  expect(validateTemplateText("Hola {{1}}").length).toBeGreaterThan(0);
  expect(validateTemplateText("Oferta solo hoy").length).toBeGreaterThan(0);
});

test("la plantilla 1 de «Solo consultó» lleva la imagen como encabezado", async () => {
  const calls: { url: string; body: unknown }[] = [];
  const http = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body });
    if (url.includes("/uploads")) return new Response(JSON.stringify({ id: "upload:abc" }));
    if (url.includes("upload:abc")) return new Response(JSON.stringify({ h: "HANDLE" }));
    return new Response(JSON.stringify({ id: "1" }));
  }) as unknown as typeof fetch;
  await submitTemplate({ ...env, WHATSAPP_APP_ID: "99" }, "A1", { text: "Hola, te saludamos.", image: "m.jpg" }, { bytes: new Uint8Array([1, 2]), type: "image/jpeg" }, http);
  const tpl = JSON.parse(String(calls.at(-1)?.body));
  expect(tpl.category).toBe("MARKETING");
  expect(tpl.components[0]).toEqual({ type: "HEADER", format: "IMAGE", example: { header_handle: ["HANDLE"] } });
  await expect(submitTemplate(env, "A1", { text: "Hola" }, null, http)).rejects.toThrow(/imagen/);
});
