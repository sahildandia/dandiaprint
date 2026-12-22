import Link from "next/link";
import { inr } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/status-badge";

export default async function CustomerHome() {
  const sb = await createClient();
  const { data: orders } = await sb.from("orders").select("id,order_no,status,total_paise,created_at,shops(name)").order("created_at", { ascending: false }).limit(50);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold">Your orders</h1>
      <div className="mt-6 space-y-3">
        {orders?.map((o) => (
          <Link key={o.id} href={`/customer/orders/${o.id}`} className="card flex items-center justify-between transition hover:shadow-md">
            <div><p className="font-semibold">{o.order_no}</p><p className="text-sm text-slate-600">{(o.shops as unknown as { name: string })?.name} · {new Date(o.created_at).toLocaleString()}</p></div>
            <div className="text-right"><p className="font-semibold">{inr(o.total_paise)}</p><StatusBadge status={o.status} /></div>
          </Link>
        ))}
        {!orders?.length && <div className="card">No orders yet. <Link href="/shops" className="text-indigo-600">Find a shop</Link> to start printing.</div>}
      </div>
    </div>
  );
}
