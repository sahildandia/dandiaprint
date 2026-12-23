import Link from "next/link";
import { IndianRupee, Layers, Printer, ShieldCheck, Store, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { inr } from "@/lib/pricing";
import { StatusBadge } from "@/components/status-badge";
import { adminRefund, saveSettings, setShopStatus, setSuspended } from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "shops", label: "Shops" },
  { key: "orders", label: "Orders" },
  { key: "users", label: "Users" },
  { key: "settings", label: "Settings" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: rawTab } = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === rawTab) ? (rawTab as TabKey) : "shops";

  const db = await createClient(); // guarded by proxy.ts (role=admin) + RLS is_admin()
  const [{ data: shops }, { data: users }, { data: orders }, { data: settings }, { data: agents }] = await Promise.all([
    db.from("shops").select("id,name,city,status,profiles(full_name)").order("created_at", { ascending: false }),
    db.from("profiles").select("id,full_name,role,suspended").order("created_at", { ascending: false }).limit(100),
    db.from("orders").select("id,order_no,status,total_paise,commission_paise,created_at,shops(name)").order("created_at", { ascending: false }).limit(100),
    db.from("platform_settings").select("key,value"),
    db.from("print_agents").select("id,name,last_heartbeat_at,shops(name)").eq("revoked", false),
  ]);

  const s = Object.fromEntries((settings ?? []).map((r) => [r.key, r.value]));
  const revenue = (orders ?? []).filter((o) =>
    ["paid", "queued", "sent_to_agent", "printing", "ready_for_collection", "collected"].includes(o.status),
  );
  const visibleUsers = (users ?? []).filter(
    (u) => u.full_name !== "Internal Storage Signer" && u.full_name !== "Walk-in Customer",
  );
  const pendingShops = (shops ?? []).filter((sh) => sh.status === "pending").length;
  const onlineAgents = (agents ?? []).filter(
    (a) => a.last_heartbeat_at && Date.now() - new Date(a.last_heartbeat_at).getTime() < 45_000,
  ).length;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7">
      {/* Header + Pill Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">Platform Admin</h1>
            <p className="text-xs text-slate-500">Manage shops, print agents, orders, and fees</p>
          </div>
        </div>

        <nav className="grid w-full grid-cols-4 rounded-xl border border-slate-200/80 bg-white p-1 text-xs font-medium shadow-2xs sm:flex sm:w-auto">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/admin?tab=${t.key}`}
              className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 transition sm:px-3.5 ${
                tab === t.key ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {t.label}
              {t.key === "shops" && pendingShops > 0 && (
                <span className={`rounded-full px-1.5 text-[10px] font-bold ${tab === t.key ? "bg-white/25 text-white" : "bg-amber-100 text-amber-800"}`}>
                  {pendingShops}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </div>

      {/* 4 Clean KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card flex items-center gap-3 !p-3.5 sm:!p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 sm:h-10 sm:w-10">
            <IndianRupee className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Volume</p>
            <p className="truncate text-lg font-bold tabular-nums text-slate-900 sm:text-xl">{inr(revenue.reduce((a, o) => a + o.total_paise, 0))}</p>
          </div>
        </div>

        <div className="card flex items-center gap-3 !p-3.5 sm:!p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 sm:h-10 sm:w-10">
            <Layers className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Commission</p>
            <p className="truncate text-lg font-bold tabular-nums text-slate-900 sm:text-xl">{inr(revenue.reduce((a, o) => a + o.commission_paise, 0))}</p>
          </div>
        </div>

        <div className="card flex items-center gap-3 !p-3.5 sm:!p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 sm:h-10 sm:w-10">
            <Store className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Shops</p>
            <p className="text-lg font-bold tabular-nums text-slate-900 sm:text-xl">{shops?.length ?? 0}</p>
          </div>
        </div>

        <div className="card flex items-center gap-3 !p-3.5 sm:!p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 sm:h-10 sm:w-10">
            <Printer className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Agents</p>
            <p className="text-lg font-bold tabular-nums text-slate-900 sm:text-xl">
              <span className="text-emerald-600">{onlineAgents}</span>
              <span className="text-sm font-normal text-slate-400"> / {agents?.length ?? 0}</span>
            </p>
          </div>
        </div>
      </div>

      {tab === "shops" && (
        <div className="space-y-5">
          <section className="panel">
            <div className="border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-sm font-semibold text-slate-900">
              Shops ({shops?.length ?? 0})
            </div>
            {!shops?.length ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">No shops registered yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {shops.map((sh) => (
                  <form key={sh.id} action={setShopStatus} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-semibold text-slate-900">{sh.name}</span>
                      <span className="text-xs text-slate-500">{sh.city}</span>
                      <span
                        className={`badge capitalize ${
                          sh.status === "approved"
                            ? "!bg-emerald-50 !text-emerald-700 !ring-emerald-200/80"
                            : sh.status === "pending"
                              ? "!bg-amber-50 !text-amber-700 !ring-amber-200/80"
                              : "!bg-red-50 !text-red-700 !ring-red-200/80"
                        }`}
                      >
                        {sh.status}
                      </span>
                    </div>
                    <input type="hidden" name="id" value={sh.id} />
                    <div className="flex gap-1.5">
                      {sh.status !== "approved" && <button name="status" value="approved" className="btn !px-3 !py-1.5 !text-xs">Approve</button>}
                      {sh.status === "pending" && <button name="status" value="rejected" className="btn-ghost !px-3 !py-1.5 !text-xs">Reject</button>}
                      {sh.status === "approved" && <button name="status" value="suspended" className="btn-ghost !px-3 !py-1.5 !text-xs">Suspend</button>}
                    </div>
                  </form>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-sm font-semibold text-slate-900">
              Connected Print Agents ({agents?.length ?? 0})
            </div>
            {!agents?.length ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">No active agents paired yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {agents.map((a) => {
                  const on = a.last_heartbeat_at && Date.now() - new Date(a.last_heartbeat_at).getTime() < 45_000;
                  return (
                    <div key={a.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                      <div>
                        <span className="font-semibold text-slate-900">{(a.shops as unknown as { name: string })?.name}</span>
                        <span className="ml-2 text-xs text-slate-500">{a.name}</span>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${on ? "text-emerald-600" : "text-red-500"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${on ? "bg-emerald-500" : "bg-red-500"}`} />
                        {on ? "Online" : "Offline"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "orders" && (
        <section className="panel">
          <div className="border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-sm font-semibold text-slate-900">
            Recent Orders ({orders?.length ?? 0})
          </div>
          {!orders?.length ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">No orders yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {orders.map((o) => (
                <form key={o.id} action={adminRefund} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-semibold text-slate-900">{o.order_no}</span>
                    <StatusBadge status={o.status} />
                    <span className="text-xs text-slate-500">{(o.shops as unknown as { name: string })?.name}</span>
                    <span className="text-xs text-slate-400">
                      {new Date(o.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums text-slate-900">{inr(o.total_paise)}</span>
                    <input type="hidden" name="id" value={o.id} />
                    {["paid", "queued", "sent_to_agent", "print_failed", "ready_for_collection"].includes(o.status) && (
                      <button className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-600">
                        Refund
                      </button>
                    )}
                  </div>
                </form>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "users" && (
        <section className="panel">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-sm font-semibold text-slate-900">
            <Users className="h-4 w-4 text-slate-400" /> Users ({visibleUsers.length})
          </div>
          <div className="divide-y divide-slate-100">
            {visibleUsers.map((u) => (
              <form key={u.id} action={setSuspended} className="flex items-center justify-between px-5 py-3.5 text-sm">
                <div className="flex items-center gap-2.5">
                  <span className="font-medium text-slate-900">{u.full_name ?? u.id.slice(0, 8)}</span>
                  <span className="badge capitalize">{u.role}</span>
                  {u.suspended && <span className="badge !bg-red-50 !text-red-700 !ring-red-200/80">Suspended</span>}
                </div>
                <input type="hidden" name="id" value={u.id} />
                {u.role !== "admin" && (
                  <button name="suspend" value={u.suspended ? "0" : "1"} className="btn-ghost !px-3 !py-1.5 !text-xs">
                    {u.suspended ? "Reinstate" : "Suspend"}
                  </button>
                )}
              </form>
            ))}
          </div>
        </section>
      )}

      {tab === "settings" && (
        <form action={saveSettings} className="panel">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/50 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Platform Settings</h2>
              <p className="text-xs text-slate-500">Global fees and document auto-cleanup schedule.</p>
            </div>
            <button className="btn !px-4 !py-2 !text-xs">Save changes</button>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-3">
            <div>
              <label className="label">Platform fee (paise)</label>
              <input name="platform_fee_paise" defaultValue={s.platform_fee_paise} className="input tabular-nums" />
            </div>
            <div>
              <label className="label">Default commission (%)</label>
              <input name="default_commission_percent" defaultValue={s.default_commission_percent} className="input tabular-nums" />
            </div>
            <div>
              <label className="label">Document retention (hours)</label>
              <input name="document_retention_hours" defaultValue={s.document_retention_hours} className="input tabular-nums" />
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
