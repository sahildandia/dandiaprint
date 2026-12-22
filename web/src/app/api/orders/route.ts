import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, getUserAndRole } from "@/lib/supabase/server";
import { priceItem, splitAmounts, type PriceRow } from "@/lib/pricing";
import { razorpay } from "@/lib/razorpay";
import { rateLimit } from "@/lib/orders";

const body = z.object({
  shopId: z.string().uuid(),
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
  const { user, profile } = await getUserAndRole();
  if (!user || !profile || profile.suspended) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await rateLimit(`order:${user.id}`, 10, 60))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { shopId, items } = parsed.data;
  const db = createAdminClient();

  const { data: shop } = await db.from("shops").select("id,status,accepting_orders,commission_percent").eq("id", shopId).single();
  if (!shop || shop.status !== "approved" || !shop.accepting_orders)
    return NextResponse.json({ error: "Shop is not accepting orders" }, { status: 400 });

  const { data: docs } = await db
    .from("documents")
    .select("id,page_count,owner_id,shop_id,deleted_at")
    .in("id", items.map((i) => i.documentId));
  const { data: rows } = await db.from("shop_pricing").select("*").eq("shop_id", shopId);
  const { data: settings } = await db.from("platform_settings").select("key,value");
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

  const { data: order, error } = await db
    .from("orders")
    .insert({
      customer_id: user.id,
      shop_id: shopId,
      subtotal_paise: subtotal,
      platform_fee_paise: platformFee,
      total_paise: amt.total,
      commission_paise: amt.commission,
      shop_earning_paise: amt.shopEarning,
    })
    .select("id,order_no")
    .single();
  if (error || !order) return NextResponse.json({ error: "Could not create order" }, { status: 500 });
  await db.from("order_items").insert(lines.map((l) => ({ ...l, order_id: order.id })));

  try {
    const rz = await razorpay().orders.create({ amount: amt.total, currency: "INR", receipt: order.order_no, notes: { order_id: order.id } });
    await db.from("orders").update({ razorpay_order_id: rz.id }).eq("id", order.id);
    await db.from("payments").insert({ order_id: order.id, razorpay_order_id: rz.id, amount_paise: amt.total });
    return NextResponse.json({
      orderId: order.id,
      orderNo: order.order_no,
      razorpayOrderId: rz.id,
      amount: amt.total,
      keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    });
  } catch {
    await db.from("orders").update({ status: "cancelled" }).eq("id", order.id);
    return NextResponse.json({ error: "Payment gateway unavailable. Please try again." }, { status: 502 });
  }
}
