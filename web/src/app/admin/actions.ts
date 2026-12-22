"use server";
import { revalidatePath } from "next/cache";
import { getUserAndRole } from "@/lib/supabase/server";
import { audit } from "@/lib/orders";
import { refundOrder } from "@/lib/refund";

async function requireAdmin() {
  const { user, profile, sb } = await getUserAndRole();
  if (!user || profile?.role !== "admin" || profile.suspended) throw new Error("Forbidden");
  return { user, sb };
}

export async function setShopStatus(fd: FormData) {
  const { user, sb } = await requireAdmin();
  const status = String(fd.get("status"));
  if (!["approved", "rejected", "suspended"].includes(status)) return;
  const id = String(fd.get("id"));
  await sb.from("shops").update({ status }).eq("id", id);
  await audit(user.id, `shop.${status}`, "shop", id);
  revalidatePath("/admin");
}

export async function setSuspended(fd: FormData) {
  const { user, sb } = await requireAdmin();
  const id = String(fd.get("id"));
  if (id === user.id) return;
  await sb.from("profiles").update({ suspended: fd.get("suspend") === "1" }).eq("id", id);
  await audit(user.id, "user.suspend_toggle", "profile", id);
  revalidatePath("/admin");
}

export async function adminRefund(fd: FormData) {
  const { user } = await requireAdmin();
  await refundOrder(String(fd.get("id")), user.id, "Admin refund");
  revalidatePath("/admin");
}

export async function saveSettings(fd: FormData) {
  const { user, sb } = await requireAdmin();
  for (const k of ["platform_fee_paise", "default_commission_percent", "document_retention_hours"]) {
    const n = Number(fd.get(k));
    if (isFinite(n) && n >= 0) {
      await sb.from("platform_settings").upsert({ key: k, value: n, updated_at: new Date().toISOString() });
    }
  }
  await audit(user.id, "settings.update");
  revalidatePath("/admin");
}
