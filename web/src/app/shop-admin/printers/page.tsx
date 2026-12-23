import { CheckCircle2, Download, Laptop, Printer, Terminal } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";
import { PairingButton } from "@/components/pairing-button";
import { ShopAdminNav } from "@/components/shop-admin-nav";
import { revokeAgent, setDefaultPrinter } from "../actions";

export const dynamic = "force-dynamic";

export default async function Printers() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("id,name,slug,status").eq("owner_id", user!.id).single();
  const [{ data: agents }, { data: printers }] = await Promise.all([
    sb
      .from("print_agents")
      .select("id,name,last_heartbeat_at,agent_version,revoked")
      .eq("shop_id", shop!.id)
      .order("created_at"),
    sb.from("shop_printers").select("*").eq("shop_id", shop!.id).order("system_name"),
  ]);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const activeAgents = (agents ?? []).filter((a) => !a.revoked);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7">
      <ShopAdminNav shopName={shop!.name} slug={shop!.slug} status={shop!.status} active="printers" />

      {/* Clean 1-Click Installer Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/80 to-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-900">Windows Print Agent</h2>
          <p className="text-xs text-slate-600">
            1. Download ZIP &nbsp;→&nbsp; 2. Extract All &nbsp;→&nbsp; 3. Double-click <b>Start-SahilPrint-Agent.bat</b>
          </p>
        </div>
        {shop!.status === "approved" ? (
          <a href="/api/shop-admin/agent-download" className="btn shrink-0 !text-xs">
            <Download className="h-4 w-4" /> Download for Windows
          </a>
        ) : (
          <span className="badge !bg-amber-50 !text-amber-700">Approval required</span>
        )}
      </div>

      {/* Side-by-side PCs & Printers */}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="panel">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-sm font-semibold text-slate-900">
            <Laptop className="h-4 w-4 text-slate-400" />
            Connected PCs
            <span className="ml-auto text-xs font-normal text-slate-400">{activeAgents.length}</span>
          </div>

          {!activeAgents.length ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">No shop PCs connected yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeAgents.map((a) => {
                const on = a.last_heartbeat_at && Date.now() - new Date(a.last_heartbeat_at).getTime() < 45_000;
                return (
                  <div key={a.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{a.name}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs">
                        <span className={`inline-flex items-center gap-1 font-medium ${on ? "text-emerald-600" : "text-red-500"}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${on ? "bg-emerald-500" : "bg-red-500"}`} />
                          {on ? "Online" : "Offline"}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-400">v{a.agent_version ?? "?"}</span>
                      </p>
                    </div>
                    <form action={revokeAgent}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-600">
                        Disconnect
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-sm font-semibold text-slate-900">
            <Printer className="h-4 w-4 text-slate-400" />
            Printers
            <span className="ml-auto text-xs font-normal text-slate-400">{printers?.length ?? 0}</span>
          </div>

          {!printers?.length ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">Start the agent to detect printers on your PC.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {printers.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{p.system_name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span className={`inline-flex items-center gap-1 font-medium ${p.online ? "text-emerald-600" : "text-slate-400"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${p.online ? "bg-emerald-500" : "bg-slate-300"}`} />
                        {p.online ? "Ready" : p.last_status ?? "Offline"}
                      </span>
                      {p.supports_color && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">Color</span>}
                      {p.supports_duplex && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">Duplex</span>}
                    </p>
                  </div>
                  <form action={setDefaultPrinter} className="shrink-0">
                    <input type="hidden" name="id" value={p.id} />
                    {p.is_default ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200/80">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Active
                      </span>
                    ) : (
                      <button className="btn-ghost !px-3 !py-1.5 !text-xs">Select</button>
                    )}
                  </form>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Collapsible Manual CLI Setup */}
      <details className="panel group">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50/70">
          <span className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-slate-400" /> Advanced: Manual Command-Line Pairing
          </span>
          <span className="text-xs text-slate-400 group-open:hidden">Show</span>
          <span className="hidden text-xs text-slate-400 group-open:inline">Hide</span>
        </summary>
        <div className="space-y-4 border-t border-slate-100 p-5 text-xs">
          <PairingButton />
          <div className="space-y-2 rounded-xl bg-slate-900 p-3.5 font-mono text-slate-200">
            <p>cd print-agent; .\setup.ps1</p>
            <p>.\.venv\Scripts\python.exe agent.py --pair --url {siteUrl} --code YOUR_CODE</p>
            <p>.\.venv\Scripts\python.exe agent.py</p>
          </div>
        </div>
      </details>
    </div>
  );
}
