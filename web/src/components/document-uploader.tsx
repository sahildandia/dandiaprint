"use client";
import { useEffect, useState } from "react";
import { CreditCard, FileUp, Sparkles, Upload } from "lucide-react";
import { ACCEPTED_JPEG_TYPES, ACCEPTED_UPLOAD_TYPES } from "@/lib/doc-image-processor";

export function DocumentUploader({
  busy,
  statusMsg,
  onSelectFiles,
  onCreateIdCard,
  heading,
  badgeText,
}: {
  busy: boolean;
  statusMsg?: string;
  onSelectFiles: (files: File[], cleanBackground: boolean) => void;
  onCreateIdCard: (opts: {
    frontFile: File;
    backFile: File;
    layout: "single_page" | "two_pages";
    cleanBackground: boolean;
  }) => Promise<boolean>;
  heading?: string;
  badgeText?: string;
}) {
  const [tab, setTab] = useState<"docs" | "idcard">("docs");
  const [cleanBg, setCleanBg] = useState(true);
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(null);
  const [layout, setLayout] = useState<"single_page" | "two_pages">("single_page");

  useEffect(() => {
    if (!frontFile) {
      setFrontPreview(null);
      return;
    }
    const url = URL.createObjectURL(frontFile);
    setFrontPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [frontFile]);

  useEffect(() => {
    if (!backFile) {
      setBackPreview(null);
      return;
    }
    const url = URL.createObjectURL(backFile);
    setBackPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [backFile]);

  async function handleIdCardSubmit() {
    if (!frontFile || !backFile) return;
    const ok = await onCreateIdCard({
      frontFile,
      backFile,
      layout,
      cleanBackground: cleanBg,
    });
    if (ok) {
      setFrontFile(null);
      setBackFile(null);
    }
  }

  return (
    <div className="card space-y-4 !p-4 sm:!p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{heading ?? "Upload Documents"}</h2>
          <p className="text-xs text-slate-500">PDF &amp; JPEG only · Select multiple files or Front &amp; Back ID cards</p>
        </div>
        {badgeText && (
          <span className="badge !bg-emerald-50 !text-emerald-700 !ring-emerald-200/80">{badgeText}</span>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("docs")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 transition ${
            tab === "docs" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileUp className="h-3.5 w-3.5" /> PDF / JPEG Files
        </button>
        <button
          type="button"
          onClick={() => setTab("idcard")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 transition ${
            tab === "idcard" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" /> Front &amp; Back (JPEG)
        </button>
      </div>

      {tab === "docs" ? (
        <div className="space-y-3">
          <label
            htmlFor="multi-doc-upload"
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center transition hover:border-indigo-300 hover:bg-indigo-50/30 ${
              busy ? "pointer-events-none opacity-60" : ""
            }`}
          >
            <Upload className="h-6 w-6 text-indigo-600" />
            <span className="mt-2 text-sm font-medium text-slate-800">
              Tap to choose one or multiple PDF / JPEG files
            </span>
            <span className="mt-0.5 text-xs text-slate-500">
              Supports <b>.pdf</b>, <b>.jpg</b>, <b>.jpeg</b> (up to 25 MB each)
            </span>
            <input
              id="multi-doc-upload"
              type="file"
              accept={ACCEPTED_UPLOAD_TYPES}
              multiple
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                // Snapshot FileList synchronously BEFORE clearing input value
                const picked = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (picked.length > 0) onSelectFiles(picked, cleanBg);
              }}
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-50/60 px-3 py-2 text-xs text-slate-700 ring-1 ring-inset ring-indigo-100">
            <input
              type="checkbox"
              checked={cleanBg}
              onChange={(e) => setCleanBg(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            <span>
              <b>Auto-remove background &amp; crop</b> for JPEG ID cards / document photos (e.g. Aadhaar, PAN)
            </span>
          </label>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            Upload <b>Front</b> and <b>Back</b> JPEG photos (e.g. Aadhaar Card, PAN, Voter ID, Driving License). Background is automatically cropped and cleaned.
          </p>

          <div className="grid grid-cols-2 gap-3">
            {/* Front Slot */}
            <label
              className={`flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed p-3 text-center transition ${
                frontFile
                  ? "border-emerald-300 bg-emerald-50/40"
                  : "border-slate-200 bg-slate-50/70 hover:border-indigo-300"
              }`}
            >
              {frontPreview ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={frontPreview} alt="Front side" className="h-24 w-full rounded-lg object-contain" />
              ) : (
                <Upload className="h-5 w-5 text-indigo-600" />
              )}
              <span className="mt-1.5 text-xs font-semibold text-slate-800">
                {frontFile ? "Change Front" : "1. Front (JPEG)"}
              </span>
              {frontFile && <span className="max-w-full truncate text-[11px] text-slate-500">{frontFile.name}</span>}
              <input
                type="file"
                accept={ACCEPTED_JPEG_TYPES}
                disabled={busy}
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (picked) setFrontFile(picked);
                }}
              />
            </label>

            {/* Back Slot */}
            <label
              className={`flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed p-3 text-center transition ${
                backFile
                  ? "border-emerald-300 bg-emerald-50/40"
                  : "border-slate-200 bg-slate-50/70 hover:border-indigo-300"
              }`}
            >
              {backPreview ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={backPreview} alt="Back side" className="h-24 w-full rounded-lg object-contain" />
              ) : (
                <Upload className="h-5 w-5 text-indigo-600" />
              )}
              <span className="mt-1.5 text-xs font-semibold text-slate-800">
                {backFile ? "Change Back" : "2. Back (JPEG)"}
              </span>
              {backFile && <span className="max-w-full truncate text-[11px] text-slate-500">{backFile.name}</span>}
              <input
                type="file"
                accept={ACCEPTED_JPEG_TYPES}
                disabled={busy}
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (picked) setBackFile(picked);
                }}
              />
            </label>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
              <input
                type="radio"
                name="id-layout"
                checked={layout === "single_page"}
                onChange={() => setLayout("single_page")}
              />
              <span>
                <b className="text-slate-900">Both on 1 Page (A4)</b>
                <span className="block text-[11px] text-slate-500">Front &amp; Back stacked neatly</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
              <input
                type="radio"
                name="id-layout"
                checked={layout === "two_pages"}
                onChange={() => setLayout("two_pages")}
              />
              <span>
                <b className="text-slate-900">2-Sided (Front &amp; Back)</b>
                <span className="block text-[11px] text-slate-500">Page 1 Front, Page 2 Back</span>
              </span>
            </label>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-50/60 px-3 py-2 text-xs text-slate-700 ring-1 ring-inset ring-indigo-100">
            <input
              type="checkbox"
              checked={cleanBg}
              onChange={(e) => setCleanBg(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            <span>
              <b>Auto-remove background &amp; crop</b> (cleans table/shadow around card)
            </span>
          </label>

          <button
            type="button"
            disabled={busy || !frontFile || !backFile}
            onClick={handleIdCardSubmit}
            className="btn w-full !text-xs"
          >
            {busy ? "Processing Front & Back…" : "Add Front & Back Card to Print"}
          </button>
        </div>
      )}

      {statusMsg && <p className="text-xs font-medium text-indigo-600">{statusMsg}</p>}
    </div>
  );
}
