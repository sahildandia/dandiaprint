import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createPublicClient, hasServiceRoleKey } from "@/lib/supabase/server";
import { authAgent, unauthorized } from "@/lib/agent-auth";

const body = z.object({
  status: z.enum(["accepted_by_spooler", "printing", "printed_unconfirmed", "failed"]),
  spooler_job_id: z.string().max(50).optional(),
  error: z.string().max(500).optional(),
});

/** Allowed forward transitions; prevents late/duplicate agent reports from regressing state. */
const NEXT: Record<string, string[]> = {
  sent_to_agent: ["accepted_by_spooler", "printing", "printed_unconfirmed", "failed"],
  accepted_by_spooler: ["printing", "printed_unconfirmed", "failed"],
  printing: ["printed_unconfirmed", "failed"],
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });
  const b = parsed.data;

  if (!hasServiceRoleKey()) {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return unauthorized();
    const db = createPublicClient();
    const { data, error } = await db.rpc("rpc_agent_report_job", {
      p_token: token,
      p_job_id: id,
      p_status: b.status,
      p_spooler_job_id: b.spooler_job_id ?? null,
      p_error: b.error ?? null,
    });
    if (error || !data) return unauthorized();
    const res = data as { error?: string };
    if (res.error === "Not found") return NextResponse.json(res, { status: 404 });
    if (res.error) return NextResponse.json(res, { status: 400 });
    return NextResponse.json(data);
  }

  const agent = await authAgent(req);
  if (!agent) return unauthorized();
  const db = createAdminClient();
  const { data: job } = await db.from("print_jobs").select("id,status,order_id,shop_id").eq("id", id).single();
  if (!job || job.shop_id !== agent.shop_id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (job.status === b.status) return NextResponse.json({ ok: true, duplicate: true });
  if (!NEXT[job.status]?.includes(b.status)) return NextResponse.json({ ok: true, ignored: true });

  const now = new Date().toISOString();
  await db
    .from("print_jobs")
    .update({
      status: b.status,
      spooler_job_id: b.spooler_job_id,
      last_error: b.status === "failed" ? (b.error ?? "Unknown error") : null,
      accepted_at: b.status === "accepted_by_spooler" ? now : undefined,
      finished_at: b.status === "printed_unconfirmed" || b.status === "failed" ? now : undefined,
    })
    .eq("id", id)
    .eq("status", job.status);

  const { data: jobs } = await db.from("print_jobs").select("status").eq("order_id", job.order_id);
  const st = (jobs ?? []).map((j) => j.status);
  let next: string | null = null;
  if (st.includes("failed")) next = "print_failed";
  else if (st.every((s) => s === "printed_unconfirmed" || s === "completed")) next = "ready_for_collection";
  else if (st.some((s) => s === "accepted_by_spooler" || s === "printing")) next = "printing";
  if (next) {
    const { data: ord } = await db.from("orders").update({ status: next }).eq("id", job.order_id)
      .in("status", ["queued", "sent_to_agent", "printing", "print_failed"]).select("customer_id,order_no").maybeSingle();
    if (ord && next === "ready_for_collection")
      await db.from("notifications").insert({ user_id: ord.customer_id, order_id: job.order_id, title: "Your printout is ready", body: `Order ${ord.order_no}: collect it from the shop with your PIN.` });
    if (ord && next === "print_failed")
      await db.from("notifications").insert({ user_id: ord.customer_id, order_id: job.order_id, title: "Printing problem", body: `Order ${ord.order_no} hit a problem. The shop will retry.` });
  }
  return NextResponse.json({ ok: true });
}
