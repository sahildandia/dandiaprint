import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

/** Vercel Cron: deletes expired documents (retention policy). Protected by CRON_SECRET. */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}` || !process.env.CRON_SECRET)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = createAdminClient();
  const { data: docs } = await db.from("documents").select("id,storage_path").is("deleted_at", null).lt("delete_after", new Date().toISOString()).limit(200);
  if (docs?.length) {
    await db.storage.from("documents").remove(docs.map((d) => d.storage_path));
    await db.from("documents").update({ deleted_at: new Date().toISOString() }).in("id", docs.map((d) => d.id));
  }
  // Orders stuck in pending_payment for >1h are cancelled.
  await db.from("orders").update({ status: "cancelled" }).eq("status", "pending_payment").lt("created_at", new Date(Date.now() - 3600_000).toISOString());
  await db.from("rate_limits").delete().lt("window_start", new Date(Date.now() - 86400_000).toISOString());
  return NextResponse.json({ deleted: docs?.length ?? 0 });
}
