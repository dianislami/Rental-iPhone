
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { normalizeProofAttachments } from "@/lib/admin-types";
import {
  removeProofFiles,
  sanitizeProofAttachmentsPayload,
} from "@/lib/supabase/proof-storage";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ============================================
// GET: Mengambil detail transaksi rental
// ============================================
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  try {
    // 1. Pemeriksaan hak akses admin
    const { admin, response } = await requireAdmin();

    if (response) return response;

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses admin diperlukan.",
        },
        { status: 403 }
      );
    }

    // 2. Mengambil ID dari URL
    const { id } = await params;

    if (!uuidRegex.test(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "ID transaksi tidak valid.",
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 3. Mengambil detail transaksi beserta relasinya
    const { data, error } = await supabase
      .from("rentals")
      .select(`
        *,
        customers (
          id,
          nama,
          no_whatsapp,
          created_at
        ),
        iphones (
          id,
          nama_unit,
          tipe,
          storage,
          warna,
          battery_health,
          status,
          image_url
        ),
        branches (
          id,
          nama_cabang,
          kota
        ),
        price_variants (
          id,
          nama_varian,
          harga,
          harga_promo,
          badge,
          promo_description,
          promo_start,
          promo_end,
          is_active
        )
      `)
      .eq("id", id)
      .maybeSingle();

    // 4. Penanganan error database
    if (error) {
      console.error("GET RENTAL DETAIL ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil detail transaksi rental.",
        },
        { status: 500 }
      );
    }

    // 5. Memeriksa keberadaan transaksi
    if (!data) {
      return NextResponse.json(
        {
          success: false,
          message: "Transaksi rental tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    // 6. Respons berhasil
    return NextResponse.json(
      {
        success: true,
        message: "Detail transaksi rental berhasil diambil.",
        data,
      },
      { status: 200 }
    );

  } catch (error) {
    console.error("GET RENTAL DETAIL API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}


// ============================================
// PATCH: Memperbarui transaksi rental
// ============================================
export async function PATCH(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    // 1. Pemeriksaan admin
    const { admin, response } = await requireAdmin();

    if (response) return response;

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses admin diperlukan.",
        },
        { status: 403 }
      );
    }

    // 2. Validasi ID transaksi
    const { id } = await params;

    if (!uuidRegex.test(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "ID transaksi tidak valid.",
        },
        { status: 400 }
      );
    }

    // 3. Membaca body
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
        {
          success: false,
          message: "Format data tidak valid.",
        },
        { status: 400 }
      );
    }

    // 4. Memeriksa field yang diizinkan
    const allowedFields = [
      "iphone_id",
      "branch_id",
      "price_variant_id",
      "tanggal_pengambilan",
      "jam_pengambilan",
      "tanggal_pengembalian",
      "jam_pengembalian",
      "total_bayar",
      "dp",
      "status_sewa",
      "lokasi_penggunaan",
      "jaminan",
      "catatan",
      "bukti_pembayaran",
      "allow_price_override",
      "alasan_override_harga",
      "tanggal_pembayaran",
      "tanggal_koreksi_asal",
      "tanggal_diskon",
      "denda",
      "tanggal_denda",
      "bayar_denda",
      "tanggal_pembayaran_denda",
      "catatan_pembayaran",
      "tanggal_batal",
      "refund_sudah_dibayar",
      "tanggal_refund",
      "nominal_refund",
      "allow_dp_correction",
      "jenis_koreksi_dp",
      "alasan_koreksi",
    ];

    const unknownFields = Object.keys(body).filter(
      (field) => !allowedFields.includes(field)
    );

    if (unknownFields.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Terdapat kolom yang tidak diizinkan.",
          fields: unknownFields,
        },
        { status: 400 }
      );
    }

    if (Object.keys(body).length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Tidak ada data yang diperbarui.",
        },
        { status: 400 }
      );
    }

    // 5. Validasi UUID
    const uuidFields = [
      "iphone_id",
      "branch_id",
      "price_variant_id",
    ];

    for (const field of uuidFields) {
      if (
        Object.hasOwn(body, field) &&
        (
          typeof body[field] !== "string" ||
          !uuidRegex.test(body[field])
        )
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${field} harus berupa UUID yang valid.`,
          },
          { status: 400 }
        );
      }
    }

    // 6. Validasi tanggal
    const isValidDate = (value: unknown): boolean => {
      if (typeof value !== "string") return false;

      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const date = new Date(`${value}T00:00:00.000Z`);

      return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    };

    for (const field of [
      "tanggal_pengambilan",
      "tanggal_pengembalian",
      "tanggal_pembayaran",
      "tanggal_koreksi_asal",
      "tanggal_diskon",
      "tanggal_denda",
      "tanggal_pembayaran_denda",
      "tanggal_batal",
      "tanggal_refund",
    ]) {
      if (
        Object.hasOwn(body, field) &&
        body[field] !== null &&
        body[field] !== "" &&
        !isValidDate(body[field])
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${field} harus menggunakan format YYYY-MM-DD.`,
          },
          { status: 400 }
        );
      }
    }

    // 7. Validasi jam
    const isValidTime = (value: unknown): boolean => {
      return (
        typeof value === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)
      );
    };

    for (const field of [
      "jam_pengambilan",
      "jam_pengembalian",
    ]) {
      if (
        Object.hasOwn(body, field) &&
        !isValidTime(body[field])
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${field} harus menggunakan format HH:MM atau HH:MM:SS.`,
          },
          { status: 400 }
        );
      }
    }

    // 8. Validasi nominal pembayaran, denda, dan refund
    for (const field of ["total_bayar", "dp", "denda", "bayar_denda", "nominal_refund"]) {
      if (
        Object.hasOwn(body, field) &&
        (
          typeof body[field] !== "number" ||
          !Number.isFinite(body[field]) ||
          body[field] < 0
        )
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${field} harus berupa angka minimal 0.`,
          },
          { status: 400 }
        );
      }
    }

    // 8b. Validasi boolean & enum koreksi/override
    for (const boolField of [
      "allow_price_override",
      "allow_dp_correction",
      "refund_sudah_dibayar",
    ]) {
      if (
        Object.hasOwn(body, boolField) &&
        typeof body[boolField] !== "boolean"
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${boolField} harus berupa boolean.`,
          },
          { status: 400 }
        );
      }
    }

    if (
      Object.hasOwn(body, "jenis_koreksi_dp") &&
      body.jenis_koreksi_dp !== null &&
      body.jenis_koreksi_dp !== "" &&
      body.jenis_koreksi_dp !== "koreksi_input" &&
      body.jenis_koreksi_dp !== "refund_kelebihan"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "jenis_koreksi_dp harus 'koreksi_input' atau 'refund_kelebihan'.",
        },
        { status: 400 }
      );
    }

    // 9. Validasi status sewa
    const allowedStatus = [
      "terjadwal",
      "sedang_disewa",
      "selesai",
      "dibatalkan",
    ];

    if (
      Object.hasOwn(body, "status_sewa") &&
      !allowedStatus.includes(body.status_sewa)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Status sewa tidak valid.",
        },
        { status: 400 }
      );
    }

    // 10. Validasi kolom teks
    for (const field of [
      "lokasi_penggunaan",
      "jaminan",
      "catatan",
      "catatan_pembayaran",
      "alasan_koreksi",
      "alasan_override_harga",
    ]) {
      if (
        Object.hasOwn(body, field) &&
        body[field] !== null &&
        typeof body[field] !== "string"
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${field} harus berupa teks atau null.`,
          },
          { status: 400 }
        );
      }
    }

    // 10b. Validasi bukti_pembayaran jika dikirim
    const hasProofUpdate = Object.hasOwn(body, "bukti_pembayaran");
    let sanitizedProofs = undefined as ReturnType<
      typeof normalizeProofAttachments
    > | undefined;

    if (hasProofUpdate) {
      const proofCheck = sanitizeProofAttachmentsPayload(
        body.bukti_pembayaran,
        "rental-proofs"
      );
      if (!proofCheck.valid) {
        return NextResponse.json(
          {
            success: false,
            message: proofCheck.message,
          },
          { status: 400 }
        );
      }
      sanitizedProofs = proofCheck.data;
    }

    // 11. Memanggil PostgreSQL RPC secara ATOMIK (termasuk bukti_pembayaran & riwayat_pembayaran)
    const supabase = await createClient();

    let previousProofPaths: string[] = [];
    if (hasProofUpdate) {
      const { data: existingRow } = await supabase
        .from("rentals")
        .select("id, bukti_pembayaran")
        .eq("id", id)
        .maybeSingle();

      if (!existingRow) {
        return NextResponse.json(
          {
            success: false,
            message: "Transaksi rental tidak ditemukan.",
          },
          { status: 404 }
        );
      }

      previousProofPaths = normalizeProofAttachments(
        existingRow.bukti_pembayaran,
        "rental-proofs"
      ).map((p) => p.path);
    }

    const rpcUpdates: Record<string, unknown> = { ...body };
    if (hasProofUpdate && sanitizedProofs !== undefined) {
      rpcUpdates.bukti_pembayaran = sanitizedProofs;
    }

    const { data, error } = await supabase.rpc(
      "update_rental_transaction",
      {
        p_rental_id: id,
        p_updates: rpcUpdates,
      }
    );

    if (error) {
      console.error("UPDATE RENTAL RPC ERROR:", error);

      const errorMessage = error.message || "";

      if (errorMessage.includes("RENTAL_NOT_FOUND")) {
        return NextResponse.json(
          {
            success: false,
            message: "Transaksi rental tidak ditemukan.",
          },
          { status: 404 }
        );
      }

      if (errorMessage.includes("RENTAL_SCHEDULE_CONFLICT")) {
        return NextResponse.json(
          {
            success: false,
            message: "Jadwal penyewaan bertabrakan dengan transaksi lain.",
          },
          { status: 409 }
        );
      }

      if (errorMessage.includes("RENTAL_CANNOT_BE_CANCELLED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Hanya transaksi berstatus 'Terjadwal / Reservasi' yang dapat dibatalkan.",
          },
          { status: 409 }
        );
      }

      if (errorMessage.includes("RENTAL_ALREADY_CANCELLED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Transaksi yang sudah dibatalkan tidak dapat diubah jadwal/nominalnya (hanya catatan, bukti, dan pencatatan refund aktual yang diperbolehkan).",
          },
          { status: 409 }
        );
      }

      if (errorMessage.includes("CANNOT_MODIFY_FIELDS_ON_CANCEL")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Batalkan transaksi secara terpisah tanpa mengubah jadwal, harga, DP, atau denda secara bersamaan.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("REFUND_ALREADY_COMPLETED")) {
        return NextResponse.json(
          {
            success: false,
            message: "Seluruh hak refund pembatalan transaksi ini sudah dicatat.",
          },
          { status: 409 }
        );
      }

      if (
        errorMessage.includes("INVALID_REFUND_AMOUNT") ||
        errorMessage.includes("INVALID_REFUND_STATE")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Nominal refund tidak valid atau melebihi sisa hak refund yang belum dibayarkan.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("DP_DECREASE_NOT_ALLOWED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Nominal pembayaran (DP) tidak dapat dikurangi tanpa mengaktifkan mode koreksi terkontrol dan mengisi alasan koreksi.",
          },
          { status: 400 }
        );
      }

      if (
        errorMessage.includes("DP_CORRECTION_REASON_REQUIRED") ||
        errorMessage.includes("INVALID_DP_CORRECTION_TYPE")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Alasan koreksi minimal 5 karakter dan jenis koreksi pembayaran wajib diisi.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("PRICE_MISMATCH_OR_PROMO_EXPIRED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Total pembayaran tidak sesuai tarif aktif varian (promo mungkin sudah berakhir). Aktifkan opsi override harga negosiasi dengan alasan jika memang disepakati khusus.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("PRICE_OVERRIDE_REASON_REQUIRED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Alasan override harga minimal 5 karakter wajib diisi untuk mengubah harga dari tarif varian.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("BRANCH_ARCHIVED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Cabang tujuan sedang diarsipkan sehingga tidak dapat digunakan.",
          },
          { status: 409 }
        );
      }

      if (errorMessage.includes("IPHONE_NOT_AVAILABLE")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Unit iPhone tujuan berstatus perawatan atau nonaktif sehingga tidak dapat dipilih.",
          },
          { status: 409 }
        );
      }

      if (
        errorMessage.includes("IPHONE_NOT_FOUND") ||
        errorMessage.includes("PRICE_VARIANT_NOT_FOUND") ||
        errorMessage.includes("BRANCH_NOT_FOUND")
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Cabang, unit iPhone, atau varian harga tidak ditemukan.",
          },
          { status: 404 }
        );
      }

      if (errorMessage.includes("BRANCH_MISMATCH")) {
        return NextResponse.json(
          {
            success: false,
            message: "Cabang tidak sesuai dengan unit iPhone.",
          },
          { status: 400 }
        );
      }

      if (
        errorMessage.includes("INVALID_FINE_AMOUNT") ||
        errorMessage.includes("FINE_PAYMENT_EXCEEDS_DUE")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Nominal denda atau pembayaran denda tidak valid (tidak boleh di bawah yang sudah dibayar atau melebihi sisa denda).",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("INVALID_PROOF_PAYLOAD")) {
        return NextResponse.json(
          {
            success: false,
            message: "Metadata bukti pembayaran tidak valid.",
          },
          { status: 400 }
        );
      }

      if (
        errorMessage.includes("PRICE_VARIANT_MISMATCH") ||
        errorMessage.includes("PRICE_VARIANT_INACTIVE") ||
        errorMessage.includes("INVALID_RENTAL_PERIOD") ||
        errorMessage.includes("INVALID_TOTAL_PAYMENT") ||
        errorMessage.includes("INVALID_DP") ||
        errorMessage.includes("INVALID_RENTAL_STATUS") ||
        errorMessage.includes("INVALID_UPDATE")
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Data perubahan transaksi tidak memenuhi ketentuan.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("ADMIN_REQUIRED")) {
        return NextResponse.json(
          {
            success: false,
            message: "Akses admin diperlukan.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          message: "Gagal memperbarui transaksi rental.",
        },
        { status: 500 }
      );
    }

    // 11b. Bersihkan file bukti lama dari Storage HANYA setelah RPC sukses
    if (hasProofUpdate && sanitizedProofs !== undefined) {
      const keptPathSet = new Set(sanitizedProofs.map((p) => p.path));
      const removedPaths = previousProofPaths.filter(
        (oldPath) => !keptPathSet.has(oldPath)
      );
      if (removedPaths.length > 0) {
        await removeProofFiles(supabase, "rental-proofs", removedPaths);
      }
    }

    // 12. Respons berhasil
    return NextResponse.json(
      {
        success: true,
        message: data?.message || "Transaksi rental berhasil diperbarui.",
        data: data?.rental ?? null,
      },
      { status: 200 }
    );

  } catch (error) {
    console.error("UPDATE RENTAL API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}


// ============================================
// DELETE: Membatalkan transaksi rental
// ============================================
export async function DELETE(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    // 1. Pemeriksaan hak akses admin
    const { admin, response } = await requireAdmin();

    if (response) return response;

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses admin diperlukan.",
        },
        { status: 403 }
      );
    }

    // 2. Validasi ID transaksi
    const { id } = await params;

    if (!uuidRegex.test(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "ID transaksi tidak valid.",
        },
        { status: 400 }
      );
    }

    // 2b. Baca parameter opsional (tanggal_batal, refund_sudah_dibayar, tanggal_refund, catatan)
    let tanggalBatal: string | null =
      request.nextUrl.searchParams.get("tanggal_batal") || null;
    let refundSudahDibayar =
      request.nextUrl.searchParams.get("refund_sudah_dibayar") === "true";
    let tanggalRefund: string | null =
      request.nextUrl.searchParams.get("tanggal_refund") || null;
    let catatan: string | null = null;

    try {
      const contentType = request.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = await request.json();
        if (body && typeof body === "object" && !Array.isArray(body)) {
          if (typeof body.tanggal_batal === "string" && body.tanggal_batal.trim()) {
            tanggalBatal = body.tanggal_batal.trim();
          }
          if (typeof body.refund_sudah_dibayar === "boolean") {
            refundSudahDibayar = body.refund_sudah_dibayar;
          }
          if (typeof body.tanggal_refund === "string" && body.tanggal_refund.trim()) {
            tanggalRefund = body.tanggal_refund.trim();
          }
          if (typeof body.catatan === "string") {
            catatan = body.catatan;
          }
        }
      }
    } catch {
      // Body kosong diperbolehkan untuk DELETE
    }

    const isValidDateStr = (val: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(val) &&
      !Number.isNaN(new Date(`${val}T00:00:00.000Z`).getTime());

    if (tanggalBatal && !isValidDateStr(tanggalBatal)) {
      return NextResponse.json(
        {
          success: false,
          message: "tanggal_batal harus menggunakan format YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    if (tanggalRefund && !isValidDateStr(tanggalRefund)) {
      return NextResponse.json(
        {
          success: false,
          message: "tanggal_refund harus menggunakan format YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 3. Memanggil fungsi pembatalan PostgreSQL v2
    const { data, error } = await supabase.rpc(
      "cancel_rental_transaction_v2",
      {
        p_rental_id: id,
        p_tanggal_batal: tanggalBatal,
        p_catatan: catatan,
        p_bukti_pembayaran: null,
        p_refund_sudah_dibayar: refundSudahDibayar,
        p_tanggal_refund: tanggalRefund,
        p_allow_non_terjadwal: false,
      }
    );

    // 4. Penanganan error
    if (error) {
      console.error("CANCEL RENTAL ERROR:", error);

      const errorMessage = error.message || "";

      if (
        error.code === "PGRST202" ||
        errorMessage.includes("cancel_rental_transaction_v2")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "RPC pembatalan terbaru (cancel_rental_transaction_v2) belum terpasang. Jalankan file migration SQL Tahap 1 terlebih dahulu.",
          },
          { status: 503 }
        );
      }

      if (errorMessage.includes("RENTAL_NOT_FOUND")) {
        return NextResponse.json(
          {
            success: false,
            message: "Transaksi rental tidak ditemukan.",
          },
          { status: 404 }
        );
      }

      if (errorMessage.includes("RENTAL_CANNOT_BE_CANCELLED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Hanya transaksi berstatus 'Terjadwal / Reservasi' yang dapat dibatalkan.",
          },
          { status: 409 }
        );
      }

      if (errorMessage.includes("ADMIN_REQUIRED")) {
        return NextResponse.json(
          {
            success: false,
            message: "Akses admin diperlukan.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          message: "Gagal membatalkan transaksi rental.",
        },
        { status: 500 }
      );
    }

    // 5. Respons berhasil
    return NextResponse.json(
      {
        success: true,
        message: data.message,
        already_cancelled: data.already_cancelled,
        potongan_pembatalan: data.potongan_pembatalan ?? 0,
        hak_refund: data.hak_refund ?? 0,
        refund_dicatat: data.refund_dicatat ?? 0,
        sisa_refund: data.sisa_refund ?? 0,
        refund_sudah_dibayar: data.refund_sudah_dibayar ?? false,
        data: data.rental,
      },
      { status: 200 }
    );

  } catch (error) {
    console.error("DELETE RENTAL API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
