"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { parsePageRange } from "@/lib/pricing";

const PAPER_MM: Record<string, { w: number; h: number; label: string }> = {
  A4: { w: 210, h: 297, label: "A4 · 210×297mm" },
  A3: { w: 297, h: 420, label: "A3 · 297×420mm" },
  A5: { w: 148, h: 210, label: "A5 · 148×210mm" },
  Letter: { w: 215.9, h: 279.4, label: "Letter · 8.5×11\"" },
  Legal: { w: 215.9, h: 355.6, label: "Legal · 8.5×14\"" },
};

export function PrintSheetPreview({
  fileUrl,
  totalPages,
  paperSize,
  orientation,
  color,
  sides,
  pageRange,
}: {
  fileUrl: string;
  totalPages: number;
  paperSize: string;
  orientation: "portrait" | "landscape";
  color: "bw" | "color";
  sides: "single" | "double";
  pageRange: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const pages = useMemo(() => {
    const parsed = parsePageRange(pageRange, totalPages);
    if (parsed && parsed.length > 0) return parsed;
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }, [pageRange, totalPages]);

  const safeIdx = Math.min(idx, Math.max(0, pages.length - 1));
  const activePage = pages[safeIdx] ?? 1;

  const dims = PAPER_MM[paperSize] ?? PAPER_MM.A4;
  const sheetW = orientation === "landscape" ? dims.h : dims.w;
  const sheetH = orientation === "landscape" ? dims.w : dims.h;

  // Keep paper preview nicely proportioned inside a responsive container
  const maxWidthPx = orientation === "landscape" ? 420 : 280;

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel(): void } | null = null;
    let loadingTask: { destroy(): Promise<void> } | null = null;

    async function renderPage() {
      setLoading(true);
      setError("");
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const taskLoad = pdfjs.getDocument({ url: fileUrl });
        loadingTask = taskLoad;
        const doc = await taskLoad.promise;
        if (cancelled) return;

        const page = await doc.getPage(activePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        // Render at high crisp resolution (~900px long edge) for sharp preview
        const targetLongEdge = 900;
        const scale = targetLongEdge / Math.max(baseViewport.width, baseViewport.height);
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);

        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const task = page.render({ canvasContext: ctx, viewport, canvas });
        renderTask = task;
        await task.promise;
        if (!cancelled) setLoading(false);
      } catch (e) {
        if (!cancelled && (e as { name?: string })?.name !== "RenderingCancelledException") {
          setError("Preview unavailable");
          setLoading(false);
        }
      }
    }

    renderPage();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        /* ignore */
      }
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
    };
  }, [fileUrl, activePage]);

  const sheetNum = sides === "double" ? Math.floor(safeIdx / 2) + 1 : safeIdx + 1;
  const sideLabel = sides === "double" ? (safeIdx % 2 === 0 ? "Front" : "Back") : null;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100/80">
      {/* Compact Paper Info Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-800">{dims.label}</span>
          <span className="text-slate-300">·</span>
          <span className="capitalize">{orientation}</span>
          <span className="text-slate-300">·</span>
          <span>{color === "bw" ? "Black & White" : "Colour"}</span>
          {sideLabel && (
            <>
              <span className="text-slate-300">·</span>
              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                Sheet {sheetNum} ({sideLabel})
              </span>
            </>
          )}
        </div>

        {pages.length > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIdx((i) => Math.max(0, Math.min(i, pages.length - 1) - 1))}
              disabled={safeIdx === 0}
              aria-label="Previous page"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[68px] text-center font-medium tabular-nums text-slate-700">
              {safeIdx + 1} / {pages.length}
            </span>
            <button
              type="button"
              onClick={() => setIdx((i) => Math.min(pages.length - 1, Math.min(i, pages.length - 1) + 1))}
              disabled={safeIdx >= pages.length - 1}
              aria-label="Next page"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Physical Paper Sheet Stage */}
      <div className="flex items-center justify-center p-4 sm:p-6">
        <div
          className="relative flex w-full items-center justify-center overflow-hidden rounded-[3px] bg-white p-[3.5%] shadow-[0_6px_24px_rgba(15,23,42,0.12)] ring-1 ring-slate-200/90 transition-all duration-300"
          style={{
            maxWidth: `${maxWidthPx}px`,
            aspectRatio: `${sheetW} / ${sheetH}`,
          }}
        >
          {/* Printable margin frame */}
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
            <canvas
              ref={canvasRef}
              className={`max-h-full max-w-full object-contain transition-[filter,opacity] duration-200 ${
                color === "bw" ? "grayscale contrast-105" : ""
              } ${loading ? "opacity-30" : "opacity-100"}`}
            />

            {loading && (
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              </div>
            )}

            {error && !loading && (
              <p className="text-xs text-slate-400">{error}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
