import Link from "next/link";
import { redirect } from "next/navigation";
import { MapPin, QrCode } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export default async function Shops({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const sb = await createClient();
  let query = sb.from("shops").select("slug,name,address,city,accepting_orders").eq("status", "approved").order("name");
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,]/g, "")}%,city.ilike.%${q.replace(/[%,]/g, "")}%`);
  const { data: shops } = await query;

  async function jumpToShop(fd: FormData) {
    "use server";
    const slug = String(fd.get("slug") ?? "").trim().toLowerCase().replace(/^.*\/shop\//, "");
    if (slug && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) redirect(`/shop/${slug}`);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold">Find printing shops</h1>
      <div className="mt-4 flex flex-wrap gap-3">
        <form className="flex flex-1 gap-2 min-w-[260px]">
          <input name="q" defaultValue={q} placeholder="Search by name or city" className="input max-w-sm" />
          <button className="btn">Search</button>
        </form>
        <form action={jumpToShop} className="flex gap-2">
          <input name="slug" placeholder="QR shop code (e.g. abc-xerox)" className="input w-56" />
          <button className="btn-ghost"><QrCode className="h-4 w-4" /> Open</button>
        </form>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shops?.map((s) => (
          <Link key={s.slug} href={`/shop/${s.slug}`} className="card transition hover:shadow-md">
            <h2 className="font-semibold">{s.name}</h2>
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><MapPin className="h-4 w-4" />{s.address}, {s.city}</p>
            <div className="mt-3 flex items-center justify-between">
              <span className={`badge ${s.accepting_orders ? "!bg-green-100 !text-green-700" : ""}`}>{s.accepting_orders ? "Open" : "Closed"}</span>
              <span className="text-xs font-mono text-slate-400">/{s.slug}</span>
            </div>
          </Link>
        ))}
        {!shops?.length && <p className="text-slate-600">No shops found.</p>}
      </div>
    </div>
  );
}
