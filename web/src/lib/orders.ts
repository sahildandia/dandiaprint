import { createAdminClient } from "@/lib/supabase/server";

/**
 * Idempotently mark an order paid and create its print jobs.
 * Safe to call repeatedly (webhook retries, verify endpoint, race between both).
 */
export async function markOrderPaid(razorpayOrderId: string, razorpayPaymentId: string, method?: string) {
  const db = createAdminClient();
  const { data: order } = await db.from("orders").select("id,status,customer_id,order_no").eq("razorpay_order_id", razorpayOrderId).single();
  if (!order) return { ok: false as const, reason: "order_not_found" };

  await db
    .from("payments")
    .update({ razorpay_payment_id: razorpayPaymentId, status: "captured", method })
    .eq("razorpay_order_id", razorpayOrderId);

  // Atomic transition: only one caller wins.
  const { data: won } = await db
    .from("orders")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", order.id)
    .in("status", ["pending_payment", "payment_failed"])
    .select("id")
    .maybeSingle();
  if (!won) return { ok: true as const, already: true };

  const { data: items } = await db.from("order_items").select("id,order_id").eq("order_id", order.id);
  const { data: o } = await db.from("orders").select("shop_id").eq("id", order.id).single();
  // order_item_id is UNIQUE -> duplicate jobs are impossible even under races.
  await db.from("print_jobs").upsert(
    (items ?? []).map((i) => ({ order_id: order.id, order_item_id: i.id, shop_id: o!.shop_id, status: "queued" })),
    { onConflict: "order_item_id", ignoreDuplicates: true },
  );
  await db.from("orders").update({ status: "queued" }).eq("id", order.id).eq("status", "paid");
  await db.from("notifications").insert({
    user_id: order.customer_id,
    order_id: order.id,
    title: "Payment received",
    body: `Order ${order.order_no} is queued for printing.`,
  });
  return { ok: true as const, already: false };
}

export async function audit(actor: string | null, action: string, entity?: string, entityId?: string, meta?: unknown) {
  await createAdminClient().from("audit_logs").insert({ actor_id: actor, action, entity, entity_id: entityId, meta });
}

/** Simple DB-backed fixed-window rate limiter. Returns true if allowed. */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const db = createAdminClient();
  const w = new Date(Math.floor(Date.now() / (windowSec * 1000)) * windowSec * 1000).toISOString();
  const { data } = await db.from("rate_limits").select("count").eq("key", key).eq("window_start", w).maybeSingle();
  if (!data) {
    await db.from("rate_limits").upsert({ key, window_start: w, count: 1 });
    return true;
  }
  await db.from("rate_limits").update({ count: data.count + 1 }).eq("key", key).eq("window_start", w);
  return data.count + 1 <= limit;
}
