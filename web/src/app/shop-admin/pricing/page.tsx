import { getUserAndRole } from "@/lib/supabase/server";
import { savePricing } from "../actions";

export default async function Pricing() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("id").eq("owner_id", user!.id).single();
  const { data: rows } = await sb.from("shop_pricing").select("*").eq("shop_id", shop!.id);
  const val = (c: string, s: string, d: string) => {
    const r = rows?.find((x) => x.color === c && x.paper_size === s && x.sides === d);
    return r ? (r.price_per_page_paise / 100).toString() : "";
  };
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold">Pricing (₹ per page)</h1>
      <p className="text-sm text-slate-600">Leave a cell empty to not offer that combination.</p>
      <form action={savePricing} className="card mt-6 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left"><th className="p-2">Paper</th><th>B&W single</th><th>B&W double</th><th>Colour single</th><th>Colour double</th></tr></thead>
          <tbody>
            {["A4", "A3", "A5", "Letter", "Legal"].map((s) => (
              <tr key={s}><td className="p-2 font-medium">{s}</td>
                {(["bw", "color"] as const).flatMap((c) => (["single", "double"] as const).map((d) => (
                  <td key={c + d} className="p-1"><input name={`${c}_${s}_${d}`} type="number" step="0.01" min="0" defaultValue={val(c, s, d)} className="input !py-1.5" /></td>
                )))}
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn mt-4">Save pricing</button>
      </form>
    </div>
  );
}
