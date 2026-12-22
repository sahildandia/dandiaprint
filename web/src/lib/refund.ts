import { createAdminClient } from "@/lib/supabase/server";
import { razorpay } from "@/lib/razorpay";
import { audit } from "@/lib/orders";

// Server-only helper (NOT a server action): never exposed to clients.
/** Full refund of a captured payment. Status finalised by the refund.processed webhook. */
export async function refundOrder(orderId: string, actorId: string, reason: string) {
  const db = createAdminClient();
  const { data: pay } = await db.from("payments").select("id,razorpay_payment_id,amount_paise,status").eq("order_id", orderId).eq("status", "captured").maybeSingle();
  if (!pay?.razorpay_payment_id) return { error: "No captured payment" };
  const { data: existing } = await db.from("refunds").select("id").eq("order_id", orderId).maybeSingle();
  if (existing) return { error: "Refund already exists" };
  const { data: ref } = await db.from("refunds").insert({ order_id: orderId, payment_id: pay.id, amount_paise: pay.amount_paise, reason, initiated_by: actorId }).select("id").single();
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

