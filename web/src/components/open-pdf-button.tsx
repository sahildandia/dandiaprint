"use client";
import { useState } from "react";
import { FileText } from "lucide-react";
import { getShopDocumentUrl } from "@/app/shop-admin/actions";

export function OpenPdfButton({ storagePath, label }: { storagePath: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function open() {
    setBusy(true);
    setErr("");
    const res = await getShopDocumentUrl(storagePath);
    if (res.url) {
      window.open(res.url, "_blank", "noopener,noreferrer");
    } else {
      setErr(res.error ?? "Failed to open");
    }
    setBusy(false);
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={open}
        disabled={busy}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
      >
        <FileText className="h-3 w-3" />
        {busy ? "Opening…" : label ?? "View PDF"}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
