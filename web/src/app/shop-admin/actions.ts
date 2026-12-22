"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient, getUserAndRole } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/crypto";
import { audit } from "@/lib/orders";
import { refundOrder } from "@/lib/refund";

async function myShop() {
  const { user, sb } = await getUserAndRole();
  if (!user) throw new Error("Unauthorized");
  const { data: shop } = await sb.from("shops").select("id,slug,status").eq("owner_id", user.id).maybeSingle();
  return { user, sb, shop };
}

export async function createShop(fd: FormData) {
  const { user, sb } = await myShop();
  const name = String(fd.get("name") ?? "").trim();
  const slug = String(fd.get("slug") ?? "").trim().toLowerCase();
  const { error } = await sb.from("shops").insert({
    owner_id: user.id, name, slug,
    address: String(fd.get("address")), city: String(fd.get("city")), pincode: String(fd.get("pincode") ?? ""),
    phone: String(fd.get("phone")), description: String(fd.get("description") ?? ""),
  });
  if (error) return { error: error.code === "23505" ? "That shop URL is taken" : "Check your details (URL: lowercase letters, numbers, hyphens)" };
  await audit(user.id, "shop.create", "shop", slug);
  revalidatePath("/shop-admin");
  return { ok: true };
}

export async function updateShop(fd: FormData) {
  const { sb, shop } = await myShop();
  if (!shop) return;
  await sb.from("shops").update({
    name: String(fd.get("name")), address: String(fd.get("address")), city: String(fd.get("city")),
    phone: String(fd.get("phone")), description: String(fd.get("description") ?? ""),
    accepting_orders: fd.get("accepting_orders") === "on",
  }).eq("id", shop.id);
  revalidatePath("/shop-admin");
}

export async function savePricing(fd: FormData) {
  const { sb, shop } = await myShop();
  if (!shop) return;
  const rows = [];
  for (const color of ["bw", "color"]) for (const size of ["A4", "A3", "A5", "Letter", "Legal"]) for (const sides of ["single", "double"]) {
    const v = String(fd.get(`${color}_${size}_${sides}`) ?? "").trim();
    if (v === "") continue;
    const rupees = Number(v);
    if (!isFinite(rupees) || rupees < 0 || rupees > 1000) continue;
    rows.push({ shop_id: shop.id, color, paper_size: size, sides, price_per_page_paise: Math.round(rupees * 100), enabled: true });
  }
  await sb.from("shop_pricing").delete().eq("shop_id", shop.id);
  if (rows.length) await sb.from("shop_pricing").insert(rows);
  revalidatePath("/shop-admin/pricing");
}

export async function togglePause() {
  const { sb, shop } = await myShop();
  if (!shop) return;
  const { data } = await sb.from("shops").select("auto_print_paused").eq("id", shop.id).single();
  await sb.from("shops").update({ auto_print_paused: !data?.auto_print_paused }).eq("id", shop.id);
  revalidatePath("/shop-admin");
}

/** Generates a one-time pairing code (shown once, stored hashed, valid 15 min). */
export async function generatePairingCode(): Promise<{ code?: string; error?: string }> {
  const { shop } = await myShop();
  if (!shop || shop.status !== "approved") return { error: "Shop must be approved first" };
  const code = randomToken(6).replace(/[^A-Za-z0-9]/g, "A").slice(0, 8).toUpperCase();
  const { error } = await createAdminClient().from("print_agents").insert({
    shop_id: shop.id, pairing_code_hash: sha256(code), pairing_expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
  });
  if (error) return { error: "Could not create code" };
  return { code };
}

export async function revokeAgent(fd: FormData) {
  const { sb, shop } = await myShop();
  if (!shop) return;
  await sb.from("print_agents").update({ revoked: true }).eq("id", String(fd.get("id"))).eq("shop_id", shop.id);
  revalidatePath("/shop-admin/printers");
}

export async function setDefaultPrinter(fd: FormData) {
  const { sb, shop } = await myShop();
  if (!shop) return;
  await sb.from("shop_printers").update({ is_default: false }).eq("shop_id", shop.id);
  await sb.from("shop_printers").update({ is_default: true }).eq("id", String(fd.get("id"))).eq("shop_id", shop.id);
  revalidatePath("/shop-admin/printers");
}

export async function orderAction(fd: FormData) {
  const { user, shop } = await myShop();
  if (!shop) return;
  const id = String(fd.get("id")), action = String(fd.get("action"));
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("id,status,shop_id,customer_id,order_no").eq("id", id).single();
  if (!o || o.shop_id !== shop.id) return;

  if (action === "collected" && o.status === "ready_for_collection") {
    await db.from("orders").update({ status: "collected", collected_at: new Date().toISOString() }).eq("id", id);
    await db.from("print_jobs").update({ status: "completed" }).eq("order_id", id).eq("status", "printed_unconfirmed");
  } else if (action === "retry" && ["print_failed", "ready_for_collection"].includes(o.status)) {
    // Retry only re-queues the existing job rows (unique per item) -> no duplicate jobs.
    await db.from("print_jobs").update({ status: "queued", last_error: null }).eq("order_id", id).in("status", ["failed", "printed_unconfirmed"]);
    await db.from("orders").update({ status: "queued" }).eq("id", id);
  } else if (action === "refund" && ["print_failed", "queued", "sent_to_agent"].includes(o.status)) {
    await refundOrder(id, user.id, "Shop could not fulfil order");
  }
  await audit(user.id, `order.${action}`, "order", id);
  revalidatePath("/shop-admin");
}

