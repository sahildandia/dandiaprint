import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserAndRole, internalRpcSecret } from "@/lib/supabase/server";
import { parsePageRange } from "@/lib/pricing";
import { rateLimit } from "@/lib/orders";

const bodySchema = z.object({
  items: z
    .array(
      z.object({
        documentId: z.string().uuid(),
        color: z.enum(["bw", "color"]).default("bw"),
        paperSize: z.enum(["A4", "A3", "A5", "Letter", "Legal"]).default("A4"),
        sides: z.enum(["single", "double"]).default("single"),
        orientation: z.enum(["portrait", "landscape"]).default("portrait"),
        copies: z.number().int().min(1).max(100).default(1),
        pageRange: z.string().max(100).nullable().optional(),
      }),
    )
    .min(1)
    .max(20),
});

export async function POST(req: Request) {
  const { user, profile, sb } = await getUserAndRole();
  if (!user || !profile || profile.suspended || profile.role !== "shopkeeper") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await rateLimit(`directprint:${user.id}`, 40, 60))) {
    return NextResponse.json({ error: "Too many print requests. Please wait a moment." }, { status: 429 });
  }

  const { data: shop } = await sb
    .from("shops")
    .select("id,status")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!shop || shop.status !== "approved") {
    return NextResponse.json({ error: "Your shop must be approved before printing." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid print settings." }, { status: 400 });
  }

  const { data: docs } = await sb
    .from("documents")
    .select("id,page_count,owner_id,shop_id,deleted_at")
    .in(
      "id",
      parsed.data.items.map((i) => i.documentId),
    );

  const lines = [];
  for (const it of parsed.data.items) {
    const doc = docs?.find((d) => d.id === it.documentId);
    if (!doc || doc.owner_id !== user.id || doc.shop_id !== shop.id || doc.deleted_at) {
      return NextResponse.json({ error: "Document not found." }, { status: 400 });
    }
    const pages = parsePageRange(it.pageRange, doc.page_count);
    if (!pages) {
      return NextResponse.json({ error: "Invalid page range." }, { status: 400 });
    }
    lines.push({
      document_id: it.documentId,
      color: it.color,
      paper_size: it.paperSize,
      sides: it.sides,
      orientation: it.orientation,
      copies: it.copies,
      page_range: it.pageRange?.trim() || null,
      pages_printed: pages.length * it.copies,
    });
  }

  const { data, error } = await sb.rpc("rpc_owner_direct_print", {
    p_server_secret: internalRpcSecret(),
    p_shop_id: shop.id,
    p_items: lines,
  });

  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? "Could not queue print job." }, { status: 500 });
  }

  const created = data as { id: string; order_no: string };
  return NextResponse.json({ ok: true, orderId: created.id, orderNo: created.order_no });
}
