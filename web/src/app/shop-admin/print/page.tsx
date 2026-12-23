import { getUserAndRole } from "@/lib/supabase/server";
import { ShopAdminNav } from "@/components/shop-admin-nav";
import { OwnerDirectPrint } from "@/components/owner-direct-print";

export const dynamic = "force-dynamic";

export default async function ShopDirectPrintPage() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("id,name,slug,status").eq("owner_id", user!.id).single();
  const { data: agents } = await sb
    .from("print_agents")
    .select("last_heartbeat_at")
    .eq("shop_id", shop!.id)
    .eq("revoked", false);

  const hb = Math.max(0, ...(agents ?? []).map((a) => (a.last_heartbeat_at ? new Date(a.last_heartbeat_at).getTime() : 0)));
  const online = Date.now() - hb < 45_000;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:py-7">
      <ShopAdminNav shopName={shop!.name} slug={shop!.slug} status={shop!.status} active="print" />

      {shop!.status !== "approved" ? (
        <div className="card text-sm text-amber-800">
          Your shop is currently <b className="capitalize">{shop!.status}</b>. Direct printing unlocks once approved.
        </div>
      ) : (
        <OwnerDirectPrint shopId={shop!.id} userId={user!.id} agentOnline={online} />
      )}
    </div>
  );
}
