
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  isBranchArchived,
  normalizeIndonesianPhone,
  validateWhatsAppNumber,
} from "@/lib/public-data";
import { sanitizeProofAttachmentsPayload } from "@/lib/supabase/proof-storage";

// ============================================
// GET: Mengambil seluruh data transaksi rental
// ============================================
export async function GET(request: NextRequest) {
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

    const supabase = await createClient();

    // 2. Mengambil parameter filter dari URL
    const searchParams = request.nextUrl.searchParams;

    const branchId = searchParams.get("branch_id");
    const statusSewa = searchParams.get("status_sewa");
    const statusPembayaran = searchParams.get("status_pembayaran");
    const tanggalMulai = searchParams.get("tanggal_mulai");
    const tanggalSelesai = searchParams.get("tanggal_selesai");

    // 3. Validasi UUID cabang
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (branchId && !uuidRegex.test(branchId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Format branch_id tidak valid.",
        },
        { status: 400 }
      );
    }

    // 4. Validasi status sewa
    const allowedStatusSewa = [
      "terjadwal",
      "sedang_disewa",
      "selesai",
      "dibatalkan",
    ];

    if (
      statusSewa &&
      !allowedStatusSewa.includes(statusSewa)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Status sewa tidak valid.",
        },
        { status: 400 }
      );
    }

    // 5. Validasi status pembayaran
    const allowedStatusPembayaran = [
      "belum_bayar",
      "dp",
      "lunas",
    ];

    if (
      statusPembayaran &&
      !allowedStatusPembayaran.includes(statusPembayaran)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Status pembayaran tidak valid.",
        },
        { status: 400 }
      );
    }

    // 6. Validasi format tanggal
    const isValidDate = (value: string): boolean => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const date = new Date(`${value}T00:00:00.000Z`);

      return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    };

    if (
      (tanggalMulai && !isValidDate(tanggalMulai)) ||
      (tanggalSelesai && !isValidDate(tanggalSelesai))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tanggal harus YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    if (
      tanggalMulai &&
      tanggalSelesai &&
      tanggalMulai > tanggalSelesai
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Tanggal mulai tidak boleh melebihi tanggal selesai.",
        },
        { status: 400 }
      );
    }

    // 7. Query data rental beserta relasinya
    let query = supabase
      .from("rentals")
      .select(`
        *,
        customers (
          id,
          nama,
          no_whatsapp
        ),
        iphones (
          id,
          nama_unit,
          tipe,
          storage,
          warna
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
          harga_promo
        )
      `)
      .order("created_at", { ascending: false });

    // 8. Menerapkan filter jika tersedia
    if (branchId) {
      query = query.eq("branch_id", branchId);
    }

    if (statusSewa) {
      query = query.eq("status_sewa", statusSewa);
    }

    if (statusPembayaran) {
      query = query.eq("status_pembayaran", statusPembayaran);
    }

    if (tanggalMulai) {
      query = query.gte("tanggal_pengambilan", tanggalMulai);
    }

    if (tanggalSelesai) {
      query = query.lte("tanggal_pengambilan", tanggalSelesai);
    }

    // 9. Eksekusi query
    const { data, error } = await query;

    if (error) {
      console.error("GET RENTALS ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil data transaksi rental.",
        },
        { status: 500 }
      );
    }

    // 10. Respons berhasil
    return NextResponse.json(
      {
        success: true,
        message: "Data transaksi rental berhasil diambil.",
        total: data.length,
        filters: {
          branch_id: branchId,
          status_sewa: statusSewa,
          status_pembayaran: statusPembayaran,
          tanggal_mulai: tanggalMulai,
          tanggal_selesai: tanggalSelesai,
        },
        data,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );

  } catch (error) {
    console.error("GET RENTALS API ERROR:", error);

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
// POST: Membuat transaksi penyewaan
// ============================================
export async function POST(request: NextRequest) {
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

    // 2. Membaca request body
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

    // 3. Memeriksa kolom yang diizinkan
    const allowedFields = [
      "nama_pelanggan",
      "no_whatsapp",
      "iphone_id",
      "branch_id",
      "price_variant_id",
      "tanggal_pengambilan",
      "jam_pengambilan",
      "tanggal_pengembalian",
      "jam_pengembalian",
      "total_bayar",
      "dp",
      "lokasi_penggunaan",
      "jaminan",
      "catatan",
      "chat_conversation_id",
      "status_sewa",
      "bukti_pembayaran",
      "tanggal_pembayaran",
      "tanggal_diskon",
      "denda",
      "bayar_denda",
      "tanggal_denda",
      "tanggal_pembayaran_denda",
      "allow_price_override",
      "alasan_override_harga",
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

    // 4. Validasi UUID
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const uuidFields = [
      "iphone_id",
      "branch_id",
      "price_variant_id",
    ];

    for (const field of uuidFields) {
      if (
        typeof body[field] !== "string" ||
        !uuidRegex.test(body[field])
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

    if (
      body.chat_conversation_id !== undefined &&
      body.chat_conversation_id !== null &&
      (
        typeof body.chat_conversation_id !== "string" ||
        !uuidRegex.test(body.chat_conversation_id)
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "chat_conversation_id tidak valid.",
        },
        { status: 400 }
      );
    }

    // 5. Validasi data pelanggan
    if (
      typeof body.nama_pelanggan !== "string" ||
      !body.nama_pelanggan.trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Nama pelanggan wajib diisi.",
        },
        { status: 400 }
      );
    }

    if (
      typeof body.no_whatsapp !== "string" ||
      !body.no_whatsapp.trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Nomor WhatsApp wajib diisi.",
        },
        { status: 400 }
      );
    }

    const waValidation = validateWhatsAppNumber(body.no_whatsapp);
    if (!waValidation.valid) {
      return NextResponse.json(
        {
          success: false,
          message: waValidation.error || "Format nomor WhatsApp tidak valid.",
        },
        { status: 400 }
      );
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

    if (
      !isValidDate(body.tanggal_pengambilan) ||
      !isValidDate(body.tanggal_pengembalian)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tanggal harus YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    // 7. Validasi jam
    const isValidTime = (value: unknown): boolean => {
      if (typeof value !== "string") return false;

      if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
        return false;
      }

      return true;
    };

    if (
      !isValidTime(body.jam_pengambilan) ||
      !isValidTime(body.jam_pengembalian)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format jam harus HH:MM atau HH:MM:SS.",
        },
        { status: 400 }
      );
    }

    const waktuPengambilan = new Date(
      `${body.tanggal_pengambilan}T${body.jam_pengambilan}`
    );

    const waktuPengembalian = new Date(
      `${body.tanggal_pengembalian}T${body.jam_pengembalian}`
    );

    if (waktuPengembalian <= waktuPengambilan) {
      return NextResponse.json(
        {
          success: false,
          message: "Waktu pengembalian harus setelah waktu pengambilan.",
        },
        { status: 400 }
      );
    }

    // 8. Validasi pembayaran
    if (
      typeof body.total_bayar !== "number" ||
      !Number.isFinite(body.total_bayar) ||
      body.total_bayar < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Total pembayaran harus berupa angka minimal 0.",
        },
        { status: 400 }
      );
    }

    const dp = body.dp ?? 0;

    if (
      typeof dp !== "number" ||
      !Number.isFinite(dp) ||
      dp < 0 ||
      dp > body.total_bayar
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "DP harus berupa angka antara 0 dan total pembayaran.",
        },
        { status: 400 }
      );
    }

    // 9. Validasi kolom opsional
    for (const field of [
      "lokasi_penggunaan",
      "jaminan",
      "catatan",
    ]) {
      if (
        body[field] !== undefined &&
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

    // 9b. Validasi status_sewa awal (opsional: terjadwal / sedang_disewa)
    const requestedStatusSewa: "terjadwal" | "sedang_disewa" =
      body.status_sewa === "sedang_disewa" ? "sedang_disewa" : "terjadwal";

    if (
      body.status_sewa !== undefined &&
      body.status_sewa !== null &&
      body.status_sewa !== "terjadwal" &&
      body.status_sewa !== "sedang_disewa"
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Status sewa awal hanya boleh 'terjadwal' (Reservasi) atau 'sedang_disewa'.",
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 9b2. Tolak pembuatan transaksi baru jika cabang sedang diarsipkan
    const { data: targetBranch } = await supabase
      .from("branches")
      .select("id, nama_cabang")
      .eq("id", body.branch_id)
      .maybeSingle();

    if (targetBranch && isBranchArchived(targetBranch)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Cabang ini sedang diarsipkan sehingga tidak dapat menerima transaksi sewa baru. Pulihkan cabang terlebih dahulu jika ingin membuka penyewaan kembali.",
        },
        { status: 409 }
      );
    }

    // 9c. Samakan pelanggan dengan format nomor 08... = +628... = 628... agar tidak membuat duplikat customer di DB
    let resolvedNoWhatsapp = body.no_whatsapp.trim();
    const normalizedInputPhone = normalizeIndonesianPhone(resolvedNoWhatsapp);
    if (normalizedInputPhone.length >= 8) {
      const { data: existingCustomers } = await supabase
        .from("customers")
        .select("id, no_whatsapp");
      const matchedCustomer = (existingCustomers || []).find(
        (c) => normalizeIndonesianPhone(c.no_whatsapp) === normalizedInputPhone
      );
      if (matchedCustomer?.no_whatsapp) {
        resolvedNoWhatsapp = matchedCustomer.no_whatsapp;
      }
    }

    // 9d. Validasi bukti_pembayaran (opsional, JSONB array metadata gambar) sebelum RPC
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

    // 9e. Validasi field keuangan baru (tanggal aktual, denda, bayar_denda, override harga)
    for (const dateField of [
      "tanggal_pembayaran",
      "tanggal_diskon",
      "tanggal_denda",
      "tanggal_pembayaran_denda",
    ]) {
      if (
        body[dateField] !== undefined &&
        body[dateField] !== null &&
        body[dateField] !== "" &&
        !isValidDate(body[dateField])
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${dateField} harus menggunakan format YYYY-MM-DD.`,
          },
          { status: 400 }
        );
      }
    }

    const denda = body.denda ?? 0;
    if (typeof denda !== "number" || !Number.isFinite(denda) || denda < 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Nominal denda harus berupa angka minimal 0.",
        },
        { status: 400 }
      );
    }

    const bayarDenda = body.bayar_denda ?? 0;
    if (
      typeof bayarDenda !== "number" ||
      !Number.isFinite(bayarDenda) ||
      bayarDenda < 0 ||
      bayarDenda > denda
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Pembayaran denda harus berupa angka antara 0 dan nominal denda ditetapkan.",
        },
        { status: 400 }
      );
    }

    const allowPriceOverride = Boolean(body.allow_price_override);
    if (
      body.allow_price_override !== undefined &&
      typeof body.allow_price_override !== "boolean"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "allow_price_override harus berupa boolean.",
        },
        { status: 400 }
      );
    }

    const alasanOverrideHarga =
      typeof body.alasan_override_harga === "string"
        ? body.alasan_override_harga.trim()
        : null;

    if (
      allowPriceOverride &&
      (!alasanOverrideHarga || alasanOverrideHarga.length < 5)
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Alasan override harga (minimal 5 karakter) wajib diisi jika mengubah harga dari tarif varian.",
        },
        { status: 400 }
      );
    }

    // 10. Membuat transaksi secara ATOMIK melalui PostgreSQL RPC v2
    const { data, error } = await supabase.rpc(
      "create_rental_transaction_v2",
      {
        p_nama_pelanggan: body.nama_pelanggan.trim(),
        p_no_whatsapp: resolvedNoWhatsapp,
        p_iphone_id: body.iphone_id,
        p_branch_id: body.branch_id,
        p_price_variant_id: body.price_variant_id,
        p_tanggal_pengambilan: body.tanggal_pengambilan,
        p_jam_pengambilan: body.jam_pengambilan,
        p_tanggal_pengembalian: body.tanggal_pengembalian,
        p_jam_pengembalian: body.jam_pengembalian,
        p_total_bayar: body.total_bayar,
        p_dp: dp,
        p_lokasi_penggunaan: body.lokasi_penggunaan?.trim() || null,
        p_jaminan: body.jaminan?.trim() || null,
        p_catatan: body.catatan?.trim() || null,
        p_chat_conversation_id: body.chat_conversation_id ?? null,
        p_status_sewa: requestedStatusSewa || "terjadwal",
        p_tanggal_pembayaran: body.tanggal_pembayaran || null,
        p_tanggal_diskon: body.tanggal_diskon || null,
        p_denda: denda,
        p_bayar_denda: bayarDenda,
        p_tanggal_denda: body.tanggal_denda || null,
        p_tanggal_pembayaran_denda: body.tanggal_pembayaran_denda || null,
        p_bukti_pembayaran: proofCheck.data,
        p_allow_price_override: allowPriceOverride,
        p_alasan_override_harga: alasanOverrideHarga,
      }
    );

    if (error) {
      console.error("CREATE RENTAL RPC ERROR:", error);

      const errorMessage = error.message || "";

      if (
        error.code === "PGRST202" ||
        errorMessage.includes("create_rental_transaction_v2")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "RPC database terbaru (create_rental_transaction_v2) belum terpasang. Jalankan file migration SQL Tahap 1 di Supabase SQL Editor terlebih dahulu.",
          },
          { status: 503 }
        );
      }

      if (errorMessage.includes("RENTAL_SCHEDULE_CONFLICT")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Unit iPhone sudah memiliki jadwal penyewaan pada periode tersebut.",
          },
          { status: 409 }
        );
      }

      if (errorMessage.includes("BRANCH_ARCHIVED")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Cabang ini sedang diarsipkan sehingga tidak dapat menerima transaksi sewa baru.",
          },
          { status: 409 }
        );
      }

      if (errorMessage.includes("IPHONE_NOT_AVAILABLE")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Unit iPhone berstatus perawatan atau nonaktif sehingga tidak dapat disewa.",
          },
          { status: 409 }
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
              "Alasan override harga minimal 5 karakter wajib diisi untuk harga negosiasi.",
          },
          { status: 400 }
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

      if (
        errorMessage.includes("BRANCH_MISMATCH") ||
        errorMessage.includes("PRICE_VARIANT_MISMATCH")
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Cabang, unit iPhone, dan varian harga tidak sesuai.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("PRICE_VARIANT_INACTIVE")) {
        return NextResponse.json(
          {
            success: false,
            message: "Varian harga sedang tidak aktif.",
          },
          { status: 400 }
        );
      }

      if (errorMessage.includes("INVALID_WHATSAPP_NUMBER")) {
        return NextResponse.json(
          {
            success: false,
            message: "Format nomor WhatsApp pelanggan tidak valid.",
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
              "Nominal denda atau pembayaran denda tidak valid (pembayaran tidak boleh melebihi denda ditetapkan).",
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
        errorMessage.includes("INVALID_RENTAL_PERIOD") ||
        errorMessage.includes("INVALID_TOTAL_PAYMENT") ||
        errorMessage.includes("INVALID_DP") ||
        errorMessage.includes("INVALID_RENTAL_STATUS") ||
        errorMessage.includes("CUSTOMER_DATA_REQUIRED")
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Data transaksi tidak memenuhi ketentuan.",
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
          message: "Gagal membuat transaksi penyewaan.",
        },
        { status: 500 }
      );
    }

    // 11. Respons berhasil (seluruh kolom & bukti sudah tersimpan atomik di RPC)
    return NextResponse.json(
      {
        success: true,
        message: "Transaksi penyewaan berhasil dibuat.",
        is_existing_customer: data.is_existing_customer,
        customer: data.customer,
        rental: data.rental,
      },
      { status: 201 }
    );

  } catch (error) {
    console.error("CREATE RENTAL API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
