import { NextResponse } from "next/server";
import { createAdminClient, createPublicClient, hasServiceRoleKey } from "@/lib/supabase/server";
import { authAgent, unauthorized } from "@/lib/agent-auth";

const STALE_SENT_MS = 2 * 60 * 1000;

async function getSignerClient() {
  const email = process.env.INTERNAL_STORAGE_SIGNER_EMAIL;
  const password = process.env.INTERNAL_STORAGE_SIGNER_PASSWORD;
  if (!email || !password) return null;
  const client = createPublicClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  return error ? null : client;
}

/**
 * Agent polls for work. Jobs are atomically claimed (queued -> sent_to_agent) so two polls
 * never receive the same job. Only the agent's own shop is ever queried.
 */
export async function GET(req: Request) {
  if (!hasServiceRoleKey()) {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return unauthorized();
    const db = createPublicClient();
    const { data, error } = await db.rpc("rpc_agent_claim_jobs", { p_token: token });
    if (error || !data) return unauthorized();

    const rawJobs = ((data as { jobs?: Array<Record<string, unknown>> }).jobs ?? []);
    if (!rawJobs.length) return NextResponse.json({ jobs: [] });

    const signer = await getSignerClient();
    const jobs = [];
    for (const j of rawJobs) {
      const storagePath = String(j.storage_path ?? "");
      let signedUrl: string | null = null;
      if (signer && storagePath) {
        const { data: signed } = await signer.storage.from("documents").createSignedUrl(storagePath, 300);
        signedUrl = signed?.signedUrl ?? null;
      }
      jobs.push({
        ...j,
        url: signedUrl,
        ...(signedUrl ? {} : { note: "Storage signer or SUPABASE_SERVICE_ROLE_KEY not configured" }),
      });
    }
    return NextResponse.json({ jobs });
  }

  const agent = await authAgent(req);
  if (!agent) return unauthorized();
  const db = createAdminClient();

  const { data: shop } = await db.from("shops").select("auto_print_paused,status").eq("id", agent.shop_id).single();
  if (!shop || shop.status !== "approved" || shop.auto_print_paused) return NextResponse.json({ jobs: [] });

  await db
    .from("print_jobs")
    .update({ status: "queued" })
    .eq("shop_id", agent.shop_id)
    .eq("status", "sent_to_agent")
    .lt("sent_at", new Date(Date.now() - STALE_SENT_MS).toISOString());

  const { data: queued } = await db
    .from("print_jobs")
    .select("id,order_id,order_item_id,attempts")
    .eq("shop_id", agent.shop_id)
    .eq("status", "queued")
    .order("created_at")
    .limit(3);

  const out = [];
  for (const j of queued ?? []) {
    const { data: claimed } = await db
      .from("print_jobs")
      .update({ status: "sent_to_agent", agent_id: agent.id, sent_at: new Date().toISOString(), attempts: j.attempts + 1 })
      .eq("id", j.id)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    const { data: item } = await db
      .from("order_items")
      .select("color,paper_size,sides,orientation,copies,page_range,documents(storage_path,original_name,sha256)")
      .eq("id", j.order_item_id)
      .single();
    const doc = (item as unknown as { documents: { storage_path: string; original_name: string; sha256: string | null } }).documents;
    const { data: signed } = await db.storage.from("documents").createSignedUrl(doc.storage_path, 300);
    if (!signed) {
      await db.from("print_jobs").update({ status: "failed", last_error: "Could not sign file URL" }).eq("id", j.id);
      continue;
    }
    await db.from("orders").update({ status: "sent_to_agent" }).eq("id", j.order_id).in("status", ["queued", "print_failed"]);
    out.push({
      id: j.id,
      url: signed.signedUrl,
      sha256: doc.sha256,
      settings: {
        color: item!.color,
        paper_size: item!.paper_size,
        sides: item!.sides,
        orientation: item!.orientation,
        copies: item!.copies,
        page_range: item!.page_range,
      },
    });
  }
  return NextResponse.json({ jobs: out });
}
