import { NextResponse } from "next/server";
import { z } from "zod";
import { createPublicClient, internalRpcSecret } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/orders";

const schema = z.object({
  name: z.string().trim().min(1, "Please enter your full name.").max(100),
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  role: z.enum(["customer", "shopkeeper"]).default("shopkeeper"),
});

/**
 * Instant signup endpoint: creates a pre-confirmed account in Supabase Auth so
 * testing and onboarding never hit hosted Supabase's 2-emails/hour default SMTP limit.
 */
export async function POST(req: Request) {
  if (process.env.INSTANT_SIGNUP === "false") {
    return NextResponse.json({ error: "Instant signup is disabled." }, { status: 403 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!(await rateLimit(`register:${ip}`, 15, 300))) {
    return NextResponse.json({ error: "Too many signup attempts. Please wait a few minutes." }, { status: 429 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }

  const db = createPublicClient();
  const { data, error } = await db.rpc("rpc_register_user", {
    p_server_secret: internalRpcSecret(),
    p_email: parsed.data.email,
    p_password: parsed.data.password,
    p_full_name: parsed.data.name,
    p_role: parsed.data.role,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const res = data as { ok?: boolean; error?: string } | null;
  if (res?.error) {
    return NextResponse.json({ error: res.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
