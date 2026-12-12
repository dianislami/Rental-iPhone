
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

// GET: Mengambil detail cabang
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;

    const supabase = await createClient();

    const { data, error } = await supabase
      .from("branches")
      .select("id, nama_cabang, alamat, kota, no_whatsapp, google_maps_url, created_at")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      console.error("GET BRANCH DETAIL ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil detail cabang.",
        },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          success: false,
          message: "Cabang tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Detail cabang berhasil diambil.",
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET BRANCH API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}

// PATCH: Memperbarui data cabang
export async function PATCH(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { admin, response } = await requireAdmin();

    if (response) return response;

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Akses admin diperlukan." },
        { status: 403 }
      );
    }

    const { id } = await params;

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

    const updates: {
      nama_cabang?: string;
      kota?: string;
      alamat?: string | null;
      no_whatsapp?: string | null;
      google_maps_url?: string | null;
    } = {};

    if (Object.hasOwn(body, "nama_cabang")) {
      if (
        typeof body.nama_cabang !== "string" ||
        !body.nama_cabang.trim()
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Nama cabang tidak boleh kosong.",
          },
          { status: 400 }
        );
      }

      updates.nama_cabang = body.nama_cabang.trim();
    }

    if (Object.hasOwn(body, "kota")) {
      if (
        typeof body.kota !== "string" ||
        !body.kota.trim()
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Kota tidak boleh kosong.",
          },
          { status: 400 }
        );
      }

      updates.kota = body.kota.trim();
    }

    if (Object.hasOwn(body, "alamat")) {
      if (
        body.alamat !== null &&
        typeof body.alamat !== "string"
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Format alamat tidak valid.",
          },
          { status: 400 }
        );
      }

      updates.alamat =
        typeof body.alamat === "string"
          ? body.alamat.trim() || null
          : null;
    }

    if (Object.hasOwn(body, "no_whatsapp")) {
      if (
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

      const trimmedWa =
        typeof body.no_whatsapp === "string"
          ? body.no_whatsapp.trim() || null
          : null;

      if (trimmedWa) {
        const waDigits = trimmedWa.replace(/\D/g, "");
        if (waDigits.length < 8 || waDigits.length > 15) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Nomor WhatsApp cabang tidak valid. Gunakan 8–15 digit angka (contoh: 081234567890 atau +62 812-3456-7890).",
            },
            { status: 400 }
          );
        }
      }

      updates.no_whatsapp = trimmedWa;
    }

    if (Object.hasOwn(body, "google_maps_url")) {
      if (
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

      const trimmedMaps =
        typeof body.google_maps_url === "string"
          ? body.google_maps_url.trim() || null
          : null;

      if (trimmedMaps) {
        try {
          const parsed = new URL(trimmedMaps);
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

      updates.google_maps_url = trimmedMaps;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Tidak ada data yang diperbarui.",
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Validasi nama cabang tidak boleh sama persis dengan cabang lain yang sudah ada
    if (updates.nama_cabang) {
      const { data: existingBranches, error: checkErr } = await supabase
        .from("branches")
        .select("id, nama_cabang");

      if (!checkErr && Array.isArray(existingBranches)) {
        const normalizedTarget = updates.nama_cabang.toLowerCase();
        const isDuplicate = existingBranches.some(
          (b) =>
            b.id !== id &&
            (b.nama_cabang || "").trim().toLowerCase() === normalizedTarget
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
    }

    const { data, error } = await supabase
      .from("branches")
      .update(updates)
      .eq("id", id)
      .select("id, nama_cabang, alamat, kota, no_whatsapp, google_maps_url, created_at")
      .maybeSingle();

    if (error) {
      console.error("UPDATE BRANCH ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal memperbarui data cabang.",
        },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          success: false,
          message: "Cabang tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Data cabang berhasil diperbarui.",
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("UPDATE BRANCH API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}

// DELETE: Menghapus data cabang
export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { admin, response } = await requireAdmin();

    if (response) return response;

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Akses admin diperlukan." },
        { status: 403 }
      );
    }

    const { id } = await params;

    const supabase = await createClient();

    const { data, error } = await supabase
      .from("branches")
      .delete()
      .eq("id", id)
      .select("id, nama_cabang, kota")
      .maybeSingle();

    if (error) {
      console.error("DELETE BRANCH ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal menghapus cabang. Periksa apakah cabang masih digunakan oleh data lain.",
        },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          success: false,
          message: "Cabang tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Cabang berhasil dihapus.",
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE BRANCH API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
    