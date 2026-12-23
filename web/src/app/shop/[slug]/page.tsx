import { notFound } from "next/navigation";
import { MapPin, Phone } from "lucide-react";
import {
  createClient,
  getUserAndRole,
  isRazorpayConfigured,
  isTestPaymentsAllowed,
} from "@/lib/supabase/server";
import { OrderFlow } from "@/components/order-flow";

export const dynamic = "force-dynamic";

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

  const [{ data: pricing }, { data: set }, { user, profile }] = await Promise.all([
    sb
      .from("shop_pricing")
      .select("color,paper_size,sides,price_per_page_paise,enabled")
      .eq("shop_id", shop.id)
      .eq("enabled", true),
    sb.from("platform_settings").select("value").eq("key", "platform_fee_paise").single(),
    getUserAndRole(),
  ]);

  const isStaff = Boolean(user && profile && profile.role !== "customer");
  const customerId = user && profile?.role === "customer" ? user.id : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{shop.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
            <MapPin className="h-4 w-4 text-slate-400" />
            {shop.address}, {shop.city}
            <span className="text-slate-300">·</span>
            <Phone className="h-3.5 w-3.5 text-slate-400" />
            {shop.phone}
          </p>
        </div>
        <span className="badge !bg-emerald-50 !text-emerald-700 !ring-emerald-200/80">No signup needed</span>
      </div>
      {shop.description && <p className="mt-2.5 text-sm text-slate-600">{shop.description}</p>}

      <div className="mt-6">
        {!shop.accepting_orders ? (
          <div className="card text-sm text-slate-600">This shop is not accepting orders right now.</div>
        ) : isStaff ? (
          <div className="card flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              You&apos;re signed in as <b>{profile!.role}</b>. Sign out to place a customer print order from this browser.
            </p>
            <form action="/auth/signout" method="post">
              <button className="btn-ghost !text-xs">Sign out</button>
            </form>
          </div>
        ) : (
          <OrderFlow
            shopId={shop.id}
            userId={customerId}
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
