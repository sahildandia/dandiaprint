import { NextResponse } from "next/server";
import { createAdminClient, createPublicClient, hasServiceRoleKey } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/crypto";
import { rateLimit } from "@/lib/orders";

/** One-time pairing: agent exchanges the 8-char code shown in the shop dashboard for a long-lived token. */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (!(await rateLimit(`pair:${ip}`, 10, 300))) return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
  const { code, name } = (await req.json().catch(() => ({}))) as { code?: string; name?: string };
  if (!code || code.length < 6) return NextResponse.json({ error: "Invalid code" }, { status: 400 });

  const token = randomToken();
  if (!hasServiceRoleKey()) {
    const db = createPublicClient();
    const { data, error } = await db.rpc("rpc_agent_pair", {
      p_code: code,
      p_name: name ?? "Shop PC",
      p_token_hash: sha256(token),
    });
    if (error || !data) return NextResponse.json({ error: "Code invalid or expired" }, { status: 400 });
    return NextResponse.json({ token, ...(data as { agentId: string; shopId: string }) });
  }

  const db = createAdminClient();
  const { data } = await db
    .from("print_agents")
    .update({ token_hash: sha256(token), pairing_code_hash: null, pairing_expires_at: null, name: name?.slice(0, 60) || "Shop PC" })
    .eq("pairing_code_hash", sha256(code.trim().toUpperCase()))
    .gt("pairing_expires_at", new Date().toISOString())
    .select("id,shop_id")
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "Code invalid or expired" }, { status: 400 });
  return NextResponse.json({ token, agentId: data.id, shopId: data.shop_id });
}
