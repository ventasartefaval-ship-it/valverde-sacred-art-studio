export type OfficialKnowledge = {
  checkedAt: string;
  documents: { title: string; url: string; scope: string; text: string }[];
  unavailable: { title: string; url: string; reason: string }[];
};
// Fixed public URLs only. No user URLs, authentication, cookies, recursive crawling or redirects.
const CATALOG = [
  {
    title: "Meta Blueprint: captación y calificación de leads",
    url: "https://www.facebookblueprint.com/student/path/253057-lead-gen-course",
    scope: "Descripción y temario públicos; no demuestra acceso a las lecciones ni certificación.",
    marker: "Generate leads across Meta technologies",
  },
  {
    title: "Meta Blueprint: diseño de pruebas A/B y estudios",
    url: "https://www.facebookblueprint.com/student/path/219763-ab-test-conversion-brand-lift-course",
    scope: "Descripción y temario públicos; no demuestra acceso a las lecciones ni certificación.",
    marker: "Designing A/B tests",
  },
  {
    title: "Meta: documentación de resultados publicitarios",
    url: "https://developers.facebook.com/docs/marketing-api/insights/",
    scope: "Documentación técnica; no es evidencia de rentabilidad ni calidad comercial.",
    marker: "Insights",
  },
];
let cached: OfficialKnowledge | undefined;
let cachedAt = 0;
export function extractOfficialText(html: string, marker: string): string | null {
  const text = html
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|amp|quot|#39|lt|gt);/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/Thanks for visiting|temporarily blocked|enable JavaScript|verify you are human/i.test(text))
    return null;
  const start = text.toLowerCase().indexOf(marker.toLowerCase());
  if (start < 0) return null;
  // Keep only a short excerpt; enough to identify scope, never pretend to ingest full courses.
  const excerpt = text.slice(start, start + 2200);
  return excerpt.length >= 120 ? excerpt : null;
}
export async function loadOfficialKnowledge(
  fetcher: typeof fetch = fetch,
  now = Date.now(),
): Promise<OfficialKnowledge> {
  if (fetcher === fetch && cached && now - cachedAt < 10 * 60 * 1000) return cached;
  const documents: OfficialKnowledge["documents"] = [];
  const unavailable: OfficialKnowledge["unavailable"] = [];
  await Promise.all(
    CATALOG.map(async ({ title, url, scope, marker }) => {
      try {
        const response = await fetcher(url, {
          redirect: "manual",
          signal: AbortSignal.timeout(6000),
          headers: { Accept: "text/html" },
        });
        if (
          !response.ok ||
          !/text\/(html|plain)/i.test(response.headers.get("content-type") || "") ||
          !response.body
        )
          throw Error("unavailable");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let html = "",
          size = 0;
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > 512000) throw Error("too large");
            html += decoder.decode(value, { stream: true });
          }
          html += decoder.decode();
        } finally {
          await reader.cancel();
        }
        const text = extractOfficialText(html, marker);
        if (!text) throw Error("unavailable");
        documents.push({ title, url, scope, text });
      } catch {
        unavailable.push({
          title,
          url,
          reason:
            "No se pudo recuperar contenido público verificable. No usar esta fuente como consultada ni inferir el contenido de las lecciones.",
        });
      }
    }),
  );
  const result = { checkedAt: new Date(now).toISOString(), documents, unavailable };
  if (fetcher === fetch) {
    cached = result;
    cachedAt = now;
  }
  return result;
}
