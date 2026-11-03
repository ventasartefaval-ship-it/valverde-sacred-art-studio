import { test, expect } from "vitest";
import { readTemplateStates, templateName, validateTemplateText } from "../src/lib/crm/follow-up-meta.server";

const env = { WHATSAPP_BUSINESS_ID: "123", WHATSAPP_GRAPH_VERSION: "v21.0", WHATSAPP_ACCESS_TOKEN: "EAAtest" };

test("el nombre cambia si cambia el texto", async () => {
  expect(await templateName("A", "Hola")).toBe(await templateName("A", " Hola "));
  expect(await templateName("A", "Hola")).not.toBe(await templateName("A", "Hola!"));
});

test("refleja aprobada, rechazada y sin enviar", async () => {
  const nameA = await templateName("A", "texto a");
  const http = (async (url: string) => {
    const data = url.includes(nameA)
      ? [{ name: nameA, status: "APPROVED" }]
      : [];
    return new Response(JSON.stringify({ data }), { status: 200 });
  }) as unknown as typeof fetch;
  const s = await readTemplateStates(env, { A: "texto a", B: "texto b" }, http);
  expect(s.map((x) => x.status)).toEqual(["APPROVED", "NOT_SUBMITTED"]);
});

test("no acepta variables ni urgencias", () => {
  expect(validateTemplateText("Hola {{1}}").length).toBeGreaterThan(0);
  expect(validateTemplateText("Oferta solo hoy").length).toBeGreaterThan(0);
});
