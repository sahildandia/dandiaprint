import Link from "next/link";
import { QrCode, Upload, CreditCard, Printer, Store, ShieldCheck } from "lucide-react";

const steps = [
  { icon: QrCode, t: "Scan", d: "Scan the QR code at your local print shop." },
  { icon: Upload, t: "Upload & customize", d: "Add PDFs, pick colour, size, sides and copies." },
  { icon: CreditCard, t: "Pay online", d: "See the exact price and pay securely with Razorpay." },
  { icon: Printer, t: "Auto print", d: "Your file prints automatically on the shop's printer." },
];

export default function Home() {
  return (
    <>
      <section className="mx-auto max-w-6xl px-4 py-20 text-center">
        <span className="badge">Scan → Upload → Pay → Print → Collect</span>
        <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-6xl">
          Print from any local shop, <span className="text-indigo-600">without the queue.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-slate-600">
          SahilPrint connects you to nearby print shops. Upload from your phone, pay online and pick up your printout.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/shops" className="btn">Find a shop</Link>
          <Link href="/register?role=shopkeeper" className="btn-ghost">Register your shop</Link>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <div key={s.t} className="card">
            <s.icon className="h-6 w-6 text-indigo-600" />
            <h3 className="mt-3 font-semibold">{i + 1}. {s.t}</h3>
            <p className="mt-1 text-sm text-slate-600">{s.d}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-24 sm:grid-cols-2">
        <div className="card"><Store className="h-6 w-6 text-indigo-600" /><h3 className="mt-3 font-semibold">For shopkeepers</h3><p className="mt-1 text-sm text-slate-600">Set your own prices, get a unique QR code and let the Print Agent handle every job automatically.</p></div>
        <div className="card"><ShieldCheck className="h-6 w-6 text-indigo-600" /><h3 className="mt-3 font-semibold">Private & secure</h3><p className="mt-1 text-sm text-slate-600">Documents are stored privately and deleted automatically after printing.</p></div>
      </section>
    </>
  );
}
