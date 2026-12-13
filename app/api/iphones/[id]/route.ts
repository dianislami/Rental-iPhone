
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { uploadIphoneImage } from "@/lib/supabase/iphone-storage";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET: Detail iPhone
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;

    if (!uuidRegex.test(id)) {
      return NextResponse.json(
        { success: false, message: "ID iPhone tidak valid." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    const { data, error } = await supabase
      .from("iphones")
      .select(`
        *,
        branches (
          nama_cabang,
          kota
        )
      `)
      .eq("id", id)
      .maybeSingle();

    if (error) {
      console.error("GET IPHONE DETAIL ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil detail iPhone.",
        },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          success: false,
          message: "Unit iPhone tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Detail iPhone berhasil diambil.",
        data,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("GET IPHONE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}

// PATCH: Memperbarui data iPhone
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

    if (!uuidRegex.test(id)) {
      return NextResponse.json(
        { success: false, message: "ID iPhone tidak valid." },
        { status: 400 }
      );
    }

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

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, message: "Format data tidak valid." },
        { status: 400 }
      );
    }

    const updates: Record<string, string | number | null> = {};

    const stringFields = [
      "nama_unit",
      "tipe",
      "storage",
      "warna",
      "battery_health",
    ];

    for (const field of stringFields) {
      if (Object.hasOwn(body, field)) {
        if (
          typeof body[field] !== "string" ||
          !body[field].trim()
        ) {
          return NextResponse.json(
            {
              success: false,
              message: `${field} tidak boleh kosong.`,
            },
            { status: 400 }
          );
        }

        updates[field] = body[field].trim();
      }
    }

    if (typeof updates.battery_health === "string") {
      const bhMatch = updates.battery_health.match(/^(\d{1,3})%?$/);
      const bhNum = bhMatch ? Number(bhMatch[1]) : NaN;
      if (!bhMatch || !Number.isInteger(bhNum) || bhNum < 0 || bhNum > 100) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Battery Health wajib berupa angka antara 0% sampai 100% (tanpa huruf atau tanda minus).",
          },
          { status: 400 }
        );
      }
      updates.battery_health = `${bhNum}%`;
    }

    if (Object.hasOwn(body, "branch_id")) {
      if (
        typeof body.branch_id !== "string" ||
        !uuidRegex.test(body.branch_id)
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Format branch_id tidak valid.",
          },
          { status: 400 }
        );
      }

      updates.branch_id = body.branch_id;
    }

    if (Object.hasOwn(body, "status")) {
      const allowedStatus = [
        "aktif",
        "perawatan",
        "nonaktif",
      ];

      if (
        typeof body.status !== "string" ||
        !allowedStatus.includes(body.status)
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Status harus aktif, perawatan, atau nonaktif.",
          },
          { status: 400 }
        );
      }

      updates.status = body.status;
    }

    for (const field of ["deskripsi", "image_url"]) {
      if (Object.hasOwn(body, field)) {
        if (
          body[field] !== null &&
          typeof body[field] !== "string"
        ) {
          return NextResponse.json(
            {
              success: false,
              message: `${field} harus berupa string atau null.`,
            },
            { status: 400 }
          );
        }

        updates[field] =
          typeof body[field] === "string"
            ? body[field].trim() || null
            : null;
      }
    }

    if (Object.hasOwn(body, "display_order")) {
      if (
        !Number.isInteger(body.display_order) ||
        body.display_order < 0
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "display_order harus berupa bilangan bulat nonnegatif.",
          },
          { status: 400 }
        );
      }

      updates.display_order = body.display_order;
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

    // Ambil branch_id sebelumnya sebelum update (untuk aturan pemindahan cabang)
    let previousBranchId: string | null = null;
    if (typeof updates.branch_id === "string") {
      const { data: existingUnit } = await supabase
        .from("iphones")
        .select("branch_id")
        .eq("id", id)
        .maybeSingle();
      previousBranchId = existingUnit?.branch_id || null;
    }

    let uploadedFilePath: string | null = null;

    // Jika admin mengganti gambar, upload ke Supabase Storage
    if (
      typeof updates.image_url === "string" &&
      updates.image_url.startsWith("data:")
    ) {
      if (!updates.image_url.startsWith("data:image/")) {
        return NextResponse.json(
          {
            success: false,
            message: "Format gambar tidak valid.",
          },
          { status: 400 }
        );
      }

      try {
        const uploaded = await uploadIphoneImage(
          supabase,
          updates.image_url
        );

        updates.image_url = uploaded.publicUrl;
        uploadedFilePath = uploaded.filePath;
      } catch (error) {
        console.error("UPLOAD IPHONE IMAGE ERROR:", error);

        return NextResponse.json(
          {
            success: false,
            message:
              error instanceof Error
                ? error.message
                : "Gagal mengunggah gambar.",
          },
          { status: 400 }
        );
      }
    }

    // Perbarui database
    const { data, error } = await supabase
      .from("iphones")
      .update(updates)
      .eq("id", id)
      .select()
      .maybeSingle();

    // Bersihkan gambar baru jika update database gagal
    if (error || !data) {
      if (uploadedFilePath) {
        const { error: cleanupError } = await supabase.storage
          .from("iphone-images")
          .remove([uploadedFilePath]);

        if (cleanupError) {
          console.error(
            "CLEANUP IMAGE ERROR:",
            cleanupError
          );
        }
      }
    }

    if (error) {
      console.error("UPDATE IPHONE ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal memperbarui data iPhone.",
        },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          success: false,
          message: "Unit iPhone tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    // Jika unit dipindahkan ke cabang lain:
    // - HANYA transaksi aktif (sedang_disewa & terjadwal) yang ikut pindah ke cabang baru
    // - Transaksi selesai & dibatalkan TETAP bertahan di cabang sebelumnya (arsip & keuangan tetap di cabang lama)
    if (
      typeof updates.branch_id === "string" &&
      previousBranchId &&
      previousBranchId !== updates.branch_id
    ) {
      const { error: moveRentalsErr } = await supabase
        .from("rentals")
        .update({ branch_id: updates.branch_id })
        .eq("iphone_id", id)
        .in("status_sewa", ["sedang_disewa", "terjadwal"]);

      if (moveRentalsErr) {
        console.error(
          "MOVE ACTIVE RENTALS ON BRANCH CHANGE ERROR:",
          moveRentalsErr
        );
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "Data iPhone berhasil diperbarui.",
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("UPDATE IPHONE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}

// DELETE: Menghapus unit iPhone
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

    if (!uuidRegex.test(id)) {
      return NextResponse.json(
        { success: false, message: "ID iPhone tidak valid." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 1. Cek apakah unit masih terhubung dengan transaksi rental
    const { data: relatedRentals, error: rentalCheckError } = await supabase
      .from("rentals")
      .select("id, status_sewa")
      .eq("iphone_id", id);

    if (rentalCheckError) {
      console.error("CHECK RENTALS BEFORE DELETE IPHONE ERROR:", rentalCheckError);
    }

    if (Array.isArray(relatedRentals) && relatedRentals.length > 0) {
      const activeCount = relatedRentals.filter(
        (r) =>
          r.status_sewa === "sedang_disewa" || r.status_sewa === "terjadwal"
      ).length;

      return NextResponse.json(
        {
          success: false,
          has_rentals: true,
          total_rentals: relatedRentals.length,
          active_rentals: activeCount,
          message:
            activeCount > 0
              ? `Unit tidak dapat dihapus karena masih memiliki ${activeCount} transaksi aktif/terjadwal. Selesaikan atau batalkan transaksi terlebih dahulu.`
              : `Unit memiliki ${relatedRentals.length} riwayat transaksi sewa sehingga tidak bisa dihapus permanen agar laporan keuangan tetap utuh. Ubah status unit menjadi Nonaktif (Arsip) untuk menyembunyikannya dari katalog.`,
        },
        { status: 409 }
      );
    }

    // 2. Hapus seluruh varian harga milik unit ini terlebih dahulu agar tidak terblokir foreign key (23503)
    const { error: deleteVariantsError } = await supabase
      .from("price_variants")
      .delete()
      .eq("iphone_id", id);

    if (deleteVariantsError) {
      console.error("DELETE IPHONE VARIANTS ERROR:", deleteVariantsError);
      if (deleteVariantsError.code === "23503") {
        return NextResponse.json(
          {
            success: false,
            has_rentals: true,
            message:
              "Varian harga unit ini masih digunakan oleh riwayat transaksi sewa. Nonaktifkan (arsipkan) unit untuk menyembunyikannya dari katalog.",
          },
          { status: 409 }
        );
      }
    }

    // 3. Hapus unit iPhone dari tabel iphones
    const { data, error } = await supabase
      .from("iphones")
      .delete()
      .eq("id", id)
      .select("id, nama_unit, tipe")
      .maybeSingle();

    if (error) {
      console.error("DELETE IPHONE ERROR:", error);

      if (error.code === "23503") {
        return NextResponse.json(
          {
            success: false,
            has_rentals: true,
            message:
              "Unit tidak dapat dihapus permanen karena masih digunakan oleh riwayat transaksi. Anda dapat menonaktifkan (mengarsipkan) unit agar tidak tampil di katalog.",
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          message: "Gagal menghapus unit iPhone.",
        },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          success: false,
          message: "Unit iPhone tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Unit iPhone berhasil dihapus.",
        data,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE IPHONE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
