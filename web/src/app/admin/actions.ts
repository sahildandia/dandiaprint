"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient, getUserAndRole } from "@/lib/supabase/server";
import { audit } from "@/lib/orders";
import { refundOrder } from "@/lib/refund";

async function requireAdmin() {
  const { user, profile } = await getUserAndRole();
  if (!user || profile?.role !== "admin" || profile.suspended) throw new Error("Forbidden");
  return user;
}

export async function setShopStatus(fd: FormData) {
  const admin = await requireAdmin();
  const status = String(fd.get("status"));
  if (!["approved", "rejected", "suspended"].includes(status)) return;
  const id = String(fd.get("id"));
  await createAdminClient().from("shops").update({ status }).eq("id", id);
  await audit(admin.id, `shop.${status}`, "shop", id);
  revalidatePath("/admin");
}

export async function setSuspended(fd: FormData) {
  const admin = await requireAdmin();
  const id = String(fd.get("id"));
  if (id === admin.id) return;
  await createAdminClient().from("profiles").update({ suspended: fd.get("suspend") === "1" }).eq("id", id);
  await audit(admin.id, "user.suspend_toggle", "profile", id);
  revalidatePath("/admin");
}

export async function adminRefund(fd: FormData) {
  const admin = await requireAdmin();
  await refundOrder(String(fd.get("id")), admin.id, "Admin refund");
  revalidatePath("/admin");
}

export async function saveSettings(fd: FormData) {
  const admin = await requireAdmin();
  const db = createAdminClient();
  for (const k of ["platform_fee_paise", "default_commission_percent", "document_retention_hours"]) {
    const n = Number(fd.get(k));
    if (isFinite(n) && n >= 0) await db.from("platform_settings").upsert({ key: k, value: n, updated_at: new Date().toISOString() });
  }
  await audit(admin.id, "settings.update");
  revalidatePath("/admin");
}
