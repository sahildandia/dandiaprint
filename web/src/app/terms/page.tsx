import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms & Conditions — SahilPrint",
  description: "Terms and conditions governing the use of SahilPrint self-service local printing.",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <div className="card space-y-6 !p-6 sm:!p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Terms &amp; Conditions</h1>
          <p className="mt-1 text-xs text-slate-500">Last updated: December 23, 2026</p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">1. Overview</h2>
          <p>
            Welcome to <b>SahilPrint</b> (operated by Sahil Kumar / Dandia Print, Pindi Charkan Kalan, Jammu, Jammu &amp; Kashmir 181131, India).
            By accessing or placing a print order on <b>dandiaprint.vercel.app</b>, you agree to these Terms &amp; Conditions.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">2. Service Description</h2>
          <p>
            SahilPrint connects customers with participating local print shops. Customers can scan a shop&apos;s QR code or select a shop online,
            upload PDF documents, choose print settings (Black &amp; White or Colour, paper size, single/double-sided, copies, page range),
            pay online in Indian Rupees (INR), and collect the physical printout from the selected shop using a 4-digit Collection PIN.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">3. Pricing &amp; Payments</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Per-page print rates are set by each participating print shop and displayed clearly before payment.</li>
            <li>New print shops pay a one-time onboarding registration fee of <b>₹149</b> to list their shop on SahilPrint.</li>
            <li>The exact total amount is calculated server-side based on verified PDF page count, with zero extra platform fees.</li>
            <li>Online payments are processed securely through <b>Razorpay</b> (UPI, Cards, Netbanking). Print jobs are queued only after payment confirmation.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">4. User Content &amp; Prohibited Documents</h2>
          <p>
            You represent that you have the legal right to print every document you upload. You agree not to upload unlawful, defamatory,
            fraudulent, forged, obscene, or copyright-infringing materials, or files containing malware. Print shops reserve the right to refuse
            printing unlawful content (in which case a refund will be issued as per our{" "}
            <Link href="/refund-policy" className="font-medium text-indigo-600 hover:underline">Cancellation &amp; Refund Policy</Link>).
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">5. Shopkeeper Responsibilities</h2>
          <p>
            Registered shopkeepers must maintain accurate shop details, transparent per-page pricing, working printer hardware, and timely order handover
            upon verifying the customer&apos;s Collection PIN. Shopkeepers must never redistribute, copy, or retain customer PDFs beyond order fulfilment.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">6. Limitation of Liability</h2>
          <p>
            While we strive for uninterrupted automatic printing, SahilPrint is not liable for indirect or consequential damages caused by
            printer hardware failures, power/internet outages at local shops, or formatting issues within customer-uploaded PDFs. Our maximum
            liability for any order is limited to the total amount paid for that order.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-600">
          <h2 className="text-base font-semibold text-slate-900">7. Governing Law &amp; Contact</h2>
          <p>
            These Terms are governed by the laws of India, with exclusive jurisdiction in the courts of Jammu, Jammu &amp; Kashmir.
            For questions, please visit our <Link href="/contact" className="font-medium text-indigo-600 hover:underline">Contact Us</Link> page.
          </p>
        </section>
      </div>
    </div>
  );
}
