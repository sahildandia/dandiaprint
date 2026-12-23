import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Shipping & Delivery Policy — SahilPrint",
  description: "How SahilPrint printouts are delivered via instant in-shop pickup.",
};

export default function ShippingPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <div className="card space-y-6 !p-6 sm:!p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Shipping &amp; Delivery Policy</h1>
          <p className="mt-1 text-xs text-slate-500">Last updated: December 23, 2026</p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">1. Local In-Shop Pickup (No Courier Shipping)</h2>
          <p>
            SahilPrint is an instant, local self-service printing platform. We do <b>not</b> ship physical printouts via courier or postal delivery.
            All orders are printed at the specific local print shop you choose and are fulfilled via <b>in-person pickup at the shop counter</b>.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">2. Fulfilment &amp; Print Time</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Once your payment is confirmed via Razorpay, your PDF is automatically transmitted to the selected shop&apos;s connected printer.</li>
            <li>Standard print jobs typically begin printing within <b>1–5 minutes</b> during the shop&apos;s operating hours.</li>
            <li>You can track live printing status (Paid → Queued → Printing → Ready for pickup) directly on your order status page.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">3. How to Collect Your Printout</h2>
          <p>
            When your order status shows <b>Ready for pickup</b>, show your <b>Order Number</b> and <b>4-digit Collection PIN</b> at the
            selected shop&apos;s counter to collect your printed documents. A printable digital invoice is available immediately on your order page.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">4. Delivery Charges</h2>
          <p>
            There are <b>₹0 shipping or courier charges</b>. You only pay the transparent per-page print cost displayed before checkout
            (plus any displayed platform convenience fee).
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">5. Need Help With Pickup?</h2>
          <p>
            Each order page shows the selected shop&apos;s address and phone number. For any delivery or pickup issue, contact the shop directly
            or reach our support team on the <Link href="/contact" className="font-medium text-indigo-600 hover:underline">Contact Us</Link> page.
          </p>
        </section>
      </div>
    </div>
  );
}
