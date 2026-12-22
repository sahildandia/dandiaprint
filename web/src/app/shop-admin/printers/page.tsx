import { Download, Terminal } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";
import { PairingButton } from "@/components/pairing-button";
import { revokeAgent, setDefaultPrinter } from "../actions";

export const dynamic = "force-dynamic";

export default async function Printers() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("id,name,status").eq("owner_id", user!.id).single();
  const { data: agents } = await sb
    .from("print_agents")
    .select("id,name,last_heartbeat_at,agent_version,revoked,pairing_expires_at")
    .eq("shop_id", shop!.id)
    .order("created_at");
  const { data: printers } = await sb.from("shop_printers").select("*").eq("shop_id", shop!.id);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold">Printers &amp; Print Agent</h1>

      <div className="card mt-6 border-indigo-200 bg-indigo-50/50 space-y-4">
        <div>
          <span className="badge !bg-indigo-100 !text-indigo-800">Option 1 — Recommended</span>
          <h2 className="mt-2 text-lg font-bold text-slate-900">1-Click Pre-Configured Windows Installer</h2>
          <p className="mt-1 text-sm text-slate-600">
            Best for shopkeepers — no Python commands or pairing codes to type. Each download includes a fresh 60-minute pairing code pre-configured for <b>{shop!.name}</b>.
          </p>
        </div>

        {shop!.status === "approved" ? (
          <a href="/api/shop-admin/agent-download" className="btn">
            <Download className="h-4 w-4" /> Download Print Agent for Windows (.zip)
          </a>
        ) : (
          <p className="text-sm font-medium text-amber-800">Your shop must be approved by an admin before downloading the Print Agent.</p>
        )}

        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li>Right-click the downloaded ZIP file and choose <b>Extract All&hellip;</b></li>
          <li>Double-click <b>Start-SahilPrint-Agent.bat</b> (auto-installs dependencies, pairs your shop, and adds auto-start on login).</li>
          <li>No physical printer yet? Double-click <b>Start-Test-Simulator.bat</b> to test with a virtual printer.</li>
        </ol>
      </div>

      <details className="card mt-4 text-sm">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
          <Terminal className="h-4 w-4 text-indigo-600" /> Option 2 (Advanced): Pair Manually with a Code / Command Line
        </summary>
        <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
          <PairingButton />
          <ol className="list-decimal space-y-1.5 pl-5 text-slate-700">
            <li>
              Run setup in PowerShell:
              <code className="mt-1 block rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100">
                cd print-agent; .\setup.ps1
              </code>
            </li>
            <li>
              Pair this PC using the code above:
              <code className="mt-1 block rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100">
                .\.venv\Scripts\python.exe agent.py --pair --url {siteUrl} --code YOUR_CODE
              </code>
            </li>
            <li>
              Start printing (add <code className="rounded bg-slate-100 px-1">--simulate</code> to test without a physical printer):
              <code className="mt-1 block rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100">
                .\.venv\Scripts\python.exe agent.py
              </code>
            </li>
          </ol>
        </div>
      </details>

      <h2 className="mt-8 font-semibold">Connected Agents</h2>
      <div className="mt-2 space-y-2">
        {agents?.filter((a) => !a.revoked).map((a) => {
          const on = a.last_heartbeat_at && Date.now() - new Date(a.last_heartbeat_at).getTime() < 45_000;
          return (
            <div key={a.id} className="card flex items-center justify-between text-sm">
              <span>
                {a.name} <span className={on ? "text-green-600" : "text-red-600"}>● {on ? "online" : "offline"}</span>{" "}
                <span className="text-slate-500">v{a.agent_version ?? "?"}</span>
              </span>
              <form action={revokeAgent}>
                <input type="hidden" name="id" value={a.id} />
                <button className="text-red-600">Revoke</button>
              </form>
            </div>
          );
        })}
        {!agents?.filter((a) => !a.revoked).length && (
          <p className="text-sm text-slate-600">No agents paired yet.</p>
        )}
      </div>

      <h2 className="mt-8 font-semibold">Printers</h2>
      <div className="mt-2 space-y-2">
        {printers?.map((p) => (
          <div key={p.id} className="card flex items-center justify-between text-sm">
            <span>
              {p.system_name} · {p.online ? "ready" : p.last_status ?? "offline"} {p.supports_duplex && "· duplex"}{" "}
              {p.supports_color && "· colour"}
            </span>
            <form action={setDefaultPrinter}>
              <input type="hidden" name="id" value={p.id} />
              {p.is_default ? <span className="badge">Default</span> : <button className="btn-ghost !py-1">Use for printing</button>}
            </form>
          </div>
        ))}
        {!printers?.length && <p className="text-sm text-slate-600">No printers reported yet. Download and start the agent above.</p>}
      </div>
    </div>
  );
}
