import { Save } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";
import { ShopAdminNav } from "@/components/shop-admin-nav";
import { savePricing } from "../actions";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { color: "bw", sides: "single", label: "B&W · 1-Sided" },
  { color: "bw", sides: "double", label: "B&W · 2-Sided" },
  { color: "color", sides: "single", label: "Color · 1-Sided" },
  { color: "color", sides: "double", label: "Color · 2-Sided" },
] as const;

export default async function Pricing() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("id,name,slug,status").eq("owner_id", user!.id).single();
  const { data: rows } = await sb.from("shop_pricing").select("*").eq("shop_id", shop!.id);
  const val = (c: string, s: string, d: string) => {
    const r = rows?.find((x) => x.color === c && x.paper_size === s && x.sides === d);
    return r ? (r.price_per_page_paise / 100).toString() : "";
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:py-7">
      <ShopAdminNav shopName={shop!.name} slug={shop!.slug} status={shop!.status} active="pricing" />

      <form action={savePricing} className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Per-Page Pricing (₹)</h2>
            <p className="text-xs text-slate-500">Leave blank to hide an option from customers.</p>
          </div>
          <button className="btn !px-4 !py-2 !text-xs">
            <Save className="h-3.5 w-3.5" /> Save pricing
          </button>
        </div>

        {/* Desktop header row */}
        <div className="hidden border-b border-slate-100 px-5 py-2.5 text-xs font-medium text-slate-500 md:grid md:grid-cols-[88px_repeat(4,1fr)] md:gap-3">
          <span>Paper Size</span>
          {COLUMNS.map((c) => (
            <span key={c.label}>{c.label}</span>
          ))}
        </div>

        {/* Responsive rows: mobile 2x2 cards, desktop 5-col table */}
        <div className="divide-y divide-slate-100">
          {["A4", "A3", "A5", "Letter", "Legal"].map((size) => (
            <div
              key={size}
              className="grid grid-cols-2 gap-2.5 p-4 transition hover:bg-slate-50/40 md:grid-cols-[88px_repeat(4,1fr)] md:items-center md:gap-3 md:px-5 md:py-3"
            >
              <div className="col-span-2 text-sm font-semibold text-slate-900 md:col-span-1">{size}</div>
              {COLUMNS.map((col) => (
                <div key={`${col.color}_${col.sides}`}>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500 md:hidden">{col.label}</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">₹</span>
                    <input
                      name={`${col.color}_${size}_${col.sides}`}
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="—"
                      defaultValue={val(col.color, size, col.sides)}
                      className="input !py-1.5 !pl-7 tabular-nums"
                    />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </form>
    </div>
  );
}
