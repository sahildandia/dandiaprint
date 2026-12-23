import Link from "next/link";
import { Download, ExternalLink, FileUp, IndianRupee, LayoutList, Printer, QrCode, Store } from "lucide-react";

const TABS = [
  { key: "orders", label: "Orders", href: "/shop-admin", icon: LayoutList },
  { key: "print", label: "Print", href: "/shop-admin/print", icon: FileUp },
  { key: "pricing", label: "Pricing", href: "/shop-admin/pricing", icon: IndianRupee },
  { key: "printers", label: "Printers", href: "/shop-admin/printers", icon: Printer },
  { key: "qr", label: "QR", href: "/shop-admin/qr", icon: QrCode },
] as const;

export function ShopAdminNav({
  shopName,
  slug,
  status,
  active,
}: {
  shopName: string;
  slug: string;
  status: string;
  active: (typeof TABS)[number]["key"];
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">{shopName}</h1>
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset ${
                  status === "approved"
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-200/80"
                    : status === "pending"
                      ? "bg-amber-50 text-amber-700 ring-amber-200/80"
                      : "bg-red-50 text-red-700 ring-red-200/80"
                }`}
              >
                {status}
              </span>
            </div>
            <Link
              href={`/shop/${slug}`}
              className="inline-flex max-w-full items-center gap-1 truncate text-xs text-slate-500 transition hover:text-indigo-600"
            >
              <span className="truncate">/shop/{slug}</span> <ExternalLink className="h-3 w-3 shrink-0" />
            </Link>
          </div>
        </div>

        {status === "approved" && (
          <a
            href="/api/shop-admin/agent-download"
            className="btn-ghost shrink-0 !px-2.5 !py-1.5 !text-xs sm:hidden"
            title="Download Windows Print Agent"
          >
            <Download className="h-3.5 w-3.5 text-indigo-600" />
            Agent
          </a>
        )}
      </div>

      <div className="flex items-center gap-2">
        <nav className="grid w-full grid-cols-5 rounded-xl border border-slate-200/80 bg-white p-1 text-[11px] font-medium shadow-2xs sm:flex sm:w-auto sm:text-xs">
          {TABS.map(({ key, label, href, icon: Icon }) => (
            <Link
              key={key}
              href={href}
              className={`inline-flex flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-1.5 transition sm:flex-row sm:gap-1.5 sm:px-3 ${
                active === key
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>

        {status === "approved" && (
          <a
            href="/api/shop-admin/agent-download"
            className="btn-ghost hidden shrink-0 whitespace-nowrap !px-3 !py-2 !text-xs sm:inline-flex"
            title="Download pre-configured Windows Print Agent"
          >
            <Download className="h-3.5 w-3.5 text-indigo-600" />
            <span className="hidden md:inline">Windows Agent</span>
          </a>
        )}
      </div>
    </div>
  );
}
