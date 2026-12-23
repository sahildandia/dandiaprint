"use client";
import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

export function MobileNavMenu({
  role,
  isGuest,
  dashboardHref,
  unread,
}: {
  role: string | null;
  isGuest: boolean;
  dashboardHref: string | null;
  unread: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="sm:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Close menu" : "Open menu"}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50"
      >
        {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {open && (
        <div className="fixed inset-x-0 top-14 z-40 border-b border-slate-200 bg-white px-4 py-3 shadow-lg">
          <div className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            <Link
              href="/shops"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2.5 hover:bg-slate-50"
            >
              Find shops
            </Link>
            <Link
              href="/how-it-works"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2.5 hover:bg-slate-50"
            >
              How it works
            </Link>

            {role && !isGuest && dashboardHref ? (
              <>
                <Link
                  href={dashboardHref}
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-indigo-700 hover:bg-indigo-50"
                >
                  Dashboard
                </Link>
                <Link
                  href="/notifications"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between rounded-lg px-3 py-2.5 hover:bg-slate-50"
                >
                  <span>Notifications</span>
                  {unread > 0 && (
                    <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  )}
                </Link>
                <form action="/auth/signout" method="post" className="mt-1 border-t border-slate-100 pt-2">
                  <button className="w-full rounded-lg px-3 py-2 text-left text-red-600 hover:bg-red-50">
                    Sign out
                  </button>
                </form>
              </>
            ) : (
              <>
                {isGuest && (
                  <Link
                    href="/customer"
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-indigo-700 hover:bg-indigo-50"
                  >
                    My Prints
                  </Link>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                  <Link
                    href="/login"
                    onClick={() => setOpen(false)}
                    className="btn-ghost !py-2 !text-xs"
                  >
                    Shop login
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setOpen(false)}
                    className="btn !py-2 !text-xs"
                  >
                    Register shop
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
