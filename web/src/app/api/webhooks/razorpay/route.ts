import { NextResponse } from "next/server";
import {
  createAdminClient,
  createPublicClient,
  hasServiceRoleKey,
  internalRpcSecret,
} from "@/lib/supabase/server";
import { hmacSha256Hex, safeEqualHex } from "@/lib/crypto";
import { markOrderPaid } from "@/lib/orders";

export async function POST(req: Request) {
  const raw = await req.text(); // raw body required for signature
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !safeEqualHex(hmacSha256Hex(secret, raw), sig)) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  const eventId = req.headers.get("x-razorpay-event-id");
  const evt = JSON.parse(raw);

  if (!hasServiceRoleKey()) {
    const db = createPublicClient();
    const { data, error } = await db.rpc("rpc_handle_razorpay_webhook", {
      p_server_secret: internalRpcSecret(),
      p_event_id: eventId ?? "",
      p_event_type: evt.event,
      p_payload: evt,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data ?? { ok: true });
  }

  const db = createAdminClient();
  // Idempotency: PK insert fails on duplicate delivery.
  if (eventId) {
    const { error } = await db.from("webhook_events").insert({ event_id: eventId, event_type: evt.event, payload: evt });
    if (error) return NextResponse.json({ ok: true, duplicate: true });
  }

  const pay = evt.payload?.payment?.entity;
  switch (evt.event) {
    case "payment.captured":
    case "order.paid":
      if (pay) await markOrderPaid(pay.order_id, pay.id, pay.method);
      break;
    case "payment.failed":
      if (pay) {
        await db.from("payments").update({ status: "failed", failure_reason: pay.error_description }).eq("razorpay_order_id", pay.order_id);
        await db.from("orders").update({ status: "payment_failed" }).eq("razorpay_order_id", pay.order_id).eq("status", "pending_payment");
      }
      break;
    case "refund.processed": {
      const r = evt.payload.refund.entity;
      const { data: ref } = await db.from("refunds").update({ status: "processed" }).eq("razorpay_refund_id", r.id).select("order_id").maybeSingle();
      if (ref) {
        await db.from("orders").update({ status: "refunded" }).eq("id", ref.order_id);
        await db.from("payments").update({ status: "refunded" }).eq("order_id", ref.order_id);
      }
      break;
    }
    case "refund.failed": {
      await db.from("refunds").update({ status: "failed" }).eq("razorpay_refund_id", evt.payload.refund.entity.id);
      break;
    }
  }
  return NextResponse.json({ ok: true });
}
