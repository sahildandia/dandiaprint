import { notFound } from "next/navigation";
import { MapPin, Phone } from "lucide-react";
import {
  createClient,
  getUserAndRole,
  isRazorpayConfigured,
  isTestPaymentsAllowed,
} from "@/lib/supabase/server";
import { OrderFlow } from "@/components/order-flow";
import Link from "next/link";

export default async function ShopPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sb = await createClient();
  const { data: shop } = await sb
    .from("shops")
    .select("id,slug,name,description,address,city,phone,accepting_orders")
    .eq("slug", slug)
    .eq("status", "approved")
    .maybeSingle();
  if (!shop) notFound();
  const { data: pricing } = await sb
    .from("shop_pricing")
    .select("color,paper_size,sides,price_per_page_paise,enabled")
    .eq("shop_id", shop.id)
    .eq("enabled", true);
  const { data: set } = await sb.from("platform_settings").select("value").eq("key", "platform_fee_paise").single();
  const { user, profile } = await getUserAndRole();

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold">{shop.name}</h1>
      <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
        <MapPin className="h-4 w-4" />{shop.address}, {shop.city} · <Phone className="h-4 w-4" />{shop.phone}
      </p>
      {shop.description && <p className="mt-3 text-slate-700">{shop.description}</p>}
      <div className="mt-8">
        {!shop.accepting_orders ? (
          <div className="card text-slate-700">This shop is not accepting orders right now.</div>
        ) : !user || profile?.role !== "customer" ? (
          <div className="card">
            <p className="text-slate-700">Log in as a customer to print here.</p>
            <Link href={`/login?next=/shop/${slug}`} className="btn mt-3">Log in / Sign up</Link>
          </div>
        ) : (
          <OrderFlow
            shopId={shop.id}
            userId={user.id}
            pricing={pricing ?? []}
            platformFeePaise={Number(set?.value ?? 0)}
            testPaymentsAllowed={isTestPaymentsAllowed()}
            razorpayEnabled={isRazorpayConfigured()}
          />
        )}
      </div>
    </div>
  );
}
