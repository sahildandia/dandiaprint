"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Inbox, RefreshCw, RotateCcw, Search } from "lucide-react";
import { inr } from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";
import { OpenPdfButton } from "@/components/open-pdf-button";
import { orderAction } from "@/app/shop-admin/actions";

export interface ShopOrder {
  id: string;
  order_no: string;
  status: string;
  total_paise: number;
  shop_earning_paise: number;
  collection_pin: string;
  razorpay_order_id?: string | null;
  created_at: string;
  order_items: Array<{
    id: string;
    color: string;
    paper_size: string;
    sides: string;
    copies: number;
    page_range: string | null;
    pages_printed: number;
    documents: { original_name: string; storage_path: string };
  }>;
}

type FilterKey = "all" | "active" | "ready" | "done";

const ACTIVE_STATUSES = new Set(["paid", "queued", "sent_to_agent", "printing", "print_failed"]);
const DONE_STATUSES = new Set(["collected", "refunded", "refund_initiated", "cancelled", "payment_failed"]);

export function ShopOrdersList({ orders }: { orders: ShopOrder[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const t = setInterval(() => router.refresh(), 8000);
    return () => clearInterval(t);
  }, [router]);

  const counts = useMemo(
    () => ({
      all: orders.length,
      active: orders.filter((o) => ACTIVE_STATUSES.has(o.status)).length,
      ready: orders.filter((o) => o.status === "ready_for_collection").length,
      done: orders.filter((o) => DONE_STATUSES.has(o.status)).length,
    }),
    [orders],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === "active" && !ACTIVE_STATUSES.has(o.status)) return false;
      if (filter === "ready" && o.status !== "ready_for_collection") return false;
      if (filter === "done" && !DONE_STATUSES.has(o.status)) return false;
      if (!q) return true;
      return (
        o.order_no.toLowerCase().includes(q) ||
        o.collection_pin.includes(q) ||
        o.order_items.some((i) => i.documents.original_name.toLowerCase().includes(q))
      );
    });
  }, [orders, filter, query]);

  function manualRefresh() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 500);
  }

  return (
    <section className="panel">
      {/* Clean toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
          {(
            [
              ["all", "All"],
              ["active", "Printing"],
              ["ready", "Ready"],
              ["done", "Done"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
                filter === key
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
            >
              {label}
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  filter === key ? "bg-white/20 text-white" : "bg-slate-200/70 text-slate-600"
                }`}
              >
                {counts[key]}
              </span>
            </button>
          ))}
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-52">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search PIN, order, file…"
              className="input !py-1.5 !pl-8 !text-xs"
            />
          </div>
          <button
            type="button"
            onClick={manualRefresh}
            className="btn-ghost shrink-0 !px-2.5 !py-1.5 !text-xs"
            title="Refresh orders"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Orders list */}
      {!visible.length ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
            <Inbox className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-700">
            {orders.length ? "No matching orders" : "No print orders yet"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {orders.length
              ? "Try switching filters or clearing your search."
              : "New paid orders will appear here automatically and print right away."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {visible.map((o) => (
            <div
              key={o.id}
              className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-slate-50/60 sm:px-5 sm:py-4 md:flex-row md:items-center md:justify-between"
            >
              {/* Order + Files */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{o.order_no}</span>
                  <StatusBadge status={o.status} />
                  {o.razorpay_order_id?.startsWith("owner_print_") && (
                    <span className="badge !bg-violet-50 !text-violet-700 !ring-violet-200/80">Owner Print</span>
                  )}
                  <span className="text-xs text-slate-400">
                    {new Date(o.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>

                {o.order_items.length > 0 && (
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center">
                    {o.order_items.map((it) => (
                      <div
                        key={it.id}
                        className="flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 ring-1 ring-inset ring-slate-200/70"
                      >
                        <span className="max-w-[160px] truncate font-medium text-slate-800 sm:max-w-[200px]">{it.documents.original_name}</span>
                        <span className="text-slate-400">·</span>
                        <span>
                          {it.color === "bw" ? "B&W" : "Color"} · {it.paper_size} · {it.sides === "double" ? "2-sided" : "1-sided"} · ×{it.copies}
                          {it.page_range ? ` (p.${it.page_range})` : ""}
                        </span>
                        <OpenPdfButton storagePath={it.documents.storage_path} label="PDF" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* PIN + Earning + Primary Action */}
              <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 md:w-auto md:justify-end md:border-t-0 md:pt-0">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-slate-100 px-2.5 py-1 text-center">
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500">PIN</span>
                    <span className="font-mono text-sm font-bold tracking-wider text-slate-900">{o.collection_pin}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      {o.razorpay_order_id?.startsWith("owner_print_") ? "Cost" : "Earning"}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-slate-900">
                      {o.razorpay_order_id?.startsWith("owner_print_") ? "Free" : inr(o.shop_earning_paise)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {o.status === "ready_for_collection" && (
                    <form action={orderAction}>
                      <input type="hidden" name="id" value={o.id} />
                      <input type="hidden" name="pin" value={o.collection_pin} />
                      <button
                        name="action"
                        value="collected"
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" /> Collected
                      </button>
                    </form>
                  )}

                  {["print_failed", "ready_for_collection"].includes(o.status) && (
                    <form action={orderAction}>
                      <input type="hidden" name="id" value={o.id} />
                      <button
                        name="action"
                        value="retry"
                        className="btn-ghost !px-2.5 !py-1.5 !text-xs"
                        title="Send to printer again"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reprint
                      </button>
                    </form>
                  )}

                  {!o.razorpay_order_id?.startsWith("owner_print_") &&
                    ["paid", "queued", "sent_to_agent", "print_failed", "ready_for_collection"].includes(o.status) && (
                    <form action={orderAction}>
                      <input type="hidden" name="id" value={o.id} />
                      <button
                        name="action"
                        value="refund"
                        className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                      >
                        Refund
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
