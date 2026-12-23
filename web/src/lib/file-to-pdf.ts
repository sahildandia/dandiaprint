"use client";
import { PDFDocument } from "pdf-lib";

export const ACCEPTED_FILE_EXTENSIONS =
  ".pdf,.jpg,.jpeg,.png,.webp,.gif,.bmp,.jfif,.docx,.txt,.csv,.md";

const A4_W_PT = 595.28;
const A4_H_PT = 841.89;
const A4_W_PX = 794; // 96 DPI A4 width
const A4_H_PX = 1123; // 96 DPI A4 height

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function csvToHtmlTable(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter((l) => l.length > 0);
  if (!lines.length) return "<p>(Empty file)</p>";
  const parseLine = (line: string): string[] => {
    const cells: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        cells.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur);
    return cells;
  };

  const rows = lines.map(parseLine);
  const head = rows[0]
    .map((c) => `<th>${escapeHtml(c)}</th>`)
    .join("");
  const body = rows
    .slice(1)
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
    .join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

async function imageFileToPdf(file: File): Promise<{ pdfFile: File; defaultOrientation: "portrait" | "landscape" }> {
  // Use createImageBitmap when available so mobile camera EXIF orientation is applied automatically
  let drawSource: CanvasImageSource;
  let natW: number;
  let natH: number;
  let cleanup = () => {};

  if (typeof createImageBitmap === "function") {
    const bmp = await createImageBitmap(file);
    drawSource = bmp;
    natW = bmp.width;
    natH = bmp.height;
    cleanup = () => bmp.close();
  } else {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image"));
      el.src = url;
    });
    drawSource = img;
    natW = img.naturalWidth;
    natH = img.naturalHeight;
    cleanup = () => URL.revokeObjectURL(url);
  }

  try {
    // Cap huge camera photos to 2400px long edge (plenty for 300dpi A4, keeps upload fast & <25MB)
    const maxEdge = 2400;
    const scale = Math.min(1, maxEdge / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(drawSource, 0, 0, w, h);

    const jpgBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Image conversion failed"))),
        "image/jpeg",
        0.92,
      );
    });

    const isLandscape = w > h;
    const pageW = isLandscape ? A4_H_PT : A4_W_PT;
    const pageH = isLandscape ? A4_W_PT : A4_H_PT;
    const margin = 24;

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([pageW, pageH]);
    const embedded = await pdf.embedJpg(await jpgBlob.arrayBuffer());

    const availW = pageW - margin * 2;
    const availH = pageH - margin * 2;
    const fitScale = Math.min(availW / embedded.width, availH / embedded.height);
    const drawW = embedded.width * fitScale;
    const drawH = embedded.height * fitScale;

    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });

    const bytes = await pdf.save();
    const pdfBlob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
    return {
      pdfFile: new File([pdfBlob], file.name, { type: "application/pdf" }),
      defaultOrientation: isLandscape ? "landscape" : "portrait",
    };
  } finally {
    cleanup();
  }
}

async function htmlToPaginatedPdf(htmlBody: string, originalName: string): Promise<File> {
  const { default: html2canvas } = await import("html2canvas");

  // Render in an isolated iframe with pure hex CSS (immune to Tailwind v4 oklch colors)
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.width = `${A4_W_PX}px`;
  iframe.style.height = `${A4_H_PX}px`;
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) throw new Error("Could not initialize document renderer");

    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #111827;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 14px;
    line-height: 1.55;
    width: ${A4_W_PX}px;
  }
  .page-wrap {
    padding: 48px 52px;
    width: ${A4_W_PX}px;
    background: #ffffff;
  }
  h1 { font-size: 24px; margin: 0 0 12px; color: #0f172a; }
  h2 { font-size: 19px; margin: 18px 0 8px; color: #0f172a; }
  h3 { font-size: 16px; margin: 14px 0 6px; color: #0f172a; }
  p { margin: 0 0 10px; }
  ul, ol { margin: 0 0 12px; padding-left: 24px; }
  li { margin: 3px 0; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; }
  img { max-width: 100%; height: auto; display: block; margin: 10px 0; }
  pre { white-space: pre-wrap; word-break: break-word; font-family: Consolas, "Courier New", monospace; font-size: 13px; margin: 0; }
</style>
</head>
<body><div class="page-wrap">${htmlBody}</div></body>
</html>`);
    doc.close();

    // Wait briefly for embedded images inside docx to finish decoding
    const imgs = Array.from(doc.images);
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.onload = () => res();
              img.onerror = () => res();
            }),
      ),
    );

    const wrap = doc.querySelector(".page-wrap") as HTMLElement;
    const totalHeight = Math.max(A4_H_PX, wrap.scrollHeight);
    iframe.style.height = `${totalHeight}px`;

    const renderScale = 2;
    const fullCanvas = await html2canvas(wrap, {
      scale: renderScale,
      backgroundColor: "#ffffff",
      width: A4_W_PX,
      height: totalHeight,
      windowWidth: A4_W_PX,
      windowHeight: totalHeight,
      useCORS: true,
      logging: false,
    });

    const pageSlicePx = A4_H_PX * renderScale;
    const totalPages = Math.max(1, Math.ceil(fullCanvas.height / pageSlicePx));

    const pdf = await PDFDocument.create();
    const sliceCanvas = document.createElement("canvas");
    sliceCanvas.width = fullCanvas.width;
    sliceCanvas.height = pageSlicePx;
    const sliceCtx = sliceCanvas.getContext("2d");
    if (!sliceCtx) throw new Error("Canvas context unavailable");

    for (let i = 0; i < totalPages; i++) {
      const sy = i * pageSlicePx;
      const sh = Math.min(pageSlicePx, fullCanvas.height - sy);
      sliceCtx.fillStyle = "#ffffff";
      sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      sliceCtx.drawImage(fullCanvas, 0, sy, fullCanvas.width, sh, 0, 0, fullCanvas.width, sh);

      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        sliceCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Page rasterization failed"))),
          "image/jpeg",
          0.92,
        );
      });

      const page = pdf.addPage([A4_W_PT, A4_H_PT]);
      const embedded = await pdf.embedJpg(await jpgBlob.arrayBuffer());
      page.drawImage(embedded, { x: 0, y: 0, width: A4_W_PT, height: A4_H_PT });
    }

    const bytes = await pdf.save();
    const pdfBlob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
    return new File([pdfBlob], originalName, { type: "application/pdf" });
  } finally {
    iframe.remove();
  }
}

export async function convertFileToPdf(
  file: File,
): Promise<{ pdfFile: File; defaultOrientation?: "portrait" | "landscape" }> {
  const ext = extOf(file.name);
  const type = (file.type || "").toLowerCase();

  // 1. Native PDF
  if (type === "application/pdf" || ext === "pdf") {
    return { pdfFile: file };
  }

  // 2. Images (JPG, JPEG, PNG, WebP, GIF, BMP, JFIF, etc.)
  if (
    type.startsWith("image/") ||
    ["jpg", "jpeg", "png", "webp", "gif", "bmp", "jfif", "avif"].includes(ext)
  ) {
    return imageFileToPdf(file);
  }

  // 3. Word (.docx)
  if (
    ext === "docx" ||
    type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const mammoth = await import("mammoth");
    const arrayBuffer = await file.arrayBuffer();
    const { value: html } = await mammoth.convertToHtml({ arrayBuffer });
    const pdfFile = await htmlToPaginatedPdf(html || "<p>(Empty document)</p>", file.name);
    return { pdfFile, defaultOrientation: "portrait" };
  }

  // 4. Legacy binary Word (.doc)
  if (ext === "doc" || type === "application/msword") {
    throw new Error("Old .doc format is not supported directly — please save as .docx or PDF in Word.");
  }

  // 5. CSV spreadsheets
  if (ext === "csv" || type === "text/csv") {
    const text = await file.text();
    const pdfFile = await htmlToPaginatedPdf(csvToHtmlTable(text), file.name);
    return { pdfFile, defaultOrientation: "portrait" };
  }

  // 6. Plain text / Markdown
  if (ext === "txt" || ext === "md" || type.startsWith("text/")) {
    const text = await file.text();
    const pdfFile = await htmlToPaginatedPdf(`<pre>${escapeHtml(text || "(Empty file)")}</pre>`, file.name);
    return { pdfFile, defaultOrientation: "portrait" };
  }

  throw new Error(
    "Unsupported file format. Supported: PDF, JPG, JPEG, PNG, WebP, GIF, BMP, Word (.docx), TXT, CSV.",
  );
}
