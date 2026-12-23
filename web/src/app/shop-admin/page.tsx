import { Calendar, Download, Inbox, IndianRupee, Pause, Play, Printer, Settings2 } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";
import { inr } from "@/lib/pricing";
import { ShopAdminNav } from "@/components/shop-admin-nav";
import { ShopOrdersList, type ShopOrder } from "@/components/shop-orders-list";
import { createShop, togglePause, updateShop } from "./actions";

export const dynamic = "force-dynamic";

export default async function ShopDashboard() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("*").eq("owner_id", user!.id).maybeSingle();

  if (!shop)
    return (
      <div className="mx-auto max-w-lg px-4 py-10">
        <div className="card">
          <h1 className="text-xl font-bold text-slate-900">Register your shop</h1>
          <p className="mt-1 text-sm text-slate-500">Set up your shop profile to start receiving automatic print orders.</p>
          <form action={async (fd) => { "use server"; await createShop(fd); }} className="mt-5 grid gap-3.5">
            <div><label className="label">Shop name</label><input name="name" required className="input" placeholder="e.g. Subash Print Center" /></div>
            <div><label className="label">Shop URL (/shop/…)</label><input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="input" placeholder="my-print-shop" /></div>
            <div><label className="label">Address</label><input name="address" required className="input" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">City</label><input name="city" required className="input" /></div>
              <div><label className="label">Pincode</label><input name="pincode" className="input" /></div>
            </div>
            <div><label className="label">Phone</label><input name="phone" required className="input" /></div>
            <div><label className="label">Description</label><textarea name="description" rows={2} className="input" /></div>
            <button className="btn mt-1">Submit for approval</button>
          </form>
        </div>
      </div>
    );

  const [{ data: orders }, { data: agents }] = await Promise.all([
    sb
      .from("orders")
      .select("id,order_no,status,total_paise,shop_earning_paise,collection_pin,razorpay_order_id,created_at,paid_at,order_items(id,color,paper_size,sides,copies,page_range,pages_printed,documents(original_name,storage_path))")
      .eq("shop_id", shop.id)
      .neq("status", "pending_payment")
      .order("created_at", { ascending: false })
      .limit(50),
    sb.from("print_agents").select("last_heartbeat_at").eq("shop_id", shop.id).eq("revoked", false),
  ]);

  const hb = Math.max(0, ...(agents ?? []).map((a) => (a.last_heartbeat_at ? new Date(a.last_heartbeat_at).getTime() : 0)));
  const online = Date.now() - hb < 45_000;
  const paid = (orders ?? []).filter((o) => !["payment_failed", "cancelled", "refunded", "refund_initiated"].includes(o.status));
  const activeCount = (orders ?? []).filter((o) => ["paid", "queued", "sent_to_agent", "printing", "ready_for_collection", "print_failed"].includes(o.status)).length;
  const today = new Date().toDateString();
  const month = new Date().getMonth();
  const sum = (f: (d: Date) => boolean) =>
    paid.filter((o) => o.paid_at && f(new Date(o.paid_at))).reduce((s, o) => s + o.shop_earning_paise, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7">
      <ShopAdminNav shopName={shop.name} slug={shop.slug} status={shop.status} active="orders" />

      {shop.status !== "approved" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your shop is currently <b className="capitalize">{shop.status}</b>. Customers can order once an admin approves it.
        </div>
      )}

      {/* Clean 4-Card Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card flex items-center gap-3 !p-3.5 sm:!p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 sm:h-10 sm:w-10">
            <IndianRupee className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Today</p>
            <p className="truncate text-lg font-bold tabular-nums text-slate-900 sm:text-xl">{inr(sum((d) => d.toDateString() === today))}</p>
          </div>
        </div>

        <div className="card flex items-center gap-3 !p-3.5 sm:!p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 sm:h-10 sm:w-10">
            <Calendar className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">This Month</p>
            <p className="truncate text-lg font-bold tabular-nums text-slate-900 sm:text-xl">{inr(sum((d) => d.getMonth() === month))}</p>
          </div>
        </div>

        <div className="card flex items-center gap-3 !p-3.5 sm:!p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 sm:h-10 sm:w-10">
            <Inbox className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Active</p>
            <p className="text-lg font-bold tabular-nums text-slate-900 sm:text-xl">{activeCount}</p>
          </div>
        </div>

        <div className="card flex items-center justify-between gap-2 !p-3.5 sm:!p-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${online ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-500"}`}>
              <Printer className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Agent</p>
              <p className={`truncate text-sm font-semibold ${online ? "text-emerald-700" : "text-red-600"}`}>
                {online ? (shop.auto_print_paused ? "Paused" : "Online") : "Offline"}
              </p>
            </div>
          </div>
          <form action={togglePause} className="shrink-0">
            <button
              className="btn-ghost !px-2 !py-1.5 !text-xs"
              title={shop.auto_print_paused ? "Resume auto-printing" : "Pause auto-printing"}
            >
              {shop.auto_print_paused ? <Play className="h-3.5 w-3.5 text-emerald-600" /> : <Pause className="h-3.5 w-3.5 text-slate-500" />}
            </button>
          </form>
        </div>
      </div>

      {/* Subtle Offline Prompt */}
      {shop.status === "approved" && !online && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/60 px-5 py-3.5">
          <div>
            <p className="text-sm font-semibold text-slate-900">Your Print Agent is offline</p>
            <p className="text-xs text-slate-600">Start <b>SahilPrint Agent</b> on your shop PC, or download the 1-click installer.</p>
          </div>
          <a href="/api/shop-admin/agent-download" className="btn !px-3.5 !py-2 !text-xs">
            <Download className="h-3.5 w-3.5" /> Download Windows Agent
          </a>
        </div>
      )}

      {/* Live Interactive Orders Workspace */}
      <ShopOrdersList orders={(orders ?? []) as unknown as ShopOrder[]} />

      {/* Clean Collapsible Shop Settings */}
      <details className="panel group">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50/70">
          <span className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-slate-400" /> Shop Details &amp; Availability
          </span>
          <span className="text-xs text-slate-400 group-open:hidden">Edit</span>
          <span className="hidden text-xs text-slate-400 group-open:inline">Close</span>
        </summary>
        <form action={updateShop} className="grid gap-3.5 border-t border-slate-100 p-5 sm:grid-cols-2">
          <div><label className="label">Shop name</label><input name="name" defaultValue={shop.name} className="input" /></div>
          <div><label className="label">Phone</label><input name="phone" defaultValue={shop.phone} className="input" /></div>
          <div><label className="label">Address</label><input name="address" defaultValue={shop.address} className="input" /></div>
          <div><label className="label">City</label><input name="city" defaultValue={shop.city} className="input" /></div>
          <div className="sm:col-span-2"><label className="label">Description</label><textarea name="description" rows={2} defaultValue={shop.description ?? ""} className="input" /></div>
          <div className="flex items-center justify-between pt-1 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="accepting_orders" defaultChecked={shop.accepting_orders} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
              Accepting new orders
            </label>
            <button className="btn !px-4 !py-2 !text-xs">Save changes</button>
          </div>
        </form>
      </details>
    </div>
  );
}
