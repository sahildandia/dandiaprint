import { NextResponse } from "next/server";
import { getUserAndRole } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/crypto";
import { rateLimit } from "@/lib/orders";
import { createZip } from "@/lib/zip";
import { buildAgentZipFiles } from "@/lib/agent-installer-templates";

/**
 * Generates and downloads a pre-configured, 1-click Windows Print Agent ZIP
 * for the authenticated shopkeeper's approved shop (includes a fresh 60-minute pairing code).
 */
export async function GET(req: Request) {
  const { user, profile, sb } = await getUserAndRole();
  if (!user || !profile || profile.suspended || profile.role !== "shopkeeper") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await rateLimit(`agent-dl:${user.id}`, 10, 300))) {
    return NextResponse.json({ error: "Too many downloads. Please wait a few minutes." }, { status: 429 });
  }

  const { data: shop } = await sb
    .from("shops")
    .select("id,slug,name,status")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!shop || shop.status !== "approved") {
    return NextResponse.json(
      { error: "Your shop must be approved before downloading the Print Agent." },
      { status: 400 },
    );
  }

  const code = randomToken(6).replace(/[^A-Za-z0-9]/g, "A").slice(0, 8).toUpperCase();
  const { error } = await sb.rpc("rpc_generate_pairing_code", {
    p_shop_id: shop.id,
    p_code_hash: sha256(code),
  });
  if (error) {
    return NextResponse.json({ error: error.message || "Could not generate pairing code." }, { status: 500 });
  }

  const serverUrl = (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");
  const zip = createZip(
    buildAgentZipFiles({
      serverUrl,
      shopName: shop.name,
      shopSlug: shop.slug,
      pairingCode: code,
    }),
  );

  return new NextResponse(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="SahilPrint-Agent-${shop.slug}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
