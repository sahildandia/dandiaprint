import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — SahilPrint",
  description: "How SahilPrint collects, uses, protects, and deletes your uploaded documents and order data.",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <div className="card space-y-6 !p-6 sm:!p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Privacy Policy</h1>
          <p className="mt-1 text-xs text-slate-500">Last updated: December 23, 2026</p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">1. Information We Collect</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Uploaded PDF documents:</b> Stored privately solely to verify page counts and transmit your paid print job to the chosen print shop.</li>
            <li><b>Order metadata:</b> Print preferences (colour, paper size, sides, copies), order number, 4-digit Collection PIN, and order status timestamps.</li>
            <li><b>Shopkeeper account info:</b> Name, email address, phone number, and shop address provided during shop registration.</li>
            <li><b>Payment details:</b> Payments are processed securely by <b>Razorpay</b>. SahilPrint does <b>not</b> store your credit/debit card numbers, CVV, UPI PIN, or bank passwords. We only store Razorpay order/payment IDs and status for order confirmation and refunds.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">2. Document Security &amp; Automatic Deletion</h2>
          <p>
            Customer privacy is central to SahilPrint. All uploaded PDFs are stored in a private encrypted bucket accessible only via short-lived
            signed download links issued to the selected shop&apos;s authorized Print Agent after payment is confirmed. Uploaded documents are
            <b> automatically deleted within 48 hours</b> under our retention policy.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">3. How We Use Information</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>To calculate exact printing costs and process payments via Razorpay.</li>
            <li>To deliver your print job securely to the selected print shop and provide live order status updates.</li>
            <li>To process refunds, prevent fraud, and provide customer support.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">4. Data Sharing</h2>
          <p>
            We never sell or rent your personal data. We share necessary data only with: (a) the specific print shop you select to print your document,
            (b) Razorpay for payment processing and refunds, and (c) cloud infrastructure providers (Vercel &amp; Supabase) hosting the service securely.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">5. Cookies</h2>
          <p>
            We use essential session cookies strictly to keep your walk-in print session or shopkeeper login active so you can track your orders
            and view your Collection PIN. We do not use third-party advertising trackers.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">6. Contact for Privacy Requests</h2>
          <p>
            To request immediate document deletion or ask privacy questions, contact us at{" "}
            <a href="mailto:dandiasahil@gmail.com" className="font-medium text-indigo-600 hover:underline">dandiasahil@gmail.com</a>{" "}
            or see our <Link href="/contact" className="font-medium text-indigo-600 hover:underline">Contact Us</Link> page.
          </p>
        </section>
      </div>
    </div>
  );
}
