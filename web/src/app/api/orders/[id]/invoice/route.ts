import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { inr } from "@/lib/pricing";

/** Printable HTML invoice (RLS guarantees only the customer/shop/admin can read the order). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await createClient();
  const { data: o } = await sb.from("orders").select("*,shops(name,address),order_items(*,documents(original_name))").eq("id", id).maybeSingle();
  if (!o) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = o.order_items.map((i: { documents: { original_name: string }; pages_printed: number; price_per_page_paise: number; line_total_paise: number }) =>
    `<tr><td>${esc(i.documents.original_name)}</td><td>${i.pages_printed}</td><td>${inr(i.price_per_page_paise)}</td><td>${inr(i.line_total_paise)}</td></tr>`).join("");
  const feeLine = o.platform_fee_paise > 0 ? `<p>Platform fee: ${inr(o.platform_fee_paise)}</p>` : "";
  const html = `<!doctype html><meta charset=utf-8><title>Invoice ${o.order_no}</title>
<style>body{font:14px system-ui;max-width:640px;margin:2rem auto}table{width:100%;border-collapse:collapse}td,th{padding:6px;border-bottom:1px solid #ddd;text-align:left}</style>
<h1>SahilPrint Invoice</h1><p>Order ${o.order_no}<br>${esc((o.shops as { name: string }).name)}<br>${new Date(o.created_at).toLocaleString()}</p>
<table><tr><th>Document</th><th>Pages</th><th>Rate</th><th>Amount</th></tr>${rows}</table>
${feeLine}<h2>Total: ${inr(o.total_paise)}</h2><script>window.print()</script>`;
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
