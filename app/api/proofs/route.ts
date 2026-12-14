import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  isValidProofBucket,
  removeProofFiles,
  uploadProofFile,
} from "@/lib/supabase/proof-storage";

// ============================================
// POST: Upload 1 gambar bukti ke bucket private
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

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Request upload harus berupa multipart/form-data.",
        },
        { status: 400 }
      );
    }

    const bucket = formData.get("bucket");
    const file = formData.get("file");

    if (!isValidProofBucket(bucket)) {
      return NextResponse.json(
        {
          success: false,
          message: "Target bucket penyimpanan bukti tidak valid.",
        },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          success: false,
          message: "File gambar bukti wajib disertakan.",
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    try {
      const metadata = await uploadProofFile(supabase, bucket, file);
      return NextResponse.json(
        {
          success: true,
          message: "Gambar bukti berhasil diunggah.",
          data: metadata,
        },
        { status: 201 }
      );
    } catch (uploadErr) {
      const msg =
        uploadErr instanceof Error
          ? uploadErr.message
          : "Gagal mengunggah gambar bukti.";
      return NextResponse.json(
        {
          success: false,
          message: msg,
        },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error("UPLOAD PROOF API ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server saat mengunggah bukti.",
      },
      { status: 500 }
    );
  }
}

// ============================================
// DELETE: Hapus file bukti dari Storage (rollback/cleanup)
// ============================================
export async function DELETE(request: NextRequest) {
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

    if (!isValidProofBucket(bucket)) {
      return NextResponse.json(
        { success: false, message: "Bucket bukti tidak valid." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    await removeProofFiles(supabase, bucket, paths);

    return NextResponse.json(
      {
        success: true,
        message: "File bukti berhasil dihapus dari Storage.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE PROOF API ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Gagal menghapus file bukti dari Storage.",
      },
      { status: 500 }
    );
  }
}
