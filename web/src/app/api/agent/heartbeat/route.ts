import { NextResponse } from "next/server";
import { createAdminClient, createPublicClient, hasServiceRoleKey } from "@/lib/supabase/server";
import { authAgent, unauthorized } from "@/lib/agent-auth";

interface PrinterIn {
  name: string;
  color?: boolean;
  duplex?: boolean;
  paper_sizes?: string[];
  online: boolean;
  status?: string;
}

/** Agent heartbeat every ~15s: reports printers + their states. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { version?: string; printers?: PrinterIn[] };
  if (!hasServiceRoleKey()) {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return unauthorized();
    const db = createPublicClient();
    const { data, error } = await db.rpc("rpc_agent_heartbeat", {
      p_token: token,
      p_version: b.version ?? "1.0.0",
      p_printers: (b.printers ?? []).slice(0, 30),
    });
    if (error || !data) return unauthorized();
    return NextResponse.json(data);
  }

  const agent = await authAgent(req);
  if (!agent) return unauthorized();
  const db = createAdminClient();
  const now = new Date().toISOString();
  await db.from("print_agents").update({ last_heartbeat_at: now, agent_version: b.version?.slice(0, 20) }).eq("id", agent.id);

  const printers = (b.printers ?? []).slice(0, 30);
  if (printers.length) {
    await db.from("shop_printers").upsert(
      printers.map((p) => ({
        shop_id: agent.shop_id,
        agent_id: agent.id,
        system_name: p.name.slice(0, 200),
        supports_color: !!p.color,
        supports_duplex: !!p.duplex,
        paper_sizes: p.paper_sizes?.length ? p.paper_sizes : ["A4"],
        online: p.online,
        last_status: p.status?.slice(0, 100),
        last_status_at: now,
      })),
      { onConflict: "shop_id,system_name" },
    );
  }
  const { data: shop } = await db.from("shops").select("auto_print_paused").eq("id", agent.shop_id).single();
  const { data: sel } = await db.from("shop_printers").select("system_name").eq("shop_id", agent.shop_id).eq("is_default", true).maybeSingle();
  return NextResponse.json({ paused: !!shop?.auto_print_paused, defaultPrinter: sel?.system_name ?? null });
}
