import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getUserAndRole,
  internalRpcSecret,
  isRazorpayConfigured,
  isTestPaymentsAllowed,
} from "@/lib/supabase/server";
import { priceItem, splitAmounts, type PriceRow } from "@/lib/pricing";
import { razorpay } from "@/lib/razorpay";
import { rateLimit } from "@/lib/orders";

const body = z.object({
  shopId: z.string().uuid(),
  paymentMode: z.enum(["test", "razorpay"]).optional(),
  items: z
    .array(
      z.object({
        documentId: z.string().uuid(),
        color: z.enum(["bw", "color"]),
        paperSize: z.string().max(10),
        sides: z.enum(["single", "double"]),
        orientation: z.enum(["portrait", "landscape"]).default("portrait"),
        copies: z.number().int().min(1).max(100),
        pageRange: z.string().max(100).nullable().optional(),
      }),
    )
    .min(1)
    .max(20),
});

export async function POST(req: Request) {
  const { user, profile, sb } = await getUserAndRole();
  if (!user || !profile || profile.suspended) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await rateLimit(`order:${user.id}`, 20, 60))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { shopId, items } = parsed.data;

  const requestedMode = parsed.data.paymentMode ?? (isTestPaymentsAllowed() ? "test" : "razorpay");
  if (requestedMode === "test" && !isTestPaymentsAllowed()) {
    return NextResponse.json({ error: "Test payments are disabled" }, { status: 403 });
  }
  if (requestedMode === "razorpay" && !isRazorpayConfigured()) {
    return NextResponse.json({ error: "Razorpay is not configured" }, { status: 503 });
  }

  const { data: shop } = await sb.from("shops").select("id,status,accepting_orders,commission_percent").eq("id", shopId).single();
  if (!shop || shop.status !== "approved" || !shop.accepting_orders)
    return NextResponse.json({ error: "Shop is not accepting orders" }, { status: 400 });

  const { data: docs } = await sb
    .from("documents")
    .select("id,page_count,owner_id,shop_id,deleted_at")
    .in("id", items.map((i) => i.documentId));
  const { data: rows } = await sb.from("shop_pricing").select("*").eq("shop_id", shopId);
  const { data: settings } = await sb.from("platform_settings").select("key,value");
  const s = Object.fromEntries((settings ?? []).map((r) => [r.key, r.value]));
  const platformFee = Number(s.platform_fee_paise ?? 0);
  const commissionPct = Number(shop.commission_percent ?? s.default_commission_percent ?? 10);

  let subtotal = 0;
  const lines = [];
  for (const it of items) {
    const doc = docs?.find((d) => d.id === it.documentId);
    if (!doc || doc.owner_id !== user.id || doc.shop_id !== shopId || doc.deleted_at)
      return NextResponse.json({ error: "Document not found" }, { status: 400 });
    const p = priceItem({ totalPages: doc.page_count, ...it }, (rows ?? []) as PriceRow[]);
    if ("error" in p) return NextResponse.json({ error: p.error }, { status: 400 });
    subtotal += p.lineTotalPaise;
    lines.push({
      document_id: it.documentId,
      color: it.color,
      paper_size: it.paperSize,
      sides: it.sides,
      orientation: it.orientation,
      copies: it.copies,
      page_range: it.pageRange?.trim() || null,
      pages_printed: p.pagesPrinted,
      price_per_page_paise: p.pricePerPagePaise,
      line_total_paise: p.lineTotalPaise,
    });
  }

  const amt = splitAmounts(subtotal, platformFee, commissionPct);
  if (amt.total < 100) return NextResponse.json({ error: "Minimum order is ₹1" }, { status: 400 });

  let gatewayOrderId: string;
  if (requestedMode === "test") {
    gatewayOrderId = `test_ord_${randomUUID().replace(/-/g, "")}`;
  } else {
    try {
      const rz = await razorpay().orders.create({
        amount: amt.total,
        currency: "INR",
        receipt: `SP-${Date.now().toString().slice(-8)}`,
        notes: { shop_id: shopId, customer_id: user.id },
      });
      gatewayOrderId = rz.id;
    } catch {
      return NextResponse.json({ error: "Payment gateway unavailable. Please try again." }, { status: 502 });
    }
  }

  const { data: order, error } = await sb.rpc("rpc_create_order", {
    p_server_secret: internalRpcSecret(),
    p_shop_id: shopId,
    p_subtotal_paise: subtotal,
    p_platform_fee_paise: platformFee,
    p_total_paise: amt.total,
    p_commission_paise: amt.commission,
    p_shop_earning_paise: amt.shopEarning,
    p_gateway_order_id: gatewayOrderId,
    p_items: lines,
  });

  if (error || !order) {
    return NextResponse.json({ error: error?.message ?? "Could not create order" }, { status: 500 });
  }

  const created = order as { id: string; order_no: string };
  if (requestedMode === "test") {
    return NextResponse.json({
      mode: "test",
      orderId: created.id,
      orderNo: created.order_no,
      razorpayOrderId: gatewayOrderId,
      amount: amt.total,
    });
  }

  return NextResponse.json({
    mode: "razorpay",
    orderId: created.id,
    orderNo: created.order_no,
    razorpayOrderId: gatewayOrderId,
    amount: amt.total,
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  });
}
