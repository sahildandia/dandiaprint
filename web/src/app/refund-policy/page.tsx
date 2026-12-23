import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy — SahilPrint",
  description: "Cancellation eligibility, refund conditions, and refund timelines for SahilPrint orders.",
};

export default function RefundPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <div className="card space-y-6 !p-6 sm:!p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Cancellation &amp; Refund Policy</h1>
          <p className="mt-1 text-xs text-slate-500">Last updated: December 23, 2026</p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">1. Order Cancellation</h2>
          <p>
            Because SahilPrint automatically sends paid documents to the selected shop&apos;s printer immediately after payment confirmation,
            orders <b>cannot be cancelled once printing has started</b>. Unpaid/pending orders expire automatically without any charge.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">2. When You Are Eligible for a 100% Refund</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Payment deducted but order failed:</b> If your bank/UPI account was debited for a failed or unconfirmed transaction.</li>
            <li><b>Printer or shop failure:</b> If the shop&apos;s printer is offline, out of paper/ink, jams, or fails to print your document cleanly and cannot reprint it.</li>
            <li><b>Shop unable to fulfil:</b> If the print shop closes unexpectedly or declines an order before printing.</li>
            <li><b>Duplicate payment:</b> If you were accidentally charged twice for the same print job.</li>
            <li><b>Shop registration rejected:</b> If a shopkeeper pays the ₹149 one-time shop registration fee and the shop application is rejected during admin review, a full ₹149 refund is issued.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">3. Non-Refundable Cases</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Documents that have already been printed accurately according to the PDF and settings you submitted.</li>
            <li>Formatting errors, wrong page ranges, or typos present in the uploaded PDF file itself.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">4. Refund Processing Timeline</h2>
          <p>
            Once a refund is initiated by the shopkeeper or SahilPrint support, it is processed immediately via <b>Razorpay</b> back to your
            original payment method (UPI, card, or bank account). Refunds typically reflect in your account within <b>5–7 business days</b>,
            depending on your bank or UPI provider.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">5. How to Request a Refund</h2>
          <p>
            Speak directly to the print shop counter with your Order ID (e.g., <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">SP-100005</code>),
            or email us at <a href="mailto:dandiasahil@gmail.com" className="font-medium text-indigo-600 hover:underline">dandiasahil@gmail.com</a>{" "}
            within 24 hours of payment with your Order ID and Razorpay Payment ID. See our{" "}
            <Link href="/contact" className="font-medium text-indigo-600 hover:underline">Contact Us</Link> page for phone support.
          </p>
        </section>
      </div>
    </div>
  );
}
