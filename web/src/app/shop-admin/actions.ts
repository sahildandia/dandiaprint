"use server";
import { revalidatePath } from "next/cache";
import { getUserAndRole } from "@/lib/supabase/server";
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
  const { sb } = await myShop();
  const { data, error } = await sb.rpc("rpc_create_paid_shop", {
    p_name: String(fd.get("name") ?? "").trim(),
    p_slug: String(fd.get("slug") ?? "").trim().toLowerCase(),
    p_address: String(fd.get("address") ?? "").trim(),
    p_city: String(fd.get("city") ?? "").trim(),
    p_pincode: String(fd.get("pincode") ?? "").trim(),
    p_phone: String(fd.get("phone") ?? "").trim(),
    p_description: String(fd.get("description") ?? "").trim(),
  });
  if (error) return { error: error.message || "Could not register shop" };
  const res = data as { ok?: boolean; error?: string } | null;
  if (res?.error) return { error: res.error };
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
  const { sb, shop } = await myShop();
  if (!shop || shop.status !== "approved") return { error: "Shop must be approved first" };
  const code = randomToken(6).replace(/[^A-Za-z0-9]/g, "A").slice(0, 8).toUpperCase();
  const { error } = await sb.rpc("rpc_generate_pairing_code", {
    p_shop_id: shop.id,
    p_code_hash: sha256(code),
  });
  if (error) return { error: error.message || "Could not create code" };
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

export async function getShopDocumentUrl(storagePath: string): Promise<{ url?: string; error?: string }> {
  const { sb, shop } = await myShop();
  if (!shop) return { error: "Unauthorized" };
  const { data: doc } = await sb
    .from("documents")
    .select("storage_path,shop_id")
    .eq("storage_path", storagePath)
    .eq("shop_id", shop.id)
    .maybeSingle();
  if (!doc) return { error: "Document not found" };
  const { data, error } = await sb.storage.from("documents").createSignedUrl(doc.storage_path, 120);
  if (error || !data) return { error: "Could not create download link" };
  return { url: data.signedUrl };
}

export async function orderAction(fd: FormData) {
  const { user, sb, shop } = await myShop();
  if (!shop) return;
  const id = String(fd.get("id"));
  const action = String(fd.get("action"));
  const pin = fd.get("pin") ? String(fd.get("pin")).trim() : null;

  if (action === "refund") {
    await refundOrder(id, user.id, "Shop could not fulfil order");
    revalidatePath("/shop-admin");
    return;
  }

  await sb.rpc("rpc_shop_order_action", {
    p_order_id: id,
    p_action: action,
    p_pin: pin,
  });
  revalidatePath("/shop-admin");
}
