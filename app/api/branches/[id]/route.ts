
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  BRANCH_ARCHIVE_PREFIX,
  getBranchDisplayName,
  isBranchArchived,
  validateWhatsAppNumber,
} from "@/lib/public-data";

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
        const waCheck = validateWhatsAppNumber(trimmedWa);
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

    const wantsArchive =
      Object.hasOwn(body, "archived") && typeof body.archived === "boolean"
        ? (body.archived as boolean)
        : undefined;

    if (Object.keys(updates).length === 0 && wantsArchive === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: "Tidak ada data yang diperbarui.",
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Tangani permintaan Arsip / Pulihkan Cabang
    if (wantsArchive !== undefined) {
      const { data: currentBranch, error: currentErr } = await supabase
        .from("branches")
        .select("id, nama_cabang")
        .eq("id", id)
        .maybeSingle();

      if (currentErr || !currentBranch) {
        return NextResponse.json(
          { success: false, message: "Cabang tidak ditemukan." },
          { status: 404 }
        );
      }

      if (wantsArchive) {
        // Cabang boleh diarsipkan meskipun masih ada transaksi berjalan:
        // cabang langsung disembunyikan dari publik & tidak bisa menerima transaksi baru,
        // sementara transaksi yang sudah berjalan tetap dapat diedit hingga selesai.
        const cleanName = getBranchDisplayName(
          updates.nama_cabang ? { nama_cabang: updates.nama_cabang } : currentBranch
        );
        updates.nama_cabang = `${BRANCH_ARCHIVE_PREFIX}${cleanName}`;

        // Nonaktifkan seluruh unit di cabang ini agar tidak muncul di katalog publik
        await supabase
          .from("iphones")
          .update({ status: "nonaktif" })
          .eq("branch_id", id);
      } else {
        // Pulihkan cabang dari arsip & aktifkan kembali seluruh produk/unit di dalamnya
        const cleanName = getBranchDisplayName(
          updates.nama_cabang ? { nama_cabang: updates.nama_cabang } : currentBranch
        );
        updates.nama_cabang = cleanName;

        await supabase
          .from("iphones")
          .update({ status: "aktif" })
          .eq("branch_id", id)
          .eq("status", "nonaktif");
      }
    } else if (updates.nama_cabang) {
      // Pertahankan status arsip jika sedang mengedit nama cabang yang diarsipkan
      const { data: currentBranch } = await supabase
        .from("branches")
        .select("nama_cabang")
        .eq("id", id)
        .maybeSingle();

      const cleanName = getBranchDisplayName({
        nama_cabang: updates.nama_cabang,
      });
      updates.nama_cabang = isBranchArchived(currentBranch)
        ? `${BRANCH_ARCHIVE_PREFIX}${cleanName}`
        : cleanName;
    }

    // Validasi nama cabang tidak boleh sama persis dengan cabang lain yang sudah ada
    if (updates.nama_cabang) {
      const { data: existingBranches, error: checkErr } = await supabase
        .from("branches")
        .select("id, nama_cabang");

      if (!checkErr && Array.isArray(existingBranches)) {
        const normalizedTarget = getBranchDisplayName({
          nama_cabang: updates.nama_cabang,
        }).toLowerCase();
        const isDuplicate = existingBranches.some(
          (b) =>
            b.id !== id &&
            getBranchDisplayName(b).toLowerCase() === normalizedTarget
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

// DELETE: Menghapus cabang beserta seluruh data terkait (unit, varian harga, transaksi, pengeluaran)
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

    // 1. Pastikan cabang ada
    const { data: targetBranch, error: fetchBranchErr } = await supabase
      .from("branches")
      .select("id, nama_cabang, kota")
      .eq("id", id)
      .maybeSingle();

    if (fetchBranchErr) {
      console.error("FETCH BRANCH BEFORE DELETE ERROR:", fetchBranchErr);
      return NextResponse.json(
        { success: false, message: "Gagal memeriksa data cabang." },
        { status: 500 }
      );
    }

    if (!targetBranch) {
      return NextResponse.json(
        { success: false, message: "Cabang tidak ditemukan." },
        { status: 404 }
      );
    }

    // 2. Ambil seluruh ID unit iPhone pada cabang ini
    const { data: branchUnits, error: unitsErr } = await supabase
      .from("iphones")
      .select("id")
      .eq("branch_id", id);

    if (unitsErr) {
      console.error("FETCH BRANCH UNITS BEFORE DELETE ERROR:", unitsErr);
      return NextResponse.json(
        { success: false, message: "Gagal mengambil daftar unit pada cabang." },
        { status: 500 }
      );
    }

    const unitIds = (branchUnits || []).map((u) => u.id);

    // 3. Hapus seluruh transaksi rental milik cabang ini (termasuk yang mereferensi unit di cabang ini)
    const { error: delRentalsByBranchErr } = await supabase
      .from("rentals")
      .delete()
      .eq("branch_id", id);

    if (delRentalsByBranchErr) {
      console.error("DELETE BRANCH RENTALS ERROR:", delRentalsByBranchErr);
      return NextResponse.json(
        {
          success: false,
          message: "Gagal menghapus riwayat transaksi pada cabang ini.",
        },
        { status: 500 }
      );
    }

    if (unitIds.length > 0) {
      const { error: delRentalsByUnitErr } = await supabase
        .from("rentals")
        .delete()
        .in("iphone_id", unitIds);

      if (delRentalsByUnitErr) {
        console.error(
          "DELETE BRANCH UNIT RENTALS ERROR:",
          delRentalsByUnitErr
        );
        return NextResponse.json(
          {
            success: false,
            message: "Gagal menghapus transaksi terkait unit pada cabang ini.",
          },
          { status: 500 }
        );
      }

      // 4. Hapus seluruh varian harga milik unit-unit di cabang ini
      const { error: delVariantsErr } = await supabase
        .from("price_variants")
        .delete()
        .in("iphone_id", unitIds);

      if (delVariantsErr) {
        console.error("DELETE BRANCH VARIANTS ERROR:", delVariantsErr);
        return NextResponse.json(
          {
            success: false,
            message: "Gagal menghapus varian harga unit pada cabang ini.",
          },
          { status: 500 }
        );
      }
    }

    // 5. Hapus seluruh unit iPhone milik cabang ini
    const { error: delUnitsErr } = await supabase
      .from("iphones")
      .delete()
      .eq("branch_id", id);

    if (delUnitsErr) {
      console.error("DELETE BRANCH UNITS ERROR:", delUnitsErr);
      return NextResponse.json(
        {
          success: false,
          message: "Gagal menghapus unit iPhone pada cabang ini.",
        },
        { status: 500 }
      );
    }

    // 6. Hapus seluruh catatan pengeluaran milik cabang ini
    const { error: delExpensesErr } = await supabase
      .from("expenses")
      .delete()
      .eq("branch_id", id);

    if (delExpensesErr) {
      console.error("DELETE BRANCH EXPENSES ERROR:", delExpensesErr);
      return NextResponse.json(
        {
          success: false,
          message: "Gagal menghapus catatan pengeluaran pada cabang ini.",
        },
        { status: 500 }
      );
    }

    // 7. Hapus cabang itu sendiri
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
          message:
            "Gagal menghapus cabang. Periksa apakah masih ada relasi database lain yang mengunci cabang ini.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message:
          "Cabang beserta seluruh unit, varian harga, transaksi, dan pengeluaran terkait berhasil dihapus permanen.",
        data: data || targetBranch,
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
    