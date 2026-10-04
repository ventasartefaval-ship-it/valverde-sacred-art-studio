import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import ocrWorker from "tesseract.js/dist/worker.min.js?url";
import { documentMime, verifyDocumentFile } from "./model";
export async function extractDocument(
  file: File,
  onProgress: (s: string) => void,
  signal: AbortSignal,
): Promise<{ text: string; warnings: string[] }> {
  await verifyDocumentFile(file);
  const mime = documentMime(file);
  const warnings: string[] = [];
  let worker: import("tesseract.js").Worker | undefined;
  const check = () => {
    if (signal.aborted) throw new Error("Análisis cancelado");
  };
  const abort = () => {
    void worker?.terminate();
  };
  signal.addEventListener("abort", abort, { once: true });
  const ocr = async (image: File | HTMLCanvasElement) => {
    check();
    onProgress("Leyendo imagen localmente (OCR)…");
    if (!worker) {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("spa", 1, {
        workerPath: ocrWorker,
        corePath: "/document-runtime/ocr/tesseract-core-lstm.wasm.js",
        logger: (m) => onProgress(`OCR: ${Math.round((m.progress || 0) * 100)} %`),
      });
    }
    check();
    return (await worker.recognize(image)).data.text;
  };
  try {
    check();
    onProgress("Leyendo documento…");
    let text = "";
    if (mime === "application/pdf") {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
      const task = pdfjs.getDocument({
        data: await file.arrayBuffer(),
        cMapUrl: "/document-runtime/pdf/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/document-runtime/pdf/standard_fonts/",
        wasmUrl: "/document-runtime/pdf/wasm/",
      });
      const pdf = await task.promise;
      try {
        const pages = Math.min(pdf.numPages, 20);
        if (pdf.numPages > 20)
          warnings.push(
            "Lectura limitada a las primeras 20 páginas; el archivo completo se conserva.",
          );
        let scanned = 0;
        for (let pageNumber = 1; pageNumber <= pages; pageNumber++) {
          check();
          onProgress(`Leyendo página ${pageNumber} de ${pages}`);
          const page = await pdf.getPage(pageNumber);
          const content = await page.getTextContent();
          let pageText = content.items
            .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
            .join("");
          if (pageText.trim().length < 15) {
            if (scanned < 5) {
              scanned++;
              const base = page.getViewport({ scale: 1 });
              const view = page.getViewport({
                scale: Math.min(2, 1800 / Math.max(base.width, base.height)),
              });
              const canvas = document.createElement("canvas");
              canvas.width = view.width;
              canvas.height = view.height;
              await page.render({ canvas, viewport: view }).promise;
              pageText = await ocr(canvas);
              canvas.width = 0;
              canvas.height = 0;
            } else
              warnings.push(
                `Página ${pageNumber}: OCR omitido (máximo 5 páginas escaneadas por análisis).`,
              );
          }
          text += pageText + "\n";
          page.cleanup();
          if (text.length > 60000) {
            warnings.push("Texto de análisis limitado a 60.000 caracteres.");
            break;
          }
        }
      } finally {
        await task.destroy();
      }
    } else if (file.name.toLowerCase().endsWith(".docx")) {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      text = result.value;
    } else if (mime.startsWith("image/")) {
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width * scale;
        canvas.height = bitmap.height * scale;
        canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        text = await ocr(canvas);
        canvas.width = 0;
        canvas.height = 0;
      } finally {
        bitmap.close();
      }
    } else if (mime === "application/xml") {
      const xml = await file.text();
      if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("XML con entidades no admitido");
      const parsed = new DOMParser().parseFromString(xml, "application/xml");
      text = parsed.documentElement.textContent || "";
    } else
      warnings.push(
        "Word antiguo (.doc): puede archivarse, pero conviértalo a DOCX o PDF para extraer texto.",
      );
    check();
    return { text: text.slice(0, 60000), warnings };
  } finally {
    signal.removeEventListener("abort", abort);
    await worker?.terminate().catch(() => {});
  }
}
