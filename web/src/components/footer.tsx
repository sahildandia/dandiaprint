import Link from "next/link";
import { Printer } from "lucide-react";

const LINKS = [
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refund-policy", label: "Cancellation & Refund" },
  { href: "/shipping-policy", label: "Shipping & Delivery" },
  { href: "/contact", label: "Contact Us" },
];

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200/80 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Printer className="h-3.5 w-3.5" />
          </span>
          <span className="font-semibold text-slate-800">SahilPrint</span>
          <span>· © {new Date().getFullYear()} Dandia Print</span>
        </div>

        <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="whitespace-nowrap transition hover:text-indigo-600">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
