import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import {
  getUserAndRole,
  internalRpcSecret,
  isTestPaymentsAllowed,
} from "@/lib/supabase/server";
import { hmacSha256Hex, safeEqualHex } from "@/lib/crypto";
import { razorpay } from "@/lib/razorpay";

const SHOP_REGISTRATION_FEE_PAISE = 14900; // ₹149.00

export async function POST(req: Request) {
  const { user, profile, sb } = await getUserAndRole();
  if (!user || !profile || profile.suspended || profile.role !== "shopkeeper") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const b = (await req.json().catch(() => null)) as {
    mode?: string;
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  } | null;

  if (!b?.razorpay_order_id) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  // Test mode confirmation (only when ALLOW_TEST_PAYMENTS=true)
  if (b.mode === "test") {
    if (!isTestPaymentsAllowed() || !b.razorpay_order_id.startsWith("test_reg_")) {
      return NextResponse.json({ error: "Test payments are disabled" }, { status: 403 });
    }
    const { data, error } = await sb.rpc("rpc_confirm_shop_reg_payment", {
      p_server_secret: internalRpcSecret(),
      p_razorpay_order_id: b.razorpay_order_id,
      p_razorpay_payment_id: `test_reg_pay_${randomUUID().replace(/-/g, "")}`,
      p_method: "test_upi",
    });
    if (error || !(data as { ok?: boolean } | null)?.ok) {
      return NextResponse.json({ error: error?.message ?? "Could not confirm payment" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = b;
  if (!razorpay_payment_id || !razorpay_signature) {
    return NextResponse.json({ error: "Missing payment verification fields" }, { status: 400 });
  }

  const expected = hmacSha256Hex(process.env.RAZORPAY_KEY_SECRET!, `${razorpay_order_id}|${razorpay_payment_id}`);
  if (!safeEqualHex(expected, razorpay_signature)) {
    return NextResponse.json({ error: "Invalid payment signature" }, { status: 400 });
  }

  try {
    let p = await razorpay().payments.fetch(razorpay_payment_id);
    if (p.order_id !== razorpay_order_id || Number(p.amount) < SHOP_REGISTRATION_FEE_PAISE) {
      return NextResponse.json({ error: "Payment amount mismatch" }, { status: 400 });
    }

    if (p.status === "authorized") {
      try {
        p = await razorpay().payments.capture(razorpay_payment_id, Number(p.amount), "INR");
      } catch {
        p = await razorpay().payments.fetch(razorpay_payment_id);
      }
    }

    if (p.status !== "captured") {
      return NextResponse.json({ error: "Payment was not captured yet. Please retry." }, { status: 400 });
    }

    const { data, error } = await sb.rpc("rpc_confirm_shop_reg_payment", {
      p_server_secret: internalRpcSecret(),
      p_razorpay_order_id: razorpay_order_id,
      p_razorpay_payment_id: razorpay_payment_id,
      p_method: p.method ?? null,
    });

    if (error || !(data as { ok?: boolean } | null)?.ok) {
      return NextResponse.json({ error: error?.message ?? "Could not record payment" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not verify payment with Razorpay. Please contact support." }, { status: 502 });
  }
}
