import Link from "next/link";
import { QrCode, Upload, CreditCard, Printer, Store, ShieldCheck } from "lucide-react";

const steps = [
  { icon: QrCode, t: "Scan", d: "Scan the QR code at your local print shop." },
  { icon: Upload, t: "Upload & customize", d: "Add PDFs or JPEG photos (including Front & Back ID cards) and pick settings." },
  { icon: CreditCard, t: "Pay online", d: "See the exact price and pay securely with Razorpay." },
  { icon: Printer, t: "Auto print", d: "Your file prints automatically on the shop's printer." },
];

export default function Home() {
  return (
    <>
      <section className="mx-auto max-w-6xl px-4 py-12 text-center sm:py-20">
        <span className="badge max-w-full whitespace-normal text-center">No signup needed · Scan → Upload → Pay → Print</span>
        <h1 className="mx-auto mt-4 max-w-3xl text-3xl font-bold tracking-tight text-slate-900 sm:mt-5 sm:text-5xl lg:text-6xl">
          Print from any local shop, <span className="text-indigo-600">without the queue.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-slate-600 sm:mt-5 sm:text-lg">
          No account required for customers. Scan a shop&apos;s QR code, upload PDF or JPEG files, pay online, and pick up your printout.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-2.5 sm:mt-8 sm:flex-row sm:gap-3">
          <Link href="/shops" className="btn w-full sm:w-auto">Find a shop</Link>
          <Link href="/register" className="btn-ghost w-full sm:w-auto">Register your shop</Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-3.5 px-4 pb-12 sm:grid-cols-2 sm:gap-4 sm:pb-16 lg:grid-cols-4">
        {steps.map((s, i) => (
          <div key={s.t} className="card !p-4 sm:!p-5">
            <s.icon className="h-5 w-5 text-indigo-600 sm:h-6 sm:w-6" />
            <h3 className="mt-3 font-semibold text-slate-900">{i + 1}. {s.t}</h3>
            <p className="mt-1 text-sm text-slate-600">{s.d}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto grid max-w-6xl gap-3.5 px-4 pb-16 sm:grid-cols-2 sm:gap-4 sm:pb-24">
        <div className="card !p-4 sm:!p-5">
          <Store className="h-5 w-5 text-indigo-600 sm:h-6 sm:w-6" />
          <h3 className="mt-3 font-semibold text-slate-900">For shopkeepers</h3>
          <p className="mt-1 text-sm text-slate-600">Set your own prices, get a unique QR code and let the Print Agent handle every job automatically.</p>
        </div>
        <div className="card !p-4 sm:!p-5">
          <ShieldCheck className="h-5 w-5 text-indigo-600 sm:h-6 sm:w-6" />
          <h3 className="mt-3 font-semibold text-slate-900">Private &amp; secure</h3>
          <p className="mt-1 text-sm text-slate-600">Documents are stored privately and deleted automatically after printing.</p>
        </div>
      </section>
    </>
  );
}
