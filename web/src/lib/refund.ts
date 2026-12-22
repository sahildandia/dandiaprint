import {
  createAdminClient,
  createClient,
  hasServiceRoleKey,
  internalRpcSecret,
} from "@/lib/supabase/server";
import { razorpay } from "@/lib/razorpay";
import { audit } from "@/lib/orders";

// Server-only helper (NOT a server action): never exposed to clients.
/** Full refund of a captured payment (test simulator or Razorpay live). */
export async function refundOrder(orderId: string, actorId: string, reason: string) {
  const sb = await createClient();
  const { data: pay } = await sb
    .from("payments")
    .select("id,razorpay_payment_id,amount_paise,status")
    .eq("order_id", orderId)
    .eq("status", "captured")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!pay?.razorpay_payment_id) return { error: "No captured payment" };

  // Handle simulated test payments directly in Postgres RPC
  if (pay.razorpay_payment_id.startsWith("test_pay_")) {
    const { data, error } = await sb.rpc("rpc_shop_order_action", {
      p_order_id: orderId,
      p_action: "test_refund",
    });
    if (error) return { error: error.message };
    return (data as { ok?: boolean; error?: string }) ?? { ok: true };
  }

  // Real Razorpay refund flow
  if (hasServiceRoleKey()) {
    const db = createAdminClient();
    const { data: existing } = await db.from("refunds").select("id").eq("order_id", orderId).maybeSingle();
    if (existing) return { error: "Refund already exists" };
    const { data: ref } = await db
      .from("refunds")
      .insert({ order_id: orderId, payment_id: pay.id, amount_paise: pay.amount_paise, reason, initiated_by: actorId })
      .select("id")
      .single();
    try {
      const r = await razorpay().payments.refund(pay.razorpay_payment_id, { amount: pay.amount_paise, notes: { order_id: orderId } });
      await db.from("refunds").update({ razorpay_refund_id: r.id }).eq("id", ref!.id);
      await db.from("orders").update({ status: "refund_initiated" }).eq("id", orderId);
      await db.from("print_jobs").update({ status: "cancelled" }).eq("order_id", orderId).in("status", ["queued", "failed", "sent_to_agent"]);
      await audit(actorId, "refund.initiate", "order", orderId);
      return { ok: true };
    } catch {
      await db.from("refunds").update({ status: "failed" }).eq("id", ref!.id);
      return { error: "Gateway refused the refund" };
    }
  }

  try {
    const r = await razorpay().payments.refund(pay.razorpay_payment_id, {
      amount: pay.amount_paise,
      notes: { order_id: orderId },
    });
    const { data, error } = await sb.rpc("rpc_record_gateway_refund", {
      p_server_secret: internalRpcSecret(),
      p_order_id: orderId,
      p_actor_id: actorId,
      p_reason: reason,
      p_razorpay_refund_id: r.id,
      p_failed: false,
    });
    if (error) return { error: error.message };
    return (data as { ok?: boolean; error?: string }) ?? { ok: true };
  } catch {
    await sb.rpc("rpc_record_gateway_refund", {
      p_server_secret: internalRpcSecret(),
      p_order_id: orderId,
      p_actor_id: actorId,
      p_reason: reason,
      p_razorpay_refund_id: null,
      p_failed: true,
    });
    return { error: "Gateway refused the refund" };
  }
}
