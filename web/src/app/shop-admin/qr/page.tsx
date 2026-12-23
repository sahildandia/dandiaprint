import QRCode from "qrcode";
import { Download, Printer } from "lucide-react";
import { getUserAndRole } from "@/lib/supabase/server";
import { ShopAdminNav } from "@/components/shop-admin-nav";

export const dynamic = "force-dynamic";

export default async function QR() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("slug,name,status").eq("owner_id", user!.id).single();
  const url = `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/shop/${shop!.slug}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 2, width: 260 });
  const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7">
      <ShopAdminNav shopName={shop!.name} slug={shop!.slug} status={shop!.status} active="qr" />

      <div className="mx-auto max-w-sm">
        <div className="panel p-6 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Printer className="h-3.5 w-3.5" /> Scan to Print
          </div>
          <h2 className="mt-3 text-lg font-bold text-slate-900">{shop!.name}</h2>
          <p className="mt-0.5 text-xs text-slate-500">Upload PDF · Pay online · Collect printout</p>

          <div className="my-5 inline-block rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={dataUrl} alt={`QR code for ${url}`} className="mx-auto" width={220} height={220} />
          </div>

          <p className="break-all rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-600">{url}</p>

          <div className="mt-5 flex justify-center">
            <a href={dataUrl} download={`${shop!.slug}-qr.svg`} className="btn w-full">
              <Download className="h-4 w-4" /> Download Counter QR (.svg)
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
