"use client";
import { PDFDocument, rgb } from "pdf-lib";

export const ACCEPTED_UPLOAD_TYPES = ".pdf,.jpg,.jpeg,application/pdf,image/jpeg";
export const ACCEPTED_JPEG_TYPES = ".jpg,.jpeg,image/jpeg";

const A4_W_PT = 595.28;
const A4_H_PT = 841.89;

export function isPdfFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return file.type === "application/pdf" || name.endsWith(".pdf");
}

export function isJpegFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return (
    file.type === "image/jpeg" ||
    file.type === "image/jpg" ||
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg")
  );
}

async function decodeImageToCanvas(file: File, maxEdge = 2200): Promise<HTMLCanvasElement> {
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
      el.onerror = () => reject(new Error("Could not read JPEG image"));
      el.src = url;
    });
    drawSource = img;
    natW = img.naturalWidth;
    natH = img.naturalHeight;
    cleanup = () => URL.revokeObjectURL(url);
  }

  try {
    const scale = Math.min(1, maxEdge / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas not supported");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(drawSource, 0, 0, w, h);
    return canvas;
  } finally {
    cleanup();
  }
}

/**
 * Auto-removes surrounding desk/table/cloth background from an ID card or document photo
 * and gently whitens paper shadows while keeping text, QR codes, and faces sharp.
 */
function autoCropAndCleanDocument(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const srcCtx = src.getContext("2d", { willReadFrequently: true });
  if (!srcCtx) return src;

  // Analyze on a downscaled copy (~240px max edge) for instant speed (<15ms)
  const analysisScale = Math.min(1, 240 / Math.max(w, h));
  const aw = Math.max(16, Math.round(w * analysisScale));
  const ah = Math.max(16, Math.round(h * analysisScale));

  const small = document.createElement("canvas");
  small.width = aw;
  small.height = ah;
  const sCtx = small.getContext("2d", { willReadFrequently: true });
  if (!sCtx) return src;
  sCtx.drawImage(src, 0, 0, aw, ah);
  const { data } = sCtx.getImageData(0, 0, aw, ah);

  const px = (x: number, y: number): [number, number, number] => {
    const idx = (y * aw + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  };

  // Sample border strip (outer 4% ring) to estimate background color using medians
  const borderR: number[] = [];
  const borderG: number[] = [];
  const borderB: number[] = [];
  const ring = Math.max(2, Math.round(Math.min(aw, ah) * 0.04));

  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      if (x < ring || x >= aw - ring || y < ring || y >= ah - ring) {
        const [r, g, b] = px(x, y);
        borderR.push(r);
        borderG.push(g);
        borderB.push(b);
      }
    }
  }
  const median = (arr: number[]) => {
    arr.sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)] ?? 255;
  };
  const bgR = median(borderR);
  const bgG = median(borderG);
  const bgB = median(borderB);

  // Measure border color spread so textured tables still get cleanly detected
  const dists = borderR.map((_, i) =>
    Math.hypot(borderR[i] - bgR, borderG[i] - bgG, borderB[i] - bgB),
  );
  const borderSpread = median(dists);
  const threshold = Math.max(36, Math.min(75, borderSpread * 2.1 + 26));

  // Build foreground mask (pixels meaningfully different from border background)
  const fg = new Uint8Array(aw * ah);
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const [r, g, b] = px(x, y);
      const d = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (d > threshold) fg[y * aw + x] = 1;
    }
  }

  // Find bounding box of rows/columns with substantial foreground (ignores stray specks)
  const minRowFg = Math.max(3, Math.round(aw * 0.08));
  const minColFg = Math.max(3, Math.round(ah * 0.08));

  let top = 0;
  while (top < ah - 1) {
    let count = 0;
    for (let x = 0; x < aw; x++) count += fg[top * aw + x];
    if (count >= minRowFg) break;
    top++;
  }
  let bottom = ah - 1;
  while (bottom > top) {
    let count = 0;
    for (let x = 0; x < aw; x++) count += fg[bottom * aw + x];
    if (count >= minRowFg) break;
    bottom--;
  }
  let left = 0;
  while (left < aw - 1) {
    let count = 0;
    for (let y = top; y <= bottom; y++) count += fg[y * aw + left];
    if (count >= minColFg) break;
    left++;
  }
  let right = aw - 1;
  while (right > left) {
    let count = 0;
    for (let y = top; y <= bottom; y++) count += fg[y * aw + right];
    if (count >= minColFg) break;
    right--;
  }

  const cropW = right - left + 1;
  const cropH = bottom - top + 1;
  const areaRatio = (cropW * cropH) / (aw * ah);

  // Only apply crop if it found a sane document box (between 12% and 97% of image area)
  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;
  if (areaRatio >= 0.12 && areaRatio <= 0.97) {
    const padX = Math.round((cropW / analysisScale) * 0.015);
    const padY = Math.round((cropH / analysisScale) * 0.015);
    sx = Math.max(0, Math.round(left / analysisScale) - padX);
    sy = Math.max(0, Math.round(top / analysisScale) - padY);
    const ex = Math.min(w, Math.round((right + 1) / analysisScale) + padX);
    const ey = Math.min(h, Math.round((bottom + 1) / analysisScale) + padY);
    sw = Math.max(32, ex - sx);
    sh = Math.max(32, ey - sy);
  }

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const outCtx = out.getContext("2d", { willReadFrequently: true });
  if (!outCtx) return src;
  outCtx.fillStyle = "#ffffff";
  outCtx.fillRect(0, 0, sw, sh);
  outCtx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);

  // Gentle paper/card white-balance cleanup (brightens dim shadows into crisp white paper
  // while preserving face photos, coloured logos, and fine Aadhaar text)
  const imgData = outCtx.getImageData(0, 0, sw, sh);
  const d = imgData.data;

  // Estimate 90th percentile luminance of the cropped card (paper white level)
  const lumHist = new Uint32Array(256);
  const step = Math.max(1, Math.floor((sw * sh) / 25000));
  let samples = 0;
  for (let i = 0; i < sw * sh; i += step) {
    const p = i * 4;
    const lum = Math.min(255, Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]));
    lumHist[lum]++;
    samples++;
  }
  let acc = 0;
  let whitePoint = 240;
  for (let v = 0; v < 256; v++) {
    acc += lumHist[v];
    if (acc >= samples * 0.9) {
      whitePoint = Math.max(175, Math.min(248, v));
      break;
    }
  }

  const gain = 255 / whitePoint;
  for (let i = 0; i < d.length; i += 4) {
    let r = Math.min(255, Math.round(d[i] * gain));
    let g = Math.min(255, Math.round(d[i + 1] * gain));
    let b = Math.min(255, Math.round(d[i + 2] * gain));

    // Snap faint grayish-white card/paper background cleanly to pure white
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (minC > 218 && maxC - minC < 22) {
      r = 255;
      g = 255;
      b = 255;
    }
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
  outCtx.putImageData(imgData, 0, 0);
  return out;
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92): Promise<ArrayBuffer> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not encode JPEG"))),
      "image/jpeg",
      quality,
    );
  });
  return blob.arrayBuffer();
}

/**
 * Prepares a single PDF or JPEG file for upload.
 * JPEGs are optionally auto-cropped & background-cleaned and placed onto a crisp A4 PDF page.
 */
export async function preparePdfOrJpeg(
  file: File,
  opts: { cleanBackground: boolean },
): Promise<{ pdfFile: File; defaultOrientation?: "portrait" | "landscape" }> {
  if (isPdfFile(file)) {
    return { pdfFile: file };
  }
  if (!isJpegFile(file)) {
    throw new Error("Only PDF and JPEG (.jpg / .jpeg) files are supported.");
  }

  const rawCanvas = await decodeImageToCanvas(file);
  const finalCanvas = opts.cleanBackground ? autoCropAndCleanDocument(rawCanvas) : rawCanvas;
  const jpgBytes = await canvasToJpegBytes(finalCanvas);

  const isLandscape = finalCanvas.width > finalCanvas.height;
  const pageW = isLandscape ? A4_H_PT : A4_W_PT;
  const pageH = isLandscape ? A4_W_PT : A4_H_PT;
  const margin = 28;

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([pageW, pageH]);
  const embedded = await pdf.embedJpg(jpgBytes);

  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2;
  const fit = Math.min(availW / embedded.width, availH / embedded.height);
  const drawW = embedded.width * fit;
  const drawH = embedded.height * fit;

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
}

/**
 * Combines Front + Back JPEG photos of an ID card (Aadhaar, PAN, Voter ID, DL, etc.)
 * into a clean, print-ready PDF:
 *  - "single_page": Front & Back stacked neatly on 1 A4 page (standard xerox shop style)
 *  - "two_pages":   Page 1 = Front, Page 2 = Back (ideal for double-sided / duplex printing)
 */
export async function createIdCardPdf(opts: {
  frontFile: File;
  backFile: File;
  layout: "single_page" | "two_pages";
  cleanBackground: boolean;
  label?: string;
}): Promise<{ pdfFile: File; displayName: string; defaultSides: "single" | "double" }> {
  if (!isJpegFile(opts.frontFile) || !isJpegFile(opts.backFile)) {
    throw new Error("Please select JPEG (.jpg / .jpeg) files for both Front and Back.");
  }

  const [frontRaw, backRaw] = await Promise.all([
    decodeImageToCanvas(opts.frontFile),
    decodeImageToCanvas(opts.backFile),
  ]);

  const frontCanvas = opts.cleanBackground ? autoCropAndCleanDocument(frontRaw) : frontRaw;
  const backCanvas = opts.cleanBackground ? autoCropAndCleanDocument(backRaw) : backRaw;

  const [frontBytes, backBytes] = await Promise.all([
    canvasToJpegBytes(frontCanvas),
    canvasToJpegBytes(backCanvas),
  ]);

  const pdf = await PDFDocument.create();
  const frontImg = await pdf.embedJpg(frontBytes);
  const backImg = await pdf.embedJpg(backBytes);

  const drawCenteredCard = (
    page: ReturnType<PDFDocument["addPage"]>,
    img: Awaited<ReturnType<PDFDocument["embedJpg"]>>,
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number,
  ) => {
    const scale = Math.min(boxW / img.width, boxH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const x = boxX + (boxW - dw) / 2;
    const y = boxY + (boxH - dh) / 2;

    page.drawImage(img, { x, y, width: dw, height: dh });
    // Subtle hairline border so cutting the printed card is effortless
    page.drawRectangle({
      x,
      y,
      width: dw,
      height: dh,
      borderColor: rgb(0.78, 0.82, 0.87),
      borderWidth: 0.75,
    });
  };

  if (opts.layout === "single_page") {
    const page = pdf.addPage([A4_W_PT, A4_H_PT]);
    // Standard readable ID card print size on A4 (~105mm × 68mm each, centered top & bottom)
    const maxCardW = 310;
    const maxCardH = 215;
    const gap = 36;
    const totalH = maxCardH * 2 + gap;
    const startY = (A4_H_PT - totalH) / 2;
    const boxX = (A4_W_PT - maxCardW) / 2;

    // Front on top, Back below
    drawCenteredCard(page, frontImg, boxX, startY + maxCardH + gap, maxCardW, maxCardH);
    drawCenteredCard(page, backImg, boxX, startY, maxCardW, maxCardH);
  } else {
    // 2 pages: Page 1 = Front, Page 2 = Back (same centered coordinates so duplex aligns!)
    const maxCardW = 330;
    const maxCardH = 230;
    const boxX = (A4_W_PT - maxCardW) / 2;
    const boxY = A4_H_PT - maxCardH - 80;

    const p1 = pdf.addPage([A4_W_PT, A4_H_PT]);
    drawCenteredCard(p1, frontImg, boxX, boxY, maxCardW, maxCardH);

    const p2 = pdf.addPage([A4_W_PT, A4_H_PT]);
    drawCenteredCard(p2, backImg, boxX, boxY, maxCardW, maxCardH);
  }

  const baseName = opts.label?.trim() || "ID-Card-Front-Back";
  const displayName = `${baseName}.pdf`;
  const bytes = await pdf.save();
  const pdfBlob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });

  return {
    pdfFile: new File([pdfBlob], displayName, { type: "application/pdf" }),
    displayName,
    defaultSides: opts.layout === "two_pages" ? "double" : "single",
  };
}
