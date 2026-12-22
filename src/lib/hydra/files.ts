import type { Attachment } from "./api";

/** Turns a picked file into what the server accepts: a downscaled image, or up to 24 KB of text. */
export async function prepare(file: File): Promise<Attachment> {
  if (file.size > 12_000_000) throw new Error("input_too_large");
  const name = file.name.slice(0, 160);
  if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("invalid_attachment");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return { kind: "image", name, content: canvas.toDataURL("image/webp", 0.78) };
  }
  let content: string;
  if (/\.pdf$/i.test(name)) {
    const pdfjs = await import("pdfjs-dist");
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const loading = pdfjs.getDocument({ data: await file.arrayBuffer() });
    const doc = await loading.promise;
    try {
      const pages: string[] = [];
      for (let page = 1; page <= Math.min(doc.numPages, 25); page++) {
        const data = await (await doc.getPage(page)).getTextContent();
        pages.push("Page " + page + "\n" + data.items.map((item) => ("str" in item ? item.str : "")).join(" "));
      }
      content = pages.join("\n\n");
      if (!pages.some((page) => page.split("\n")[1]?.trim())) throw new Error("invalid_attachment");
      if (doc.numPages > 25) content += "\n[Only the first 25 pages were extracted.]";
    } finally {
      await loading.destroy();
    }
  } else if (/\.(txt|md|csv|tsv|json|log|js|ts|py|html|css|xml|yaml|yml)$/i.test(name)) content = await file.text();
  else throw new Error("invalid_attachment");
  if (new TextEncoder().encode(content).length > 24_000) throw new Error("input_too_large");
  return { kind: "text", name, content };
}
