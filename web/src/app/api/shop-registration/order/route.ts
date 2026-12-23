import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getUserAndRole,
  internalRpcSecret,
  isRazorpayConfigured,
  isTestPaymentsAllowed,
} from "@/lib/supabase/server";
import { razorpay } from "@/lib/razorpay";
import { rateLimit } from "@/lib/orders";

const SHOP_REGISTRATION_FEE_PAISE = 14900; // ₹149.00

const schema = z.object({
  paymentMode: z.enum(["razorpay", "test"]).optional(),
});

export async function POST(req: Request) {
  const { user, profile, sb } = await getUserAndRole();
  if (!user || !profile || profile.suspended || profile.role !== "shopkeeper") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await rateLimit(`shopreg:${user.id}`, 15, 300))) {
    return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
  }

  const { data: existingShop } = await sb.from("shops").select("id").eq("owner_id", user.id).maybeSingle();
  if (existingShop) {
    return NextResponse.json({ error: "You already have a registered shop." }, { status: 400 });
  }

  // Prevent double charging if already paid
  const { data: existingPaid } = await sb
    .from("shop_registration_payments")
    .select("id")
    .eq("owner_id", user.id)
    .eq("status", "captured")
    .is("shop_id", null)
    .gte("amount_paise", SHOP_REGISTRATION_FEE_PAISE)
    .limit(1)
    .maybeSingle();

  if (existingPaid) {
    return NextResponse.json({ alreadyPaid: true });
  }

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  const requestedMode =
    (parsed.success ? parsed.data.paymentMode : undefined) ??
    (isRazorpayConfigured() ? "razorpay" : "test");

  if (requestedMode === "test" && !isTestPaymentsAllowed()) {
    return NextResponse.json({ error: "Test payments are disabled." }, { status: 403 });
  }
  if (requestedMode === "razorpay" && !isRazorpayConfigured()) {
    return NextResponse.json({ error: "Razorpay is not configured." }, { status: 503 });
  }

  let gatewayOrderId: string;
  if (requestedMode === "test") {
    gatewayOrderId = `test_reg_${randomUUID().replace(/-/g, "")}`;
  } else {
    try {
      const rz = await razorpay().orders.create({
        amount: SHOP_REGISTRATION_FEE_PAISE,
        currency: "INR",
        receipt: `SHOPREG-${Date.now().toString().slice(-8)}`,
        notes: { type: "shop_registration", owner_id: user.id },
      });
      gatewayOrderId = rz.id;
    } catch {
      return NextResponse.json({ error: "Payment gateway unavailable. Please try again." }, { status: 502 });
    }
  }

  const { error } = await sb.rpc("rpc_create_shop_reg_payment", {
    p_server_secret: internalRpcSecret(),
    p_razorpay_order_id: gatewayOrderId,
    p_amount_paise: SHOP_REGISTRATION_FEE_PAISE,
  });

  if (error) {
    return NextResponse.json({ error: error.message || "Could not create registration order." }, { status: 400 });
  }

  if (requestedMode === "test") {
    return NextResponse.json({
      mode: "test",
      razorpayOrderId: gatewayOrderId,
      amount: SHOP_REGISTRATION_FEE_PAISE,
    });
  }

  return NextResponse.json({
    mode: "razorpay",
    razorpayOrderId: gatewayOrderId,
    amount: SHOP_REGISTRATION_FEE_PAISE,
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  });
}
