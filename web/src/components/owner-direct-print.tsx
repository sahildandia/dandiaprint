"use client";
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, FileText, Printer } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { parsePageRange } from "@/lib/pricing";
import { createIdCardPdf, isPdfFile, preparePdfOrJpeg } from "@/lib/doc-image-processor";
import { DocumentUploader } from "@/components/document-uploader";
import { PrintSheetPreview } from "@/components/print-sheet-preview";

interface Item {
  documentId: string;
  name: string;
  pages: number;
  previewUrl: string;
  color: "bw" | "color";
  paperSize: "A4" | "A3" | "A5" | "Letter" | "Legal";
  sides: "single" | "double";
  orientation: "portrait" | "landscape";
  copies: number;
  pageRange: string;
}

const PAPER_SIZES = ["A4", "A3", "A5", "Letter", "Legal"] as const;

export function OwnerDirectPrint({
  shopId,
  userId,
  agentOnline,
}: {
  shopId: string;
  userId: string;
  agentOnline: boolean;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentOrderNo, setSentOrderNo] = useState<string | null>(null);

  async function uploadPreparedPdf(
    sb: ReturnType<typeof createClient>,
    pdfFile: File,
    displayName: string,
    defaults?: { orientation?: "portrait" | "landscape"; sides?: "single" | "double" },
  ): Promise<boolean> {
    if (pdfFile.size > 25 * 1024 * 1024) {
      setErr(`${displayName}: file exceeds 25 MB`);
      return false;
    }
    setStatusMsg(`Uploading ${displayName}…`);
    const path = `${userId}/${crypto.randomUUID()}.pdf`;
    const up = await sb.storage.from("documents").upload(path, pdfFile, { contentType: "application/pdf" });
    if (up.error) {
      setErr(`${displayName}: upload failed, please retry`);
      return false;
    }
    const r = await fetch("/api/documents", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path, name: displayName, shopId }),
    });
    const d = await r.json();
    if (!r.ok) {
      setErr(`${displayName}: ${d.error}`);
      return false;
    }
    const previewUrl = URL.createObjectURL(pdfFile);
    setPreviewId(d.id);
    setItems((x) => [
      ...x,
      {
        documentId: d.id,
        name: d.original_name,
        pages: d.page_count,
        previewUrl,
        color: "bw",
        paperSize: "A4",
        sides: defaults?.sides ?? "single",
        orientation: defaults?.orientation ?? "portrait",
        copies: 1,
        pageRange: "",
      },
    ]);
    return true;
  }

  async function onFiles(files: File[], cleanBackground: boolean) {
    if (!files.length) return;
    setErr("");
    setSentOrderNo(null);
    setBusy(true);
    const sb = createClient();

    for (const f of files) {
      if (f.size > 25 * 1024 * 1024) {
        setErr(`${f.name}: file exceeds 25 MB`);
        continue;
      }
      try {
        setStatusMsg(
          isPdfFile(f)
            ? `Uploading ${f.name}…`
            : cleanBackground
              ? `Removing background & preparing ${f.name}…`
              : `Preparing ${f.name}…`,
        );
        const { pdfFile, defaultOrientation } = await preparePdfOrJpeg(f, { cleanBackground });
        await uploadPreparedPdf(sb, pdfFile, f.name, { orientation: defaultOrientation });
      } catch (e) {
        setErr(`${f.name}: ${(e as Error).message}`);
      }
    }
    setStatusMsg("");
    setBusy(false);
  }

  async function onCreateIdCard(opts: {
    frontFile: File;
    backFile: File;
    layout: "single_page" | "two_pages";
    cleanBackground: boolean;
  }): Promise<boolean> {
    setErr("");
    setSentOrderNo(null);
    setBusy(true);
    try {
      const sb = createClient();
      setStatusMsg("Removing background & combining Front + Back…");
      const { pdfFile, displayName, defaultSides } = await createIdCardPdf(opts);
      return await uploadPreparedPdf(sb, pdfFile, displayName, {
        orientation: "portrait",
        sides: defaultSides,
      });
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setStatusMsg("");
      setBusy(false);
    }
  }

  const update = (i: number, patch: Partial<Item>) =>
    setItems((x) => x.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  const removeItem = (i: number) => {
    const it = items[i];
    if (it) URL.revokeObjectURL(it.previewUrl);
    if (previewId === it?.documentId) setPreviewId(null);
    setItems((x) => x.filter((_, j) => j !== i));
  };

  const invalid = items.some((it) => !parsePageRange(it.pageRange, it.pages));

  async function printNow() {
    setErr("");
    setSentOrderNo(null);
    setBusy(true);
    try {
      const r = await fetch("/api/shop-admin/direct-print", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: items.map(({ name: _n, pages: _p, previewUrl: _u, ...i }) => ({
            ...i,
            pageRange: i.pageRange || null,
          })),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Failed to queue print job.");

      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
      setItems([]);
      setPreviewId(null);
      setSentOrderNo(d.orderNo);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      {!agentOnline && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Your Windows Print Agent is currently <b>Offline</b>. You can still queue prints here — they will print automatically as soon as your agent comes online.
        </div>
      )}

      {sentOrderNo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            Sent directly to printer! ({sentOrderNo} · ₹0 Owner Print)
          </span>
          <Link href="/shop-admin" className="text-xs font-semibold text-emerald-700 underline hover:text-emerald-900">
            View in Orders →
          </Link>
        </div>
      )}

      <DocumentUploader
        busy={busy}
        statusMsg={statusMsg}
        onSelectFiles={onFiles}
        onCreateIdCard={onCreateIdCard}
        heading="Direct Print (Free for Shop Owner)"
        badgeText="₹0 · No Payment"
      />

      {items.map((it, i) => {
        const isOpen = previewId === it.documentId;
        const parsedPages = parsePageRange(it.pageRange, it.pages);
        return (
          <div key={it.documentId} className="card space-y-3 !p-4 sm:!p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                <h3 className="min-w-0 truncate text-sm font-semibold text-slate-900 sm:text-base">{it.name}</h3>
                <span className="badge shrink-0">
                  {it.pages} {it.pages === 1 ? "pg" : "pgs"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                  onClick={() => setPreviewId(isOpen ? null : it.documentId)}
                >
                  <Eye className="h-3.5 w-3.5" /> {isOpen ? "Hide" : "Preview"}
                </button>
                <a href={it.previewUrl} target="_blank" rel="noreferrer" className="text-slate-600 hover:underline">
                  Open
                </a>
                <button type="button" className="text-red-600 hover:underline" onClick={() => removeItem(i)}>
                  Remove
                </button>
              </div>
            </div>

            {isOpen && (
              <PrintSheetPreview
                fileUrl={it.previewUrl}
                totalPages={it.pages}
                paperSize={it.paperSize}
                orientation={it.orientation}
                color={it.color}
                sides={it.sides}
                pageRange={it.pageRange}
              />
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
              <div>
                <label className="label">Colour</label>
                <select
                  className="input"
                  value={it.color}
                  onChange={(e) => update(i, { color: e.target.value as Item["color"] })}
                >
                  <option value="bw">Black &amp; White</option>
                  <option value="color">Colour</option>
                </select>
              </div>
              <div>
                <label className="label">Paper</label>
                <select
                  className="input"
                  value={it.paperSize}
                  onChange={(e) => update(i, { paperSize: e.target.value as Item["paperSize"] })}
                >
                  {PAPER_SIZES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Sides</label>
                <select
                  className="input"
                  value={it.sides}
                  onChange={(e) => update(i, { sides: e.target.value as Item["sides"] })}
                >
                  <option value="single">Single-sided</option>
                  <option value="double">Double-sided</option>
                </select>
              </div>
              <div>
                <label className="label">Copies</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="input"
                  value={it.copies}
                  onChange={(e) => update(i, { copies: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })}
                />
              </div>
              <div>
                <label className="label">Pages (blank = all)</label>
                <input
                  className="input"
                  placeholder="e.g. 1-3,5"
                  value={it.pageRange}
                  onChange={(e) => update(i, { pageRange: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Orientation</label>
                <select
                  className="input"
                  value={it.orientation}
                  onChange={(e) => update(i, { orientation: e.target.value as Item["orientation"] })}
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>

            {!parsedPages && <p className="text-xs text-red-600">Invalid page range.</p>}
          </div>
        );
      })}

      {items.length > 0 && (
        <div className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between !p-4">
          <div className="text-sm">
            <span className="font-semibold text-slate-900">
              {items.length} file{items.length > 1 ? "s" : ""} ready to print
            </span>
            <span className="ml-2 text-xs font-medium text-emerald-700">₹0 (Owner Direct Print)</span>
          </div>
          <button type="button" className="btn w-full sm:w-auto" disabled={busy || invalid} onClick={printNow}>
            <Printer className="h-4 w-4" />
            {busy ? "Sending to printer…" : "Print Now (Free)"}
          </button>
        </div>
      )}

      {err && (
        <p role="alert" className="text-sm text-red-600">
          {err}
        </p>
      )}
    </div>
  );
}
