import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { createAdminClient, getUserAndRole } from "@/lib/supabase/server";
import { sha256 } from "@/lib/crypto";
import { rateLimit } from "@/lib/orders";

/**
 * After the browser uploads to its own folder in the private bucket, this route validates the
 * file server-side (magic bytes, size, PDF integrity, page count) and records it.
 * Page count is NEVER trusted from the client because it drives pricing.
 */
export async function POST(req: Request) {
  const { user, profile } = await getUserAndRole();
  if (!user || profile?.suspended) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await rateLimit(`doc:${user.id}`, 30, 60))) return NextResponse.json({ error: "Too many uploads" }, { status: 429 });
  const { path, name, shopId } = (await req.json().catch(() => ({}))) as { path?: string; name?: string; shopId?: string };
  if (!path || !name || !shopId || !path.startsWith(`${user.id}/`) || path.includes(".."))
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const db = createAdminClient();
  const { data: settings } = await db.from("platform_settings").select("key,value");
  const s = Object.fromEntries((settings ?? []).map((r) => [r.key, r.value]));
  const maxBytes = Number(s.max_file_mb ?? 25) * 1024 * 1024;
  const maxPages = Number(s.max_pages_per_file ?? 500);
  const retentionH = Number(s.document_retention_hours ?? 48);

  const reject = async (msg: string) => {
    await db.storage.from("documents").remove([path]);
    return NextResponse.json({ error: msg }, { status: 400 });
  };

  const { data: blob, error } = await db.storage.from("documents").download(path);
  if (error || !blob) return NextResponse.json({ error: "Upload not found. Please retry." }, { status: 400 });
  const buf = Buffer.from(await blob.arrayBuffer());
  if (buf.length > maxBytes) return reject(`File is larger than ${s.max_file_mb ?? 25} MB`);
  if (buf.subarray(0, 5).toString() !== "%PDF-") return reject("Only valid PDF files are supported");

  let pages: number;
  try {
    const pdf = await PDFDocument.load(buf, { ignoreEncryption: false });
    pages = pdf.getPageCount();
  } catch {
    return reject("This PDF is corrupted or password-protected");
  }
  if (pages < 1 || pages > maxPages) return reject(`PDF must have 1-${maxPages} pages`);

  const { data: doc, error: insErr } = await db
    .from("documents")
    .insert({
      owner_id: user.id,
      shop_id: shopId,
      storage_path: path,
      original_name: name.slice(0, 200),
      size_bytes: buf.length,
      page_count: pages,
      sha256: sha256(buf),
      delete_after: new Date(Date.now() + retentionH * 3600_000).toISOString(),
    })
    .select("id,page_count,original_name")
    .single();
  if (insErr) return NextResponse.json({ error: "Could not save document" }, { status: 500 });
  return NextResponse.json(doc);
}
