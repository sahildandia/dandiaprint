import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getUserAndRole,
  internalRpcSecret,
  isTestPaymentsAllowed,
} from "@/lib/supabase/server";

const bodySchema = z.object({
  orderId: z.string().uuid(),
  outcome: z.enum(["success", "failed"]),
  method: z.enum(["test_upi", "test_card", "test_netbanking"]).default("test_upi"),
});

/**
 * Simulated test payment settlement endpoint (server-secret guarded).
 * Disabled automatically when ALLOW_TEST_PAYMENTS !== "true".
 */
export async function POST(req: Request) {
  if (!isTestPaymentsAllowed()) {
    return NextResponse.json({ error: "Test payments are disabled" }, { status: 403 });
  }

  const { user, sb } = await getUserAndRole();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { data, error } = await sb.rpc("rpc_complete_test_payment", {
    p_server_secret: internalRpcSecret(),
    p_order_id: parsed.data.orderId,
    p_outcome: parsed.data.outcome,
    p_method: parsed.data.method,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json(data);
}
