"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, FlaskConical, ShieldCheck, Store } from "lucide-react";
import { createShop } from "@/app/shop-admin/actions";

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

export function ShopRegisterFlow({
  initialPaid,
  razorpayEnabled,
  testPaymentsAllowed,
}: {
  initialPaid: boolean;
  razorpayEnabled: boolean;
  testPaymentsAllowed: boolean;
}) {
  const router = useRouter();
  const [paid, setPaid] = useState(initialPaid);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function startPayment(mode: "razorpay" | "test") {
    setErr("");
    setBusy(true);
    try {
      const r = await fetch("/api/shop-registration/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ paymentMode: mode }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Could not start payment");

      if (d.alreadyPaid) {
        setPaid(true);
        setBusy(false);
        return;
      }

      if (d.mode === "test") {
        const vr = await fetch("/api/shop-registration/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: "test", razorpay_order_id: d.razorpayOrderId }),
        });
        const vd = await vr.json();
        if (!vr.ok) throw new Error(vd.error ?? "Test payment failed");
        setPaid(true);
        setBusy(false);
        router.refresh();
        return;
      }

      if (!(await loadRazorpay())) {
        throw new Error("Could not load Razorpay checkout. Check your connection.");
      }

      const rz = new window.Razorpay({
        key: d.keyId,
        amount: d.amount,
        currency: "INR",
        name: "SahilPrint",
        description: "One-time Shop Registration Fee (₹149)",
        order_id: d.razorpayOrderId,
        handler: async (resp: Record<string, string>) => {
          try {
            const vr = await fetch("/api/shop-registration/verify", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(resp),
            });
            const vd = await vr.json();
            if (!vr.ok) {
              setErr(vd.error ?? "Payment verification failed. Contact support if debited.");
            } else {
              setPaid(true);
              router.refresh();
            }
          } catch {
            setErr("Network error while verifying payment.");
          }
          setBusy(false);
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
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

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    const res = await createShop(fd);
    if (res?.error) {
      setErr(res.error);
      setBusy(false);
    } else {
      router.refresh();
    }
  }

  if (!paid) {
    return (
      <div className="mx-auto max-w-lg px-4 py-8 sm:py-12">
        <div className="card space-y-5 !p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900">Register Your Print Shop</h1>
                <p className="text-xs text-slate-500">Step 1 of 2 · One-time shop onboarding fee</p>
              </div>
            </div>
            <div className="rounded-xl bg-indigo-50 px-3 py-1.5 text-right ring-1 ring-inset ring-indigo-100">
              <span className="block text-[10px] font-medium uppercase tracking-wider text-indigo-500">One-time</span>
              <span className="text-lg font-bold text-indigo-700">₹149</span>
            </div>
          </div>

          <ul className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              Your own permanent shop link &amp; counter QR code
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              1-click Windows Print Agent for automatic printing
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              Custom per-page pricing &amp; free direct owner printing
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              Customers print with zero signup (PDF &amp; JPEG + ID cards)
            </li>
          </ul>

          {err && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {err}
            </p>
          )}

          <div className="space-y-2.5">
            {razorpayEnabled && (
              <button
                type="button"
                className="btn w-full"
                disabled={busy}
                onClick={() => startPayment("razorpay")}
              >
                <CreditCard className="h-4 w-4" />
                {busy ? "Opening Razorpay…" : "Pay ₹149 to Register Shop"}
              </button>
            )}
            {testPaymentsAllowed && (
              <button
                type="button"
                className={`${razorpayEnabled ? "btn-ghost" : "btn"} w-full`}
                disabled={busy}
                onClick={() => startPayment("test")}
              >
                <FlaskConical className="h-4 w-4" />
                {busy ? "Processing…" : "Test Pay ₹149 (Demo Mode)"}
              </button>
            )}
          </div>

          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5" /> Secured by Razorpay · Shop form unlocks immediately after payment
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-8 sm:py-10">
      <div className="card !p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Complete Shop Details</h1>
            <p className="mt-0.5 text-xs text-slate-500">Step 2 of 2 · Submit your shop for approval</p>
          </div>
          <span className="badge !bg-emerald-50 !text-emerald-700 !ring-emerald-200/80">
            <CheckCircle2 className="h-3.5 w-3.5" /> ₹149 Paid
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-3.5">
          <div>
            <label className="label">Shop name</label>
            <input name="name" required className="input" placeholder="e.g. Subash Print Center" />
          </div>
          <div>
            <label className="label">Shop URL (/shop/…)</label>
            <input
              name="slug"
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              className="input"
              placeholder="my-print-shop"
            />
          </div>
          <div>
            <label className="label">Address</label>
            <input name="address" required className="input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">City</label>
              <input name="city" required className="input" />
            </div>
            <div>
              <label className="label">Pincode</label>
              <input name="pincode" className="input" />
            </div>
          </div>
          <div>
            <label className="label">Phone</label>
            <input name="phone" required className="input" />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea name="description" rows={2} className="input" />
          </div>
          {err && (
            <p role="alert" className="text-sm text-red-600">
              {err}
            </p>
          )}
          <button className="btn mt-1" disabled={busy}>
            {busy ? "Submitting…" : "Submit shop for approval"}
          </button>
        </form>
      </div>
    </div>
  );
}
