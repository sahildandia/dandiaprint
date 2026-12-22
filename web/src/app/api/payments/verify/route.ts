import { NextResponse } from "next/server";
import { createAdminClient, getUserAndRole } from "@/lib/supabase/server";
import { hmacSha256Hex, safeEqualHex } from "@/lib/crypto";
import { razorpay } from "@/lib/razorpay";
import { markOrderPaid } from "@/lib/orders";

/**
 * Called by the checkout page after Razorpay's handler fires. The browser result is NOT trusted:
 * we verify the signature AND fetch the payment from Razorpay to confirm status === captured.
 * The webhook remains the authoritative path; both go through the idempotent markOrderPaid().
 */
export async function POST(req: Request) {
  const { user } = await getUserAndRole();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => null);
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = b ?? {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const db = createAdminClient();
  const { data: order } = await db.from("orders").select("id,customer_id,total_paise").eq("razorpay_order_id", razorpay_order_id).single();
  if (!order || order.customer_id !== user.id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const expected = hmacSha256Hex(process.env.RAZORPAY_KEY_SECRET!, `${razorpay_order_id}|${razorpay_payment_id}`);
  if (!safeEqualHex(expected, razorpay_signature)) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });

  try {
    const p = await razorpay().payments.fetch(razorpay_payment_id);
    if (p.order_id !== razorpay_order_id || Number(p.amount) !== order.total_paise)
      return NextResponse.json({ error: "Payment mismatch" }, { status: 400 });
    if (p.status === "captured") await markOrderPaid(razorpay_order_id, razorpay_payment_id, p.method);
    return NextResponse.json({ status: p.status, orderId: order.id });
  } catch {
    // Gateway lookup failed; webhook will settle the order. Tell client to poll.
    return NextResponse.json({ status: "processing", orderId: order.id });
  }
}
