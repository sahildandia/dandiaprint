import { createClient } from "@/lib/supabase/server";
import { inr } from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";
import { adminRefund, saveSettings, setShopStatus, setSuspended } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const db = await createClient(); // guarded by proxy.ts (role=admin) + RLS is_admin()
  const [{ data: shops }, { data: users }, { data: orders }, { data: settings }, { data: agents }] = await Promise.all([
    db.from("shops").select("id,name,city,status,profiles(full_name)").order("created_at", { ascending: false }),
    db.from("profiles").select("id,full_name,role,suspended").order("created_at", { ascending: false }).limit(100),
    db.from("orders").select("id,order_no,status,total_paise,commission_paise,created_at,shops(name)").order("created_at", { ascending: false }).limit(100),
    db.from("platform_settings").select("key,value"),
    db.from("print_agents").select("id,name,last_heartbeat_at,shops(name)").eq("revoked", false),
  ]);
  const s = Object.fromEntries((settings ?? []).map((r) => [r.key, r.value]));
  const revenue = (orders ?? []).filter((o) => ["paid","queued","sent_to_agent","printing","ready_for_collection","collected"].includes(o.status));
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-10">
      <h1 className="text-3xl font-bold">Admin</h1>
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="card"><p className="text-sm text-slate-500">Gross volume</p><p className="text-xl font-bold">{inr(revenue.reduce((a, o) => a + o.total_paise, 0))}</p></div>
        <div className="card"><p className="text-sm text-slate-500">Commission</p><p className="text-xl font-bold">{inr(revenue.reduce((a, o) => a + o.commission_paise, 0))}</p></div>
        <div className="card"><p className="text-sm text-slate-500">Shops</p><p className="text-xl font-bold">{shops?.length ?? 0}</p></div>
        <div className="card"><p className="text-sm text-slate-500">Orders</p><p className="text-xl font-bold">{orders?.length ?? 0}</p></div>
      </div>

      <section><h2 className="text-lg font-semibold">Shops</h2><div className="mt-3 space-y-2">
        {shops?.map((sh) => (
          <form key={sh.id} action={setShopStatus} className="card flex flex-wrap items-center justify-between gap-2 text-sm">
            <span><b>{sh.name}</b> · {sh.city} · <span className="badge">{sh.status}</span></span>
            <input type="hidden" name="id" value={sh.id} />
            <span className="flex gap-2">
              {sh.status !== "approved" && <button name="status" value="approved" className="btn !py-1.5">Approve</button>}
              {sh.status === "pending" && <button name="status" value="rejected" className="btn-ghost !py-1.5">Reject</button>}
              {sh.status === "approved" && <button name="status" value="suspended" className="btn-ghost !py-1.5">Suspend</button>}
            </span>
          </form>
        ))}</div></section>

      <section><h2 className="text-lg font-semibold">Print agents</h2><div className="mt-3 space-y-2">
        {agents?.map((a) => { const on = a.last_heartbeat_at && Date.now() - new Date(a.last_heartbeat_at).getTime() < 45_000;
          return <div key={a.id} className="card text-sm">{(a.shops as unknown as { name: string })?.name} — {a.name} <span className={on ? "text-green-600" : "text-red-600"}>● {on ? "online" : "offline"}</span></div>; })}
        {!agents?.length && <p className="text-sm text-slate-600">No active agents paired yet.</p>}</div></section>

      <section><h2 className="text-lg font-semibold">Orders & payments</h2><div className="mt-3 space-y-2">
        {orders?.map((o) => (
          <form key={o.id} action={adminRefund} className="card flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{o.order_no} · {(o.shops as unknown as { name: string })?.name} · {inr(o.total_paise)} <StatusBadge status={o.status} /></span>
            <input type="hidden" name="id" value={o.id} />
            {["paid","queued","sent_to_agent","print_failed","ready_for_collection"].includes(o.status) && <button className="btn-ghost !py-1.5">Refund</button>}
          </form>
        ))}
        {!orders?.length && <p className="text-sm text-slate-600">No orders yet.</p>}</div></section>

      <section><h2 className="text-lg font-semibold">Users</h2><div className="mt-3 space-y-2">
        {users?.map((u) => (
          <form key={u.id} action={setSuspended} className="card flex items-center justify-between text-sm">
            <span>{u.full_name ?? u.id.slice(0, 8)} · {u.role} {u.suspended && <span className="badge !bg-red-100 !text-red-700">suspended</span>}</span>
            <input type="hidden" name="id" value={u.id} />
            {u.role !== "admin" && <button name="suspend" value={u.suspended ? "0" : "1"} className="btn-ghost !py-1.5">{u.suspended ? "Reinstate" : "Suspend"}</button>}
          </form>
        ))}</div></section>

      <section><h2 className="text-lg font-semibold">Platform settings</h2>
        <form action={saveSettings} className="card mt-3 grid gap-3 sm:grid-cols-3">
          <div><label className="label">Platform fee (paise)</label><input name="platform_fee_paise" defaultValue={s.platform_fee_paise} className="input" /></div>
          <div><label className="label">Default commission %</label><input name="default_commission_percent" defaultValue={s.default_commission_percent} className="input" /></div>
          <div><label className="label">Document retention (hours)</label><input name="document_retention_hours" defaultValue={s.document_retention_hours} className="input" /></div>
          <button className="btn sm:col-span-3">Save</button>
        </form></section>
    </div>
  );
}
