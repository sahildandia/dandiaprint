import Link from "next/link";
import { Bell, LogOut, Printer } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";
import { MobileNavMenu } from "@/components/mobile-nav-menu";

const HOME: Record<string, string> = { customer: "/customer", shopkeeper: "/shop-admin", admin: "/admin" };

export async function Nav() {
  const { user, profile, sb } = await getUserAndRole();
  const isGuest = Boolean(user?.email?.endsWith("@guest.sahilprint.local"));
  const dashboardHref = profile ? HOME[profile.role] ?? "/" : null;

  let unread = 0;
  if (user && !isGuest) {
    const { count } = await sb
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("read", false);
    unread = count ?? 0;
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-bold tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Printer className="h-4 w-4" />
          </span>
          <span>SahilPrint</span>
        </Link>

        {/* Desktop navigation */}
        <nav className="hidden sm:flex shrink-0 items-center gap-2 text-sm font-medium text-slate-600">
          <Link
            href="/how-it-works"
            className="hidden whitespace-nowrap rounded-lg px-2.5 py-1.5 transition hover:bg-slate-100 hover:text-slate-900 md:block"
          >
            How it works
          </Link>
          <Link
            href="/shops"
            className="whitespace-nowrap rounded-lg px-2.5 py-1.5 transition hover:bg-slate-100 hover:text-slate-900"
          >
            Find shops
          </Link>

          {profile && !isGuest && dashboardHref ? (
            <>
              <Link
                href={dashboardHref}
                className="whitespace-nowrap rounded-lg bg-slate-100 px-3 py-1.5 text-slate-900 transition hover:bg-slate-200/80"
              >
                Dashboard
              </Link>
              <Link
                href="/notifications"
                className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </Link>
              <form action="/auth/signout" method="post" className="shrink-0">
                <button
                  className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign out</span>
                </button>
              </form>
            </>
          ) : (
            <>
              {isGuest && (
                <Link
                  href="/customer"
                  className="whitespace-nowrap rounded-lg bg-slate-100 px-3 py-1.5 text-slate-900 transition hover:bg-slate-200/80"
                >
                  My Prints
                </Link>
              )}
              <Link
                href="/login"
                className="whitespace-nowrap rounded-lg px-2.5 py-1.5 transition hover:bg-slate-100 hover:text-slate-900"
              >
                Shop login
              </Link>
              <Link
                href="/register"
                className="btn shrink-0 whitespace-nowrap !px-3.5 !py-1.5"
              >
                Register shop
              </Link>
            </>
          )}
        </nav>

        {/* Mobile quick CTA + hamburger menu */}
        <div className="flex items-center gap-2 sm:hidden">
          {profile && !isGuest && dashboardHref ? (
            <Link
              href={dashboardHref}
              className="btn whitespace-nowrap !px-3 !py-1.5 !text-xs"
            >
              Dashboard
            </Link>
          ) : (
            <Link
              href="/shops"
              className="btn whitespace-nowrap !px-3 !py-1.5 !text-xs"
            >
              Find shops
            </Link>
          )}
          <MobileNavMenu
            role={profile?.role ?? null}
            isGuest={isGuest}
            dashboardHref={dashboardHref}
            unread={unread}
          />
        </div>
      </div>
    </header>
  );
}
