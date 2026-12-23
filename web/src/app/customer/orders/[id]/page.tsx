import { notFound } from "next/navigation";
import { createClient, isTestPaymentsAllowed } from "@/lib/supabase/server";
import { inr } from "@/lib/pricing";
import { OrderLive } from "@/components/order-live";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await createClient();
  const { data: o } = await sb
    .from("orders")
    .select("*,shops(name,address,phone),order_items(*,documents(original_name))")
    .eq("id", id)
    .maybeSingle();
  if (!o) notFound();
  const { data: events } = await sb
    .from("order_events")
    .select("status,created_at")
    .eq("order_id", id)
    .order("created_at");
  const shop = o.shops as unknown as { name: string; address: string; phone: string };
  const isTestOrder = Boolean(o.razorpay_order_id?.startsWith("test_ord_"));

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold">Order {o.order_no}</h1>
        {isTestOrder && <span className="badge !bg-amber-100 !text-amber-800">Test Order</span>}
      </div>
      <p className="text-sm text-slate-600">{shop.name} · {shop.address} · {shop.phone}</p>
      <OrderLive
        orderId={o.id}
        initialStatus={o.status}
        initialEvents={events ?? []}
        pin={o.collection_pin}
        isTestOrder={isTestOrder}
        testPaymentsAllowed={isTestPaymentsAllowed()}
      />
      <div className="card mt-4">
        <h2 className="font-semibold">Items</h2>
        {o.order_items.map((i: { id: string; documents: { original_name: string }; pages_printed: number; color: string; paper_size: string; sides: string; copies: number; page_range: string | null; line_total_paise: number }) => (
          <div key={i.id} className="mt-2 flex justify-between text-sm">
            <span>
              {i.documents.original_name} — {i.color === "bw" ? "B&W" : "Colour"}, {i.paper_size}, {i.sides}, ×{i.copies}
              {i.page_range ? ` (pages ${i.page_range})` : ""}
            </span>
            <span>{inr(i.line_total_paise)}</span>
          </div>
        ))}
        {o.platform_fee_paise > 0 && (
          <div className="mt-3 flex justify-between border-t pt-2 text-sm"><span>Platform fee</span><span>{inr(o.platform_fee_paise)}</span></div>
        )}
        <div className={`flex justify-between font-bold ${o.platform_fee_paise > 0 ? "" : "mt-3 border-t pt-2"}`}><span>Total</span><span>{inr(o.total_paise)}</span></div>
        <a href={`/api/orders/${o.id}/invoice`} className="btn-ghost mt-4">Download invoice</a>
      </div>
    </div>
  );
}
