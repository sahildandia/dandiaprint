import Link from "next/link";
import { createClient, getUserAndRole } from "@/lib/supabase/server";
import { inr } from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";
import { createShop, orderAction, togglePause, updateShop } from "./actions";

export default async function ShopDashboard() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("*").eq("owner_id", user!.id).maybeSingle();

  if (!shop)
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <h1 className="text-2xl font-bold">Register your shop</h1>
        <form action={async (fd) => { "use server"; await createShop(fd); }} className="card mt-6 grid gap-3">
          <div><label className="label">Shop name</label><input name="name" required className="input" /></div>
          <div><label className="label">Shop URL (sahilprint.in/shop/…)</label><input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="input" placeholder="abc-xerox" /></div>
          <div><label className="label">Address</label><input name="address" required className="input" /></div>
          <div className="grid grid-cols-2 gap-3"><div><label className="label">City</label><input name="city" required className="input" /></div><div><label className="label">Pincode</label><input name="pincode" className="input" /></div></div>
          <div><label className="label">Phone</label><input name="phone" required className="input" /></div>
          <div><label className="label">Description</label><textarea name="description" className="input" /></div>
          <button className="btn">Submit for approval</button>
        </form>
      </div>
    );

  const { data: orders } = await sb.from("orders").select("id,order_no,status,total_paise,shop_earning_paise,collection_pin,created_at,paid_at").eq("shop_id", shop.id).neq("status", "pending_payment").order("created_at", { ascending: false }).limit(50);
  const { data: agents } = await sb.from("print_agents").select("last_heartbeat_at").eq("shop_id", shop.id).eq("revoked", false);
  const hb = Math.max(0, ...(agents ?? []).map((a) => (a.last_heartbeat_at ? new Date(a.last_heartbeat_at).getTime() : 0)));
  const online = Date.now() - hb < 45_000;
  const paid = (orders ?? []).filter((o) => !["payment_failed", "cancelled", "refunded", "refund_initiated"].includes(o.status));
  const today = new Date().toDateString(), month = new Date().getMonth();
  const sum = (f: (d: Date) => boolean) => paid.filter((o) => o.paid_at && f(new Date(o.paid_at))).reduce((s, o) => s + o.shop_earning_paise, 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">{shop.name}</h1><span className="badge">{shop.status}</span></div>
        <div className="flex gap-2 text-sm">
          <Link className="btn-ghost" href="/shop-admin/pricing">Pricing</Link>
          <Link className="btn-ghost" href="/shop-admin/qr">QR code</Link>
          <Link className="btn-ghost" href="/shop-admin/printers">Printers</Link>
        </div>
      </div>
      {shop.status !== "approved" && <div className="card mt-4 text-amber-800">Your shop is {shop.status}. It will appear to customers once an admin approves it.</div>}
      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        <div className="card"><p className="text-sm text-slate-500">Today</p><p className="text-xl font-bold">{inr(sum((d) => d.toDateString() === today))}</p></div>
        <div className="card"><p className="text-sm text-slate-500">This month</p><p className="text-xl font-bold">{inr(sum((d) => d.getMonth() === month))}</p></div>
        <div className="card"><p className="text-sm text-slate-500">Print Agent</p><p className={`text-xl font-bold ${online ? "text-green-600" : "text-red-600"}`}>{online ? "Online" : "Offline"}</p></div>
        <form action={togglePause} className="card"><p className="text-sm text-slate-500">Auto printing</p><button className="btn-ghost mt-1 w-full">{shop.auto_print_paused ? "Resume" : "Pause"}</button></form>
      </div>
      {!online && shop.status === "approved" && <p className="mt-3 text-sm text-red-600">Print Agent is offline. Paid orders will wait in the queue until it reconnects.</p>}

      <h2 className="mt-8 text-lg font-semibold">Orders</h2>
      <div className="mt-3 space-y-3">
        {orders?.map((o) => (
          <div key={o.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-semibold">{o.order_no} <StatusBadge status={o.status} /></p><p className="text-sm text-slate-600">PIN {o.collection_pin} · {inr(o.total_paise)} · {new Date(o.created_at).toLocaleString()}</p></div>
            <form action={orderAction} className="flex gap-2">
              <input type="hidden" name="id" value={o.id} />
              {o.status === "ready_for_collection" && <button name="action" value="collected" className="btn">Mark collected</button>}
              {["print_failed", "ready_for_collection"].includes(o.status) && <button name="action" value="retry" className="btn-ghost">Reprint</button>}
              {["print_failed", "queued", "sent_to_agent"].includes(o.status) && <button name="action" value="refund" className="btn-ghost">Refund</button>}
            </form>
          </div>
        ))}
        {!orders?.length && <p className="text-slate-600">No orders yet.</p>}
      </div>

      <h2 className="mt-8 text-lg font-semibold">Shop profile</h2>
      <form action={updateShop} className="card mt-3 grid gap-3 sm:grid-cols-2">
        <input name="name" defaultValue={shop.name} className="input" /><input name="phone" defaultValue={shop.phone} className="input" />
        <input name="address" defaultValue={shop.address} className="input" /><input name="city" defaultValue={shop.city} className="input" />
        <textarea name="description" defaultValue={shop.description ?? ""} className="input sm:col-span-2" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="accepting_orders" defaultChecked={shop.accepting_orders} /> Accepting orders</label>
        <button className="btn sm:col-span-2">Save</button>
      </form>
    </div>
  );
}
