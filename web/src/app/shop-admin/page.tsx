import Link from "next/link";
import { Download } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";
import { inr } from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";
import { OpenPdfButton } from "@/components/open-pdf-button";
import { createShop, orderAction, togglePause, updateShop } from "./actions";

export const dynamic = "force-dynamic";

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

  const { data: orders } = await sb
    .from("orders")
    .select("id,order_no,status,total_paise,shop_earning_paise,collection_pin,razorpay_order_id,created_at,paid_at,order_items(id,color,paper_size,sides,copies,page_range,pages_printed,documents(original_name,storage_path))")
    .eq("shop_id", shop.id)
    .neq("status", "pending_payment")
    .order("created_at", { ascending: false })
    .limit(50);

  const { data: agents } = await sb.from("print_agents").select("last_heartbeat_at").eq("shop_id", shop.id).eq("revoked", false);
  const hb = Math.max(0, ...(agents ?? []).map((a) => (a.last_heartbeat_at ? new Date(a.last_heartbeat_at).getTime() : 0)));
  const online = Date.now() - hb < 45_000;
  const paid = (orders ?? []).filter((o) => !["payment_failed", "cancelled", "refunded", "refund_initiated"].includes(o.status));
  const today = new Date().toDateString(), month = new Date().getMonth();
  const sum = (f: (d: Date) => boolean) => paid.filter((o) => o.paid_at && f(new Date(o.paid_at))).reduce((s, o) => s + o.shop_earning_paise, 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{shop.name}</h1>
          <div className="mt-1 flex items-center gap-2 text-sm">
            <span className="badge">{shop.status}</span>
            <Link href={`/shop/${shop.slug}`} className="text-indigo-600 hover:underline">/shop/{shop.slug}</Link>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {shop.status === "approved" && (
            <a className="btn" href="/api/shop-admin/agent-download">
              <Download className="h-4 w-4" /> Download Print Agent
            </a>
          )}
          <Link className="btn-ghost" href="/shop-admin/pricing">Pricing</Link>
          <Link className="btn-ghost" href="/shop-admin/qr">QR code</Link>
          <Link className="btn-ghost" href="/shop-admin/printers">Printers</Link>
        </div>
      </div>

      {shop.status !== "approved" && (
        <div className="card mt-4 text-amber-800">Your shop is {shop.status}. It will appear to customers once an admin approves it.</div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        <div className="card"><p className="text-sm text-slate-500">Today</p><p className="text-xl font-bold">{inr(sum((d) => d.toDateString() === today))}</p></div>
        <div className="card"><p className="text-sm text-slate-500">This month</p><p className="text-xl font-bold">{inr(sum((d) => d.getMonth() === month))}</p></div>
        <div className="card"><p className="text-sm text-slate-500">Print Agent</p><p className={`text-xl font-bold ${online ? "text-green-600" : "text-red-600"}`}>{online ? "Online" : "Offline"}</p></div>
        <form action={togglePause} className="card"><p className="text-sm text-slate-500">Auto printing</p><button className="btn-ghost mt-1 w-full">{shop.auto_print_paused ? "Resume" : "Pause"}</button></form>
      </div>

      {shop.status === "approved" && (
        <div className={`card mt-4 ${online ? "" : "border-indigo-200 bg-indigo-50/50"}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold text-slate-900">
                {online ? "Print Agent Connected" : "Connect Your Shop Printer (1-Click Windows App)"}
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {online
                  ? "Need to install the Print Agent on another shop computer? Download a fresh pre-configured installer anytime."
                  : "No technical setup needed — just download, extract, and double-click. Your shop pairs automatically."}
              </p>
            </div>
            <a href="/api/shop-admin/agent-download" className="btn shrink-0">
              <Download className="h-4 w-4" /> Download Print Agent for Windows (.zip)
            </a>
          </div>
          {!online && (
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-xl border border-indigo-100 bg-white p-3">
                <p className="font-semibold text-indigo-700">1. Download &amp; Extract</p>
                <p className="mt-0.5 text-xs text-slate-600">Right-click the downloaded ZIP file and click &ldquo;Extract All&hellip;&rdquo;.</p>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-white p-3">
                <p className="font-semibold text-indigo-700">2. Double-Click Start</p>
                <p className="mt-0.5 text-xs text-slate-600">Run <b>Start-SahilPrint-Agent.bat</b>. It installs everything &amp; connects your shop automatically.</p>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-white p-3">
                <p className="font-semibold text-indigo-700">3. Automatic Printing</p>
                <p className="mt-0.5 text-xs text-slate-600">Status turns <b>Online</b> above and every paid order prints on your default printer.</p>
              </div>
            </div>
          )}
        </div>
      )}

      <h2 className="mt-8 text-lg font-semibold">Orders</h2>
      <div className="mt-3 space-y-4">
        {orders?.map((o) => {
          const isTest = Boolean(o.razorpay_order_id?.startsWith("test_ord_"));
          const items = (o.order_items ?? []) as unknown as Array<{
            id: string;
            color: string;
            paper_size: string;
            sides: string;
            copies: number;
            page_range: string | null;
            pages_printed: number;
            documents: { original_name: string; storage_path: string };
          }>;
          return (
            <div key={o.id} className="card space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{o.order_no}</p>
                    <StatusBadge status={o.status} />
                    {isTest && <span className="badge !bg-amber-100 !text-amber-800">Test</span>}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-600">
                    PIN <b className="font-mono">{o.collection_pin}</b> · Total {inr(o.total_paise)} (Shop earns {inr(o.shop_earning_paise)}) · {new Date(o.created_at).toLocaleString()}
                  </p>
                </div>
              </div>

              {items.length > 0 && (
                <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm">
                  {items.map((it) => (
                    <div key={it.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <b>{it.documents.original_name}</b> — {it.color === "bw" ? "B&W" : "Colour"}, {it.paper_size}, {it.sides}, ×{it.copies}
                        {it.page_range ? ` (p.${it.page_range})` : ""} ({it.pages_printed} pg)
                      </span>
                      <OpenPdfButton storagePath={it.documents.storage_path} />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {["paid", "queued", "sent_to_agent", "printing", "print_failed"].includes(o.status) && (
                  <form action={orderAction} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs">
                    <input type="hidden" name="id" value={o.id} />
                    <span className="font-semibold text-amber-900">Simulator:</span>
                    {["paid", "queued", "print_failed"].includes(o.status) && (
                      <button name="action" value="simulate_sent" className="rounded-lg bg-white px-2 py-1 font-medium text-slate-700 shadow-xs hover:bg-slate-50">Sent to Agent</button>
                    )}
                    {["paid", "queued", "sent_to_agent", "print_failed"].includes(o.status) && (
                      <button name="action" value="simulate_printing" className="rounded-lg bg-white px-2 py-1 font-medium text-indigo-700 shadow-xs hover:bg-indigo-50">Printing</button>
                    )}
                    {["paid", "queued", "sent_to_agent", "printing"].includes(o.status) && (
                      <>
                        <button name="action" value="simulate_ready" className="rounded-lg bg-green-600 px-2 py-1 font-medium text-white hover:bg-green-700">Ready</button>
                        <button name="action" value="simulate_fail" className="rounded-lg bg-white px-2 py-1 font-medium text-red-700 shadow-xs hover:bg-red-50">Fail</button>
                      </>
                    )}
                  </form>
                )}

                {o.status === "ready_for_collection" && (
                  <form action={orderAction} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={o.id} />
                    <input
                      name="pin"
                      maxLength={4}
                      placeholder="PIN"
                      defaultValue={o.collection_pin}
                      className="input !w-24 !py-1.5 font-mono text-center"
                    />
                    <button name="action" value="collected" className="btn !py-1.5">Mark collected</button>
                  </form>
                )}

                <form action={orderAction} className="flex gap-2">
                  <input type="hidden" name="id" value={o.id} />
                  {["print_failed", "ready_for_collection"].includes(o.status) && (
                    <button name="action" value="retry" className="btn-ghost !py-1.5">Reprint</button>
                  )}
                  {["paid", "queued", "sent_to_agent", "print_failed", "ready_for_collection"].includes(o.status) && (
                    <button name="action" value="refund" className="btn-ghost !py-1.5">Refund</button>
                  )}
                </form>
              </div>
            </div>
          );
        })}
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
