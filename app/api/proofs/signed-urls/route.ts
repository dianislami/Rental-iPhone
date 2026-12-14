import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  createProofSignedUrls,
  isValidProofBucket,
} from "@/lib/supabase/proof-storage";

// ============================================
// POST: Membuat Signed URL untuk bucket private bukti
// ============================================
export async function POST(request: NextRequest) {
  try {
    const { admin, response } = await requireAdmin();
    if (response) return response;
    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Akses admin diperlukan." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const bucket = body?.bucket;
    const paths = Array.isArray(body?.paths) ? body.paths : [];
    const rawExpiresIn =
      typeof body?.expiresIn === "number" && Number.isFinite(body.expiresIn)
        ? Math.round(body.expiresIn)
        : 3600;
    // Batas aman 60 detik hingga 7 hari (604800 detik) untuk ekspor laporan Excel
    const expiresIn = Math.max(60, Math.min(604800, rawExpiresIn));

    if (!isValidProofBucket(bucket)) {
      return NextResponse.json(
        { success: false, message: "Bucket penyimpanan bukti tidak valid." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const urls = await createProofSignedUrls(supabase, bucket, paths, expiresIn);

    return NextResponse.json(
      {
        success: true,
        urls,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("SIGNED URLS PROOF API ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Gagal memuat tautan gambar bukti.",
      },
      { status: 500 }
    );
  }
}
