import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Bell } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const { user, profile, sb } = await getUserAndRole();
  if (!user) redirect("/login?next=/notifications");

  const { data: items } = await sb
    .from("notifications")
    .select("id,title,body,order_id,read,created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  async function markAllRead() {
    "use server";
    const { user: u, sb: client } = await getUserAndRole();
    if (!u) return;
    await client.from("notifications").update({ read: true }).eq("user_id", u.id).eq("read", false);
    revalidatePath("/notifications");
  }

  const hasUnread = items?.some((i) => !i.read);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Bell className="h-6 w-6 text-indigo-600" /> Notifications
        </h1>
        {hasUnread && (
          <form action={markAllRead}>
            <button className="btn-ghost !py-1.5">Mark all read</button>
          </form>
        )}
      </div>

      <div className="mt-6 space-y-3">
        {items?.map((n) => {
          const href =
            n.order_id && profile?.role === "customer"
              ? `/customer/orders/${n.order_id}`
              : profile?.role === "shopkeeper"
                ? "/shop-admin"
                : null;
          return (
            <div
              key={n.id}
              className={`card ${n.read ? "opacity-75" : "border-indigo-200 bg-indigo-50/40"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-sm text-slate-600">{n.body}</p>}
                  <p className="mt-1 text-xs text-slate-400">{new Date(n.created_at).toLocaleString()}</p>
                </div>
                {href && (
                  <Link href={href} className="text-xs font-medium text-indigo-600 hover:underline">
                    View
                  </Link>
                )}
              </div>
            </div>
          );
        })}
        {!items?.length && <p className="card text-slate-600">No notifications yet.</p>}
      </div>
    </div>
  );
}
