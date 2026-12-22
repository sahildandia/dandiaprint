import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sha256 } from "@/lib/crypto";

/** Authenticate a Print Agent by bearer token. Returns agent row or null. */
export async function authAgent(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const db = createAdminClient();
  const { data } = await db
    .from("print_agents")
    .select("id,shop_id,revoked")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  if (!data || data.revoked) return null;
  return data;
}

export const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });
