import { getUserAndRole } from "@/lib/supabase/server";
import { PairingButton } from "@/components/pairing-button";
import { revokeAgent, setDefaultPrinter } from "../actions";

export default async function Printers() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("id").eq("owner_id", user!.id).single();
  const { data: agents } = await sb.from("print_agents").select("id,name,last_heartbeat_at,agent_version,revoked,pairing_expires_at").eq("shop_id", shop!.id).order("created_at");
  const { data: printers } = await sb.from("shop_printers").select("*").eq("shop_id", shop!.id);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold">Printers & Print Agent</h1>
      <div className="card mt-6"><PairingButton /></div>
      <h2 className="mt-8 font-semibold">Agents</h2>
      <div className="mt-2 space-y-2">
        {agents?.filter((a) => !a.revoked).map((a) => {
          const on = a.last_heartbeat_at && Date.now() - new Date(a.last_heartbeat_at).getTime() < 45_000;
          return (
            <div key={a.id} className="card flex items-center justify-between text-sm">
              <span>{a.name} <span className={on ? "text-green-600" : "text-red-600"}>● {on ? "online" : "offline"}</span> <span className="text-slate-500">v{a.agent_version ?? "?"}</span></span>
              <form action={revokeAgent}><input type="hidden" name="id" value={a.id} /><button className="text-red-600">Revoke</button></form>
            </div>
          );
        })}
      </div>
      <h2 className="mt-8 font-semibold">Printers</h2>
      <div className="mt-2 space-y-2">
        {printers?.map((p) => (
          <div key={p.id} className="card flex items-center justify-between text-sm">
            <span>{p.system_name} · {p.online ? "ready" : p.last_status ?? "offline"} {p.supports_duplex && "· duplex"} {p.supports_color && "· colour"}</span>
            <form action={setDefaultPrinter}><input type="hidden" name="id" value={p.id} />{p.is_default ? <span className="badge">Default</span> : <button className="btn-ghost !py-1">Use for printing</button>}</form>
          </div>
        ))}
        {!printers?.length && <p className="text-sm text-slate-600">No printers reported yet. Pair the agent and they will appear here.</p>}
      </div>
    </div>
  );
}
