import Link from "next/link";
import { Printer } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";

const HOME: Record<string, string> = { customer: "/customer", shopkeeper: "/shop-admin", admin: "/admin" };

export async function Nav() {
  const { profile } = await getUserAndRole();
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 font-bold text-slate-900">
          <Printer className="h-5 w-5 text-indigo-600" /> SahilPrint
        </Link>
        <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
          <Link href="/how-it-works" className="hidden hover:text-slate-900 sm:block">How it works</Link>
          <Link href="/shops" className="hover:text-slate-900">Find shops</Link>
          {profile ? (
            <>
              <Link href={HOME[profile.role]} className="btn-ghost !py-1.5">Dashboard</Link>
              <form action="/auth/signout" method="post"><button className="hover:text-slate-900">Sign out</button></form>
            </>
          ) : (
            <>
              <Link href="/login" className="hover:text-slate-900">Log in</Link>
              <Link href="/register" className="btn !py-1.5">Sign up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
