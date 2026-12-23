import { randomBytes, randomUUID } from "crypto";
import { NextResponse } from "next/server";
import {
  createClient,
  createPublicClient,
  getUserAndRole,
  internalRpcSecret,
} from "@/lib/supabase/server";
import { rateLimit } from "@/lib/orders";

/**
 * Creates a silent, browser-scoped guest customer session so walk-in customers can
 * upload PDFs, pay, and track their print order without registering or logging in.
 * All Storage and DB RLS policies remain fully enforced per session.
 */
export async function POST(req: Request) {
  const { user, profile } = await getUserAndRole();

  // Reuse existing customer session (guest or registered)
  if (user && profile?.role === "customer" && !profile.suspended) {
    return NextResponse.json({ userId: user.id });
  }

  // Never overwrite an active shopkeeper or admin session
  if (user && profile && profile.role !== "customer") {
    return NextResponse.json(
      { error: `You are signed in as ${profile.role}. Sign out to place a customer print order.` },
      { status: 400 },
    );
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!(await rateLimit(`guest:${ip}`, 30, 3600))) {
    return NextResponse.json({ error: "Too many print sessions. Please try again later." }, { status: 429 });
  }

  const email = `guest-${randomUUID()}@guest.sahilprint.local`;
  const password = randomBytes(24).toString("base64url");

  const pub = createPublicClient();
  const { data, error } = await pub.rpc("rpc_register_user", {
    p_server_secret: internalRpcSecret(),
    p_email: email,
    p_password: password,
    p_full_name: "Walk-in Customer",
    p_role: "customer",
  });

  if (error || (data as { error?: string } | null)?.error) {
    return NextResponse.json({ error: "Could not start print session. Please try again." }, { status: 500 });
  }

  const sb = await createClient();
  const { data: signed, error: signErr } = await sb.auth.signInWithPassword({ email, password });
  if (signErr || !signed.user) {
    return NextResponse.json({ error: "Could not start print session. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ userId: signed.user.id });
}
