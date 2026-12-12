
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  getBranchDisplayName,
  isBranchArchived,
  validateWhatsAppNumber,
} from "@/lib/public-data";

// GET: Mengambil seluruh data cabang (default hanya cabang aktif untuk publik; ?include_archived=1 untuk admin)
export async function GET(request: NextRequest) {
  const includeArchived =
    request.nextUrl.searchParams.get("include_archived") === "1";

  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("branches")
      .select("id, nama_cabang, alamat, kota, no_whatsapp, google_maps_url, created_at")
      .order("nama_cabang", { ascending: true });

    if (error) {
      console.error("GET BRANCHES ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil data cabang.",
        },
        { status: 500 }
      );
    }

    const filtered = includeArchived
      ? data || []
      : (data || []).filter((b) => !isBranchArchived(b));

    return NextResponse.json(
      {
        success: true,
        message: "Data cabang berhasil diambil.",
        total: filtered.length,
        data: filtered,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("GET BRANCHES API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}

// POST: Menambahkan cabang (khusus admin)
export async function POST(request: NextRequest) {
  try {

    // Memeriksa hak akses admin
    const { admin, response } = await requireAdmin();

    if (response) {
    return response;
    }

    if (!admin) {
    return NextResponse.json(
        {
        success: false,
        message: "Akses admin diperlukan.",
        },
        { status: 403 }
    );
    }

    // Membaca request body
    let body;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Request body harus berupa JSON yang valid.",
        },
        { status: 400 }
      );
    }

    const nama_cabang =
      typeof body.nama_cabang === "string"
        ? body.nama_cabang.trim()
        : "";

    const kota =
      typeof body.kota === "string"
        ? body.kota.trim()
        : "";

    const alamat =
      typeof body.alamat === "string"
        ? body.alamat.trim() || null
        : null;

    if (
      body.no_whatsapp !== undefined &&
      body.no_whatsapp !== null &&
      typeof body.no_whatsapp !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format nomor WhatsApp tidak valid.",
        },
        { status: 400 }
      );
    }

    const no_whatsapp =
      typeof body.no_whatsapp === "string"
        ? body.no_whatsapp.trim() || null
        : null;

    if (no_whatsapp) {
      const waCheck = validateWhatsAppNumber(no_whatsapp);
      if (!waCheck.valid) {
        return NextResponse.json(
          {
            success: false,
            message: waCheck.error || "Nomor WhatsApp cabang tidak valid.",
          },
          { status: 400 }
        );
      }
    }

    if (
      body.google_maps_url !== undefined &&
      body.google_maps_url !== null &&
      typeof body.google_maps_url !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tautan Google Maps tidak valid.",
        },
        { status: 400 }
      );
    }

    const google_maps_url =
      typeof body.google_maps_url === "string"
        ? body.google_maps_url.trim() || null
        : null;

    if (google_maps_url) {
      try {
        const parsed = new URL(google_maps_url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }
      } catch {
        return NextResponse.json(
          {
            success: false,
            message:
              "Tautan Google Maps tidak valid. Pastikan diawali dengan https:// atau http://.",
          },
          { status: 400 }
        );
      }
    }

    // Validasi input wajib
    if (!nama_cabang || !kota) {
      return NextResponse.json(
        {
          success: false,
          message: "Nama cabang dan kota wajib diisi.",
        },
        { status: 400 }
      );
    }

    // Menyimpan data cabang (validasi nama cabang tidak boleh sama persis dengan cabang yang sudah ada)
    const supabase = await createClient();

    const { data: existingBranches, error: checkErr } = await supabase
      .from("branches")
      .select("id, nama_cabang");

    if (!checkErr && Array.isArray(existingBranches)) {
      const normalizedNew = getBranchDisplayName({ nama_cabang }).toLowerCase();
      const isDuplicate = existingBranches.some(
        (b) => getBranchDisplayName(b).toLowerCase() === normalizedNew
      );
      if (isDuplicate) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Nama cabang sudah terdaftar. Tidak boleh sama persis dengan cabang yang sudah ada.",
          },
          { status: 409 }
        );
      }
    }

    const { data, error } = await supabase
      .from("branches")
      .insert({
        nama_cabang,
        kota,
        alamat: alamat || null,
        no_whatsapp,
        google_maps_url,
      })
      .select("id, nama_cabang, alamat, kota, no_whatsapp, google_maps_url, created_at")
      .single();

    if (error) {
      console.error("CREATE BRANCH ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal menambahkan cabang.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Cabang berhasil ditambahkan.",
        data,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("CREATE BRANCH API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
