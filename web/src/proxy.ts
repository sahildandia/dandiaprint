import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PROTECTED: Record<string, string> = {
  "/customer": "customer",
  "/shop-admin": "shopkeeper",
  "/admin": "admin",
};

export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const {
    data: { user },
  } = await sb.auth.getUser();

  const path = req.nextUrl.pathname;
  const prefix = Object.keys(PROTECTED).find((p) => path === p || path.startsWith(p + "/"));
  if (prefix) {
    if (!user) {
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", path);
      return NextResponse.redirect(url);
    }
    const { data: profile } = await sb.from("profiles").select("role,suspended").eq("id", user.id).single();
    if (!profile || profile.suspended || profile.role !== PROTECTED[prefix]) {
      const url = req.nextUrl.clone();
      url.pathname = profile?.suspended ? "/login" : "/";
      return NextResponse.redirect(url);
    }
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/webhooks|api/agent).*)"],
};
