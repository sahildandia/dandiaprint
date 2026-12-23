import Link from "next/link";
import { redirect } from "next/navigation";
import { MapPin, QrCode, Search } from "lucide-react";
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
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Find printing shops</h1>
      <p className="mt-1 text-xs text-slate-500 sm:text-sm">Choose a nearby shop or enter its QR code to start printing.</p>

      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <form className="flex w-full gap-2 sm:flex-1">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input name="q" defaultValue={q} placeholder="Search by name or city" className="input !pl-9" />
          </div>
          <button className="btn shrink-0">Search</button>
        </form>

        <form action={jumpToShop} className="flex w-full gap-2 sm:w-auto">
          <input name="slug" placeholder="Shop QR code" className="input min-w-0 flex-1 sm:w-48" />
          <button className="btn-ghost shrink-0">
            <QrCode className="h-4 w-4" /> Open
          </button>
        </form>
      </div>

      <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {shops?.map((s) => (
          <Link key={s.slug} href={`/shop/${s.slug}`} className="card !p-4 transition hover:border-indigo-200 hover:shadow-md">
            <h2 className="truncate font-semibold text-slate-900">{s.name}</h2>
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
              <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate">{s.address}, {s.city}</span>
            </p>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className={`badge ${s.accepting_orders ? "!bg-emerald-50 !text-emerald-700 !ring-emerald-200/80" : ""}`}>
                {s.accepting_orders ? "Open" : "Closed"}
              </span>
              <span className="truncate font-mono text-xs text-slate-400">/{s.slug}</span>
            </div>
          </Link>
        ))}
        {!shops?.length && <p className="text-sm text-slate-500">No shops found.</p>}
      </div>
    </div>
  );
}
