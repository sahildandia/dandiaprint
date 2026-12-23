import { NextResponse } from "next/server";
import { getUserAndRole } from "@/lib/supabase/server";
import { hmacSha256Hex, safeEqualHex } from "@/lib/crypto";
import { razorpay } from "@/lib/razorpay";
import { markOrderPaid } from "@/lib/orders";

/**
 * Called by the checkout page after Razorpay's handler fires. The browser result is NOT trusted:
 * we verify the HMAC signature AND fetch the payment from Razorpay. If the payment is still
 * "authorized" (before auto-capture), we capture it immediately so print jobs start without delay.
 */
export async function POST(req: Request) {
  const { user, sb } = await getUserAndRole();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => null);
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = b ?? {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { data: order } = await sb
    .from("orders")
    .select("id,customer_id,total_paise")
    .eq("razorpay_order_id", razorpay_order_id)
    .maybeSingle();
  if (!order || order.customer_id !== user.id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const expected = hmacSha256Hex(process.env.RAZORPAY_KEY_SECRET!, `${razorpay_order_id}|${razorpay_payment_id}`);
  if (!safeEqualHex(expected, razorpay_signature)) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });

  try {
    let p = await razorpay().payments.fetch(razorpay_payment_id);
    if (p.order_id !== razorpay_order_id || Number(p.amount) !== order.total_paise)
      return NextResponse.json({ error: "Payment mismatch" }, { status: 400 });

    if (p.status === "authorized") {
      try {
        p = await razorpay().payments.capture(razorpay_payment_id, order.total_paise, "INR");
      } catch {
        // Might have already been auto-captured by Razorpay in parallel; re-fetch to confirm
        p = await razorpay().payments.fetch(razorpay_payment_id);
      }
    }

    if (p.status === "captured") {
      await markOrderPaid(razorpay_order_id, razorpay_payment_id, p.method);
    }
    return NextResponse.json({ status: p.status, orderId: order.id });
  } catch {
    // Gateway lookup failed; webhook will settle the order. Tell client to poll.
    return NextResponse.json({ status: "processing", orderId: order.id });
  }
}
