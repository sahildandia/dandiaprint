import Link from "next/link";
import { ChevronRight, FileText, Plus, Printer } from "lucide-react";
import { inr } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/status-badge";

export const dynamic = "force-dynamic";

export default async function CustomerHome() {
  const sb = await createClient();
  const { data: orders } = await sb
    .from("orders")
    .select("id,order_no,status,total_paise,collection_pin,created_at,shops(name)")
    .order("created_at", { ascending: false })
    .limit(50);

  const activeCount = (orders ?? []).filter((o) =>
    ["paid", "queued", "sent_to_agent", "printing", "ready_for_collection"].includes(o.status),
  ).length;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Your Prints</h1>
          <p className="text-xs text-slate-500">
            {activeCount > 0 ? `${activeCount} active print${activeCount > 1 ? "s" : ""} in progress` : "Track your print orders and pickup PINs"}
          </p>
        </div>
        <Link href="/shops" className="btn">
          <Plus className="h-4 w-4" /> New Print Order
        </Link>
      </div>

      <section className="panel">
        {!orders?.length ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Printer className="h-6 w-6" />
            </div>
            <p className="mt-4 text-sm font-semibold text-slate-900">No print orders yet</p>
            <p className="mt-1 text-xs text-slate-500">Find a nearby print shop, upload a PDF, and pick it up with your PIN.</p>
            <Link href="/shops" className="btn mt-4 !text-xs">Find a shop</Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {orders.map((o) => {
              const showPin = ["paid", "queued", "sent_to_agent", "printing", "ready_for_collection"].includes(o.status);
              return (
                <Link
                  key={o.id}
                  href={`/customer/orders/${o.id}`}
                  className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 sm:h-10 sm:w-10">
                      <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">{(o.shops as unknown as { name: string })?.name}</span>
                        <span className="font-mono text-xs text-slate-400">{o.order_no}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {new Date(o.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    {showPin && (
                      <div className="rounded-lg bg-indigo-50 px-2.5 py-1 text-center ring-1 ring-inset ring-indigo-100">
                        <span className="block text-[9px] font-semibold uppercase tracking-wider text-indigo-500">PIN</span>
                        <span className="font-mono text-xs font-bold tracking-wider text-indigo-700">{o.collection_pin}</span>
                      </div>
                    )}
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums text-slate-900">{inr(o.total_paise)}</p>
                      <div className="mt-0.5">
                        <StatusBadge status={o.status} />
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
