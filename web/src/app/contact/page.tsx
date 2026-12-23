import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Mail, MapPin, Phone } from "lucide-react";

export const metadata: Metadata = {
  title: "Contact Us — SahilPrint",
  description: "Contact SahilPrint support for order help, refunds, or shopkeeper onboarding.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <div className="card space-y-6 !p-6 sm:!p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Contact Us</h1>
          <p className="mt-1 text-sm text-slate-600">
            Have a question about an order, refund, or connecting your print shop? Reach out to us directly.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Mail className="h-4 w-4 text-indigo-600" /> Email Support
            </div>
            <a href="mailto:dandiasahil@gmail.com" className="mt-1.5 block text-sm font-medium text-indigo-600 hover:underline">
              dandiasahil@gmail.com
            </a>
            <p className="mt-1 text-xs text-slate-500">We reply within 24 hours on business days.</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Phone className="h-4 w-4 text-indigo-600" /> Phone Support
            </div>
            <a href="tel:+919186028286" className="mt-1.5 block text-sm font-medium text-slate-900 hover:text-indigo-600">
              +91 91860 28286
            </a>
            <p className="mt-1 text-xs text-slate-500">For urgent order or refund assistance.</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <MapPin className="h-4 w-4 text-indigo-600" /> Operating Address
            </div>
            <p className="mt-1.5 text-sm text-slate-700">
              <b>SahilPrint (Dandia Print)</b><br />
              Pindi Charkan Kalan, Jammu,<br />
              Jammu &amp; Kashmir — 181131, India
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-indigo-600" /> Support Hours
            </div>
            <p className="mt-1.5 text-sm text-slate-700">Monday – Saturday</p>
            <p className="text-xs text-slate-500">9:00 AM – 8:00 PM IST</p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 text-xs text-slate-500">
          Policies:{" "}
          <Link href="/terms" className="text-indigo-600 hover:underline">Terms &amp; Conditions</Link> ·{" "}
          <Link href="/privacy" className="text-indigo-600 hover:underline">Privacy Policy</Link> ·{" "}
          <Link href="/refund-policy" className="text-indigo-600 hover:underline">Cancellation &amp; Refund</Link> ·{" "}
          <Link href="/shipping-policy" className="text-indigo-600 hover:underline">Shipping &amp; Delivery</Link>
        </div>
      </div>
    </div>
  );
}
