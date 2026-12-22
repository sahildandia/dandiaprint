import Link from "next/link";
import { MapPin } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export default async function Shops({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const sb = await createClient();
  let query = sb.from("shops").select("slug,name,address,city,accepting_orders").eq("status", "approved").order("name");
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,]/g, "")}%,city.ilike.%${q.replace(/[%,]/g, "")}%`);
  const { data: shops } = await query;
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold">Find printing shops</h1>
      <form className="mt-4 flex gap-2"><input name="q" defaultValue={q} placeholder="Search by name or city" className="input max-w-sm" /><button className="btn">Search</button></form>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shops?.map((s) => (
          <Link key={s.slug} href={`/shop/${s.slug}`} className="card transition hover:shadow-md">
            <h2 className="font-semibold">{s.name}</h2>
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><MapPin className="h-4 w-4" />{s.address}, {s.city}</p>
            <span className={`badge mt-3 ${s.accepting_orders ? "!bg-green-100 !text-green-700" : ""}`}>{s.accepting_orders ? "Open" : "Closed"}</span>
          </Link>
        ))}
        {!shops?.length && <p className="text-slate-600">No shops found.</p>}
      </div>
    </div>
  );
}
