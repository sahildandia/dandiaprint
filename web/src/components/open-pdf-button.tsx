"use client";
import { useState } from "react";
import { FileDown } from "lucide-react";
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
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={open}
        disabled={busy}
        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
      >
        <FileDown className="h-3.5 w-3.5" />
        {busy ? "Opening…" : label ?? "Open / Print PDF"}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
