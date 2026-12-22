"use client";
import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { inr, priceItem, type PriceRow } from "@/lib/pricing";

interface Item {
  documentId: string; name: string; pages: number;
  color: "bw" | "color"; paperSize: string; sides: "single" | "double";
  orientation: "portrait" | "landscape"; copies: number; pageRange: string;
}

declare global { interface Window { Razorpay: new (o: unknown) => { open(): void; on(e: string, cb: () => void): void } } }

function loadRazorpay() {
  return new Promise<boolean>((res) => {
    if (window.Razorpay) return res(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => res(true); s.onerror = () => res(false);
    document.body.appendChild(s);
  });
}

export function OrderFlow({ shopId, userId, pricing, platformFeePaise }: { shopId: string; userId: string; pricing: PriceRow[]; platformFeePaise: number }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const sizes = [...new Set(pricing.map((p) => p.paper_size))];

  async function onFiles(files: FileList | null) {
    if (!files) return;
    setErr(""); setBusy(true);
    const sb = createClient();
    for (const f of Array.from(files)) {
      if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) { setErr(`${f.name}: only PDF files are supported`); continue; }
      if (f.size > 25 * 1024 * 1024) { setErr(`${f.name}: file exceeds 25 MB`); continue; }
      const path = `${userId}/${crypto.randomUUID()}.pdf`;
      const up = await sb.storage.from("documents").upload(path, f, { contentType: "application/pdf" });
      if (up.error) { setErr(`${f.name}: upload failed, please retry`); continue; }
      const r = await fetch("/api/documents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, name: f.name, shopId }) });
      const d = await r.json();
      if (!r.ok) { setErr(`${f.name}: ${d.error}`); continue; }
      const first = pricing[0];
      setItems((x) => [...x, { documentId: d.id, name: d.original_name, pages: d.page_count, color: first?.color ?? "bw", paperSize: first?.paper_size ?? "A4", sides: first?.sides ?? "single", orientation: "portrait", copies: 1, pageRange: "" }]);
    }
    setBusy(false);
  }

  const update = (i: number, patch: Partial<Item>) => setItems((x) => x.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  const priced = useMemo(() => items.map((it) => priceItem({ totalPages: it.pages, color: it.color, paperSize: it.paperSize, sides: it.sides, copies: it.copies, pageRange: it.pageRange }, pricing)), [items, pricing]);
  const subtotal = priced.reduce((s, p) => s + ("error" in p ? 0 : p.lineTotalPaise), 0);
  const invalid = priced.some((p) => "error" in p);

  async function pay() {
    setErr(""); setBusy(true);
    try {
      const r = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ shopId, items: items.map(({ name, pages, ...i }) => ({ ...i, pageRange: i.pageRange || null })) }) });
      const o = await r.json();
      if (!r.ok) throw new Error(o.error);
      if (!(await loadRazorpay())) throw new Error("Could not load payment window. Check your connection.");
      const rz = new window.Razorpay({
        key: o.keyId, amount: o.amount, currency: "INR", name: "SahilPrint", order_id: o.razorpayOrderId,
        handler: async (resp: Record<string, string>) => {
          await fetch("/api/payments/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(resp) });
          router.push(`/customer/orders/${o.orderId}?paid=1`);
        },
        modal: { ondismiss: () => { setBusy(false); setErr("Payment was not completed. You can try again."); } },
      });
      rz.on("payment.failed", () => setErr("Payment failed. Please try again."));
      rz.open();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div className="card">
        <label className="label" htmlFor="files">Upload PDF documents</label>
        <input id="files" type="file" accept="application/pdf" multiple onChange={(e) => onFiles(e.target.files)} className="input" disabled={busy} />
        <p className="mt-1 text-xs text-slate-500">PDF only, up to 25 MB each.</p>
      </div>
      {items.map((it, i) => {
        const p = priced[i];
        return (
          <div key={it.documentId} className="card space-y-3">
            <div className="flex justify-between"><h3 className="font-semibold">{it.name} <span className="badge">{it.pages} pages</span></h3>
              <button className="text-sm text-red-600" onClick={() => setItems((x) => x.filter((_, j) => j !== i))}>Remove</button></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label">Colour</label><select className="input" value={it.color} onChange={(e) => update(i, { color: e.target.value as Item["color"] })}><option value="bw">Black & White</option><option value="color">Colour</option></select></div>
              <div><label className="label">Paper</label><select className="input" value={it.paperSize} onChange={(e) => update(i, { paperSize: e.target.value })}>{sizes.map((s) => <option key={s}>{s}</option>)}</select></div>
              <div><label className="label">Sides</label><select className="input" value={it.sides} onChange={(e) => update(i, { sides: e.target.value as Item["sides"] })}><option value="single">Single-sided</option><option value="double">Double-sided</option></select></div>
              <div><label className="label">Copies</label><input type="number" min={1} max={100} className="input" value={it.copies} onChange={(e) => update(i, { copies: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} /></div>
              <div><label className="label">Pages (blank = all)</label><input className="input" placeholder="e.g. 1-3,5" value={it.pageRange} onChange={(e) => update(i, { pageRange: e.target.value })} /></div>
              <div><label className="label">Orientation</label><select className="input" value={it.orientation} onChange={(e) => update(i, { orientation: e.target.value as Item["orientation"] })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
            </div>
            <p className={`text-sm ${"error" in p ? "text-red-600" : "text-slate-600"}`}>{"error" in p ? p.error : `${p.pagesPrinted} pages × ${inr(p.pricePerPagePaise)} = ${inr(p.lineTotalPaise)}`}</p>
          </div>
        );
      })}
      {items.length > 0 && (
        <div className="card">
          <div className="flex justify-between text-sm"><span>Printing</span><span>{inr(subtotal)}</span></div>
          <div className="flex justify-between text-sm"><span>Platform fee</span><span>{inr(platformFeePaise)}</span></div>
          <div className="mt-2 flex justify-between border-t pt-2 font-bold"><span>Total</span><span>{inr(subtotal + platformFeePaise)}</span></div>
          <button className="btn mt-4 w-full" disabled={busy || invalid} onClick={pay}>{busy ? "Please wait…" : "Pay & print"}</button>
        </div>
      )}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
    </div>
  );
}
