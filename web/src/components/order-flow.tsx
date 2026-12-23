"use client";
import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Eye, FileText, FlaskConical, CreditCard, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { inr, priceItem, type PriceRow } from "@/lib/pricing";
import { createIdCardPdf, isPdfFile, preparePdfOrJpeg } from "@/lib/doc-image-processor";
import { DocumentUploader } from "@/components/document-uploader";
import { PrintSheetPreview } from "@/components/print-sheet-preview";

interface Item {
  documentId: string;
  name: string;
  pages: number;
  previewUrl: string;
  color: "bw" | "color";
  paperSize: string;
  sides: "single" | "double";
  orientation: "portrait" | "landscape";
  copies: number;
  pageRange: string;
}

interface PendingTestOrder {
  orderId: string;
  orderNo: string;
  amount: number;
}

declare global {
  interface Window {
    Razorpay: new (o: unknown) => {
      open(): void;
      on(e: string, cb: (resp?: { error?: { description?: string } }) => void): void;
    };
  }
}

function loadRazorpay() {
  return new Promise<boolean>((res) => {
    if (window.Razorpay) return res(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => res(true);
    s.onerror = () => res(false);
    document.body.appendChild(s);
  });
}

export function OrderFlow({
  shopId,
  userId,
  pricing,
  testPaymentsAllowed,
  razorpayEnabled,
}: {
  shopId: string;
  userId: string | null;
  pricing: PriceRow[];
  testPaymentsAllowed: boolean;
  razorpayEnabled: boolean;
}) {
  const router = useRouter();
  const [uid, setUid] = useState<string | null>(userId);
  const [items, setItems] = useState<Item[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [testOrder, setTestOrder] = useState<PendingTestOrder | null>(null);
  const [testMethod, setTestMethod] = useState<"test_upi" | "test_card" | "test_netbanking">("test_upi");

  const sizes = [...new Set(pricing.map((p) => p.paper_size))];

  async function ensureGuestSession(sb: ReturnType<typeof createClient>): Promise<string | null> {
    if (uid) return uid;
    const r = await fetch("/api/auth/guest", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.userId) {
      setErr(d.error ?? "Could not start print session. Please try again.");
      return null;
    }
    await sb.auth.getSession();
    setUid(d.userId);
    return d.userId as string;
  }

  async function uploadPreparedPdf(
    sb: ReturnType<typeof createClient>,
    activeUid: string,
    pdfFile: File,
    displayName: string,
    defaults?: { orientation?: "portrait" | "landscape"; sides?: "single" | "double" },
  ): Promise<boolean> {
    if (pdfFile.size > 25 * 1024 * 1024) {
      setErr(`${displayName}: file exceeds 25 MB`);
      return false;
    }
    setStatusMsg(`Uploading ${displayName}…`);
    const path = `${activeUid}/${crypto.randomUUID()}.pdf`;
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
    const first = pricing[0];
    const hasDouble = pricing.some((p) => p.enabled && p.sides === "double");
    const chosenSides =
      defaults?.sides === "double" && hasDouble ? "double" : first?.sides ?? "single";
    const previewUrl = URL.createObjectURL(pdfFile);
    setPreviewId(d.id);
    setItems((x) => [
      ...x,
      {
        documentId: d.id,
        name: d.original_name,
        pages: d.page_count,
        previewUrl,
        color: first?.color ?? "bw",
        paperSize: first?.paper_size ?? "A4",
        sides: chosenSides,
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
    setBusy(true);
    const sb = createClient();
    const activeUid = await ensureGuestSession(sb);
    if (!activeUid) {
      setBusy(false);
      return;
    }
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
        await uploadPreparedPdf(sb, activeUid, pdfFile, f.name, { orientation: defaultOrientation });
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
    setBusy(true);
    try {
      const sb = createClient();
      const activeUid = await ensureGuestSession(sb);
      if (!activeUid) return false;
      setStatusMsg("Removing background & combining Front + Back…");
      const { pdfFile, displayName, defaultSides } = await createIdCardPdf(opts);
      return await uploadPreparedPdf(sb, activeUid, pdfFile, displayName, {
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

  const priced = useMemo(
    () =>
      items.map((it) =>
        priceItem(
          {
            totalPages: it.pages,
            color: it.color,
            paperSize: it.paperSize,
            sides: it.sides,
            copies: it.copies,
            pageRange: it.pageRange,
          },
          pricing,
        ),
      ),
    [items, pricing],
  );
  const subtotal = priced.reduce((s, p) => s + ("error" in p ? 0 : p.lineTotalPaise), 0);
  const invalid = priced.some((p) => "error" in p);

  async function createOrder(paymentMode: "test" | "razorpay") {
    setErr("");
    setBusy(true);
    try {
      const r = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shopId,
          paymentMode,
          items: items.map(({ name: _n, pages: _p, previewUrl: _u, ...i }) => ({
            ...i,
            pageRange: i.pageRange || null,
          })),
        }),
      });
      const o = await r.json();
      if (!r.ok) throw new Error(o.error);

      if (o.mode === "test") {
        setTestOrder({ orderId: o.orderId, orderNo: o.orderNo, amount: o.amount });
        setBusy(false);
        return;
      }

      if (!(await loadRazorpay())) throw new Error("Could not load payment window. Check your connection.");
      const rz = new window.Razorpay({
        key: o.keyId,
        amount: o.amount,
        currency: "INR",
        name: "SahilPrint",
        order_id: o.razorpayOrderId,
        handler: async (resp: Record<string, string>) => {
          await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(resp),
          });
          router.push(`/customer/orders/${o.orderId}?paid=1`);
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
            setErr("Payment was not completed. You can try again.");
          },
        },
      });
      rz.on("payment.failed", (resp) => {
        setBusy(false);
        setErr(resp?.error?.description || "Payment failed. Please try again.");
      });
      rz.open();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  async function finishTestPayment(outcome: "success" | "failed") {
    if (!testOrder) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/payments/test-complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId: testOrder.orderId, outcome, method: testMethod }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Failed to update test payment");
      const oid = testOrder.orderId;
      setTestOrder(null);
      router.push(`/customer/orders/${oid}${outcome === "success" ? "?paid=1" : "?failed=1"}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <DocumentUploader
        busy={busy}
        statusMsg={statusMsg}
        onSelectFiles={onFiles}
        onCreateIdCard={onCreateIdCard}
      />

      {items.map((it, i) => {
        const p = priced[i];
        const isOpen = previewId === it.documentId;
        return (
          <div key={it.documentId} className="card space-y-3 !p-4 sm:!p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                <h3 className="min-w-0 truncate text-sm font-semibold text-slate-900 sm:text-base">{it.name}</h3>
                <span className="badge shrink-0">{it.pages} {it.pages === 1 ? "pg" : "pgs"}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                  onClick={() => setPreviewId(isOpen ? null : it.documentId)}
                >
                  <Eye className="h-3.5 w-3.5" /> {isOpen ? "Hide" : "Preview"}
                </button>
                <a
                  href={it.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-600 hover:underline"
                >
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
                <select className="input" value={it.color} onChange={(e) => update(i, { color: e.target.value as Item["color"] })}>
                  <option value="bw">Black & White</option>
                  <option value="color">Colour</option>
                </select>
              </div>
              <div>
                <label className="label">Paper</label>
                <select className="input" value={it.paperSize} onChange={(e) => update(i, { paperSize: e.target.value })}>
                  {sizes.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Sides</label>
                <select className="input" value={it.sides} onChange={(e) => update(i, { sides: e.target.value as Item["sides"] })}>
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
            <p className={`text-sm ${"error" in p ? "text-red-600" : "text-slate-600"}`}>
              {"error" in p ? p.error : `${p.pagesPrinted} pages × ${inr(p.pricePerPagePaise)} = ${inr(p.lineTotalPaise)}`}
            </p>
          </div>
        );
      })}

      {items.length > 0 && (
        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Total</span>
            <span className="text-lg font-bold tabular-nums text-slate-900">{inr(subtotal)}</span>
          </div>

          {testPaymentsAllowed && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <span className="inline-flex items-center gap-1 font-semibold">
                <FlaskConical className="h-3.5 w-3.5" /> Test Payment Mode Active
              </span>
              <p className="mt-0.5">Use the free simulator to test success, failure, retry, and refund flows without spending real money.</p>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            {testPaymentsAllowed && (
              <button
                type="button"
                className="btn flex-1"
                disabled={busy || invalid}
                onClick={() => createOrder("test")}
              >
                <FlaskConical className="h-4 w-4" />
                {busy ? "Please wait…" : "Test Pay & Print (₹0 Demo)"}
              </button>
            )}
            {razorpayEnabled && (
              <button
                type="button"
                className={`${testPaymentsAllowed ? "btn-ghost" : "btn"} flex-1`}
                disabled={busy || invalid}
                onClick={() => createOrder("razorpay")}
              >
                <CreditCard className="h-4 w-4" />
                {busy ? "Please wait…" : "Pay with Razorpay (Live)"}
              </button>
            )}
          </div>
        </div>
      )}

      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}

      {testOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  <FlaskConical className="h-3 w-3" /> Test Checkout Simulator
                </span>
                <h2 className="mt-2 text-xl font-bold">Order {testOrder.orderNo}</h2>
                <p className="text-sm text-slate-600">Simulated charge: <b>{inr(testOrder.amount)}</b> (no real money deducted)</p>
              </div>
              <button
                type="button"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                aria-label="Cancel"
                onClick={() => setTestOrder(null)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4">
              <label className="label">Simulated payment method</label>
              <select
                className="input"
                value={testMethod}
                onChange={(e) => setTestMethod(e.target.value as typeof testMethod)}
              >
                <option value="test_upi">Test UPI (Instant)</option>
                <option value="test_card">Test Card (Visa •••• 4242)</option>
                <option value="test_netbanking">Test Netbanking</option>
              </select>
            </div>

            <div className="mt-6 space-y-2">
              <button
                type="button"
                className="btn w-full"
                disabled={busy}
                onClick={() => finishTestPayment("success")}
              >
                {busy ? "Processing…" : "Simulate Successful Payment"}
              </button>
              <button
                type="button"
                className="btn-ghost w-full !border-red-200 !text-red-700 hover:!bg-red-50"
                disabled={busy}
                onClick={() => finishTestPayment("failed")}
              >
                Simulate Failed Payment
              </button>
              <button
                type="button"
                className="btn-ghost w-full"
                disabled={busy}
                onClick={() => {
                  const oid = testOrder.orderId;
                  setTestOrder(null);
                  router.push(`/customer/orders/${oid}`);
                }}
              >
                Cancel (Keep Pending)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
