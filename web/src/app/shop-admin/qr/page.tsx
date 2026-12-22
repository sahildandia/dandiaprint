import QRCode from "qrcode";
import { getUserAndRole } from "@/lib/supabase/server";

export default async function QR() {
  const { user, sb } = await getUserAndRole();
  const { data: shop } = await sb.from("shops").select("slug,name").eq("owner_id", user!.id).single();
  const url = `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/shop/${shop!.slug}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 2, width: 320 });
  const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  return (
    <div className="mx-auto max-w-md px-4 py-10 text-center">
      <h1 className="text-2xl font-bold">{shop!.name} — QR code</h1>
      <div className="card mt-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={dataUrl} alt={`QR code for ${url}`} className="mx-auto" width={320} height={320} />
        <p className="mt-2 break-all text-sm text-slate-600">{url}</p>
        <div className="mt-4 flex justify-center gap-2">
          <a href={dataUrl} download={`${shop!.slug}-qr.svg`} className="btn">Download</a>
        </div>
        <p className="mt-3 text-xs text-slate-500">The QR encodes your permanent shop URL, so it keeps working when you edit your profile. Print it and place it at your counter.</p>
      </div>
    </div>
  );
}
