import { Branch, IphoneUnit, PriceVariant } from "@/lib/public-data";

export type { Branch, IphoneUnit, PriceVariant };

export interface AdminProfile {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
}

export interface CustomerRecord {
  id: string;
  nama: string;
  no_whatsapp: string;
  created_at?: string;
}

export type ProofBucket = "rental-proofs" | "expense-proofs";

export interface ProofAttachment {
  path: string;
  bucket: ProofBucket;
  name: string;
  mime_type: string;
  size: number;
  uploaded_at: string;
}

export function normalizeProofAttachments(
  raw: unknown,
  defaultBucket: ProofBucket
): ProofAttachment[] {
  if (!Array.isArray(raw)) return [];
  const results: ProofAttachment[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const path = typeof obj.path === "string" ? obj.path.trim() : "";
    if (!path || path.includes("..") || seen.has(path)) continue;
    seen.add(path);

    const bucket: ProofBucket =
      obj.bucket === "rental-proofs" || obj.bucket === "expense-proofs"
        ? obj.bucket
        : defaultBucket;

    results.push({
      path,
      bucket,
      name:
        typeof obj.name === "string" && obj.name.trim()
          ? obj.name.trim()
          : path.split("/").pop() || "bukti.jpg",
      mime_type:
        typeof obj.mime_type === "string" && obj.mime_type.trim()
          ? obj.mime_type.trim()
          : "image/jpeg",
      size:
        typeof obj.size === "number" && Number.isFinite(obj.size) && obj.size >= 0
          ? Math.round(obj.size)
          : 0,
      uploaded_at:
        typeof obj.uploaded_at === "string" && obj.uploaded_at.trim()
          ? obj.uploaded_at.trim()
          : "",
    });
  }

  return results;
}

export type PaymentEventType =
  | "dp"
  | "pelunasan"
  | "koreksi_dp"
  | "refund_kelebihan_bayar"
  | "diskon"
  | "penyesuaian_diskon"
  | "penetapan_denda"
  | "pembayaran_denda"
  | "potongan_pembatalan"
  | "refund_pembatalan";

export type PaymentEventDirection = "masuk" | "keluar" | "non_kas";

export interface PaymentHistoryEvent {
  id: string;
  tipe: PaymentEventType;
  arah: PaymentEventDirection;
  nominal: number;
  tanggal: string;
  dicatat_pada: string;
  catatan?: string | null;
  sebelumnya?: number;
  selisih?: number;
  sesudah?: number;
  harga_normal?: number;
  total_bayar?: number;
  hak_refund?: number;
}

export interface RentalTransaction {
  id: string;
  customer_id: string;
  iphone_id: string;
  branch_id: string;
  price_variant_id: string;
  chat_conversation_id?: string | null;
  tanggal_pengambilan: string;
  jam_pengambilan: string;
  tanggal_pengembalian: string;
  jam_pengembalian: string;
  total_bayar: number;
  dp: number;
  sisa_pembayaran?: number;
  sisa_bayar?: number;
  status_pembayaran: "belum_bayar" | "dp" | "lunas";
  status_sewa: "terjadwal" | "sedang_disewa" | "selesai" | "dibatalkan";
  lokasi_penggunaan?: string | null;
  jaminan?: string | null;
  catatan?: string | null;
  harga_normal?: number | null;
  nominal_diskon?: number | null;
  denda?: number | null;
  riwayat_pembayaran?: PaymentHistoryEvent[] | null;
  bukti_pembayaran?: ProofAttachment[] | null;
  created_at: string;
  customers?: {
    id: string;
    nama: string;
    no_whatsapp: string;
  } | null;
  iphones?: {
    id: string;
    nama_unit: string;
    tipe: string;
    storage: string;
    warna: string;
    battery_health?: string;
    status?: string;
    image_url?: string | null;
  } | null;
  branches?: {
    id: string;
    nama_cabang: string;
    kota: string;
  } | null;
  price_variants?: {
    id: string;
    nama_varian: string;
    harga: number;
    harga_promo: number | null;
    promo_start?: string | null;
    promo_end?: string | null;
    is_active?: boolean;
  } | null;
}

export interface ExpenseRecord {
  id: string;
  branch_id: string;
  admin_id?: string | null;
  nominal: number;
  tanggal: string;
  keterangan: string | null;
  bukti_pengeluaran?: ProofAttachment[] | null;
  created_at: string;
  branches?: {
    id: string;
    nama_cabang: string;
    kota: string;
  } | null;
}

export interface AdminChatConversation {
  id: string;
  visitor_auth_id: string;
  status: "open" | "closed";
  created_at: string;
  updated_at?: string;
  last_message_at?: string | null;
}

export interface AdminChatMessage {
  id: string;
  conversation_id: string;
  sender_type: "visitor" | "admin";
  admin_id: string | null;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface CustomerSurveyRecord {
  id: string;
  conversation_id: string;
  rentang_usia: string;
  jenis_kelamin: string;
  pekerjaan: string;
  domisili: string;
  pengalaman_sewa: string;
  tujuan_penyewaan: string;
  tujuan_lainnya: string | null;
  created_at: string;
}

export function getInitials(name: string): string {
  const parts = (name || "User").trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatShortDateId(dateStr: string): string {
  if (!dateStr) return "-";
  try {
    const d = new Date(
      dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr
    );
    return d.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export function formatTimeShort(timeStr: string): string {
  if (!timeStr) return "";
  return timeStr.slice(0, 5) + " WIB";
}

export function getRentalRemainingInfo(rental: RentalTransaction): {
  label: string;
  subLabel: string;
  isOverdue: boolean;
} {
  if (rental.status_sewa === "selesai") {
    return { label: "Closed Out", subLabel: "Selesai", isOverdue: false };
  }
  if (rental.status_sewa === "dibatalkan") {
    return { label: "Dibatalkan", subLabel: "-", isOverdue: false };
  }

  const now = new Date();
  const pickupTime = new Date(
    `${rental.tanggal_pengambilan}T${(rental.jam_pengambilan || "09:00").slice(
      0,
      5
    )}:00`
  );
  const returnTime = new Date(
    `${rental.tanggal_pengembalian}T${(
      rental.jam_pengembalian || "21:00"
    ).slice(0, 5)}:00`
  );

  if (rental.status_sewa === "terjadwal") {
    const diffMs = pickupTime.getTime() - now.getTime();
    const diffHours = Math.round(diffMs / (1000 * 60 * 60));
    if (diffHours <= 0) {
      return {
        label: "Jadwal Pickup",
        subLabel: "Siap Diambil",
        isOverdue: false,
      };
    }
    if (diffHours < 24) {
      return {
        label: `Mulai ${diffHours} Jam`,
        subLabel: "Terjadwal",
        isOverdue: false,
      };
    }
    const days = Math.ceil(diffHours / 24);
    return {
      label: `Mulai dlm ${days} hari`,
      subLabel: "Reservasi",
      isOverdue: false,
    };
  }

  // sedang_disewa
  const diffMs = returnTime.getTime() - now.getTime();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));

  if (diffHours < 0) {
    const overdueHours = Math.abs(diffHours);
    return {
      label: `+${overdueHours} Jam Overdue`,
      subLabel: "Terlambat Kembali",
      isOverdue: true,
    };
  }

  if (diffHours <= 24) {
    return {
      label: `Sisa ${diffHours} Jam`,
      subLabel: diffHours <= 3 ? "Due Soon" : "Tepat Waktu",
      isOverdue: false,
    };
  }

  const days = Math.floor(diffHours / 24);
  const remHours = diffHours % 24;
  return {
    label: `Sisa ${days}h ${remHours}j`,
    subLabel: "Tepat Waktu",
    isOverdue: false,
  };
}

// ======================================================
// DENDA (FINE) & PEMBATALAN 25% HELPERS
// ======================================================
const FINE_TAG_REGEX = /\[\[DENDA:(\d+)\]\]\s*/g;

export function extractRentalFine(
  rental: Pick<RentalTransaction, "catatan" | "denda">
): { fineAmount: number; cleanCatatan: string } {
  const rawCatatan = rental.catatan || "";
  let tagFine = 0;

  const match = rawCatatan.match(/\[\[DENDA:(\d+)\]\]/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      tagFine = Math.round(parsed);
    }
  }

  const colFine =
    typeof rental.denda === "number" &&
    Number.isFinite(rental.denda) &&
    rental.denda > 0
      ? Math.round(rental.denda)
      : 0;

  const cleanCatatan = rawCatatan.replace(FINE_TAG_REGEX, "").trim();

  return {
    fineAmount: colFine > 0 ? colFine : tagFine,
    cleanCatatan,
  };
}

export function encodeCatatanWithFine(
  cleanCatatan: string,
  fineAmount: number
): string | null {
  const stripped = cleanCatatan.replace(FINE_TAG_REGEX, "").trim();
  const safeFine =
    Number.isFinite(fineAmount) && fineAmount > 0 ? Math.round(fineAmount) : 0;

  if (safeFine > 0) {
    return stripped
      ? `[[DENDA:${safeFine}]] ${stripped}`
      : `[[DENDA:${safeFine}]]`;
  }
  return stripped || null;
}

export function normalizePaymentHistory(
  raw: unknown
): PaymentHistoryEvent[] {
  if (!Array.isArray(raw)) return [];
  const results: PaymentHistoryEvent[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const tipe = typeof obj.tipe === "string" ? obj.tipe : "";
    const arah = typeof obj.arah === "string" ? obj.arah : "";
    const nominal = Number(obj.nominal);
    const tanggal = typeof obj.tanggal === "string" ? obj.tanggal.slice(0, 10) : "";

    if (!tipe || !arah || !Number.isFinite(nominal) || !tanggal) continue;
    if (arah !== "masuk" && arah !== "keluar" && arah !== "non_kas") continue;

    results.push({
      id: typeof obj.id === "string" && obj.id ? obj.id : `${tipe}-${tanggal}-${results.length}`,
      tipe: tipe as PaymentEventType,
      arah,
      nominal,
      tanggal,
      dicatat_pada:
        typeof obj.dicatat_pada === "string" && obj.dicatat_pada
          ? obj.dicatat_pada
          : `${tanggal}T00:00:00.000Z`,
      catatan: typeof obj.catatan === "string" ? obj.catatan : null,
      sebelumnya:
        obj.sebelumnya !== undefined && Number.isFinite(Number(obj.sebelumnya))
          ? Number(obj.sebelumnya)
          : undefined,
      selisih:
        obj.selisih !== undefined && Number.isFinite(Number(obj.selisih))
          ? Number(obj.selisih)
          : undefined,
      sesudah:
        obj.sesudah !== undefined && Number.isFinite(Number(obj.sesudah))
          ? Number(obj.sesudah)
          : undefined,
      harga_normal:
        obj.harga_normal !== undefined && Number.isFinite(Number(obj.harga_normal))
          ? Number(obj.harga_normal)
          : undefined,
      total_bayar:
        obj.total_bayar !== undefined && Number.isFinite(Number(obj.total_bayar))
          ? Number(obj.total_bayar)
          : undefined,
      hak_refund:
        obj.hak_refund !== undefined && Number.isFinite(Number(obj.hak_refund))
          ? Number(obj.hak_refund)
          : undefined,
    });
  }

  return results;
}

export function getPaidFineAmount(
  rental: Pick<RentalTransaction, "riwayat_pembayaran">
): number {
  const history = normalizePaymentHistory(rental.riwayat_pembayaran);
  return history.reduce((sum, ev) => {
    if (ev.tipe === "pembayaran_denda" && ev.arah === "masuk" && ev.nominal > 0) {
      return sum + ev.nominal;
    }
    return sum;
  }, 0);
}

export function getRecordedCancelRefundAmount(
  rental: Pick<RentalTransaction, "riwayat_pembayaran">
): number {
  const history = normalizePaymentHistory(rental.riwayat_pembayaran);
  return history.reduce((sum, ev) => {
    if (ev.tipe === "refund_pembatalan" && ev.arah === "keluar" && ev.nominal > 0) {
      return sum + ev.nominal;
    }
    return sum;
  }, 0);
}

export function getRentalTrackedDp(
  rental: Pick<RentalTransaction, "riwayat_pembayaran">
): number {
  const history = normalizePaymentHistory(rental.riwayat_pembayaran);
  let tracked = 0;
  for (const ev of history) {
    if (
      (ev.tipe === "dp" || ev.tipe === "pelunasan" || ev.tipe === "koreksi_dp") &&
      ev.arah === "masuk"
    ) {
      tracked += ev.nominal;
    } else if (ev.tipe === "refund_kelebihan_bayar" && ev.arah === "keluar") {
      tracked -= Math.max(0, ev.nominal);
    }
  }
  return tracked;
}

export function getUntrackedLegacyDp(
  rental: Pick<RentalTransaction, "dp" | "riwayat_pembayaran">
): number {
  const actualDp = Math.max(0, Number(rental.dp ?? 0));
  const tracked = getRentalTrackedDp(rental);
  return Math.max(0, Math.round(actualDp - tracked));
}

export function getRentalRemainingReceivable(
  rental: Pick<
    RentalTransaction,
    "total_bayar" | "dp" | "sisa_pembayaran" | "sisa_bayar" | "status_sewa"
  >
): number {
  if (rental.status_sewa === "dibatalkan") return 0;
  const total = Math.max(0, Number(rental.total_bayar ?? 0));
  const paid = Math.max(0, Number(rental.dp ?? 0));
  return Math.max(0, total - paid);
}

export function getRemainingFineReceivable(
  rental: Pick<
    RentalTransaction,
    "catatan" | "denda" | "riwayat_pembayaran" | "status_sewa"
  >
): number {
  const { fineAmount } = extractRentalFine(rental);
  if (fineAmount <= 0) return 0;
  const paidFine = getPaidFineAmount(rental);
  return Math.max(0, fineAmount - paidFine);
}

/**
 * Aturan pembatalan transaksi:
 * - Sumber uang sewa diterima adalah rentals.dp (akumulasi resmi pembayaran sewa).
 * - Potongan tetap 25% dari total harga sewa (maksimal sebesar rentals.dp).
 * - Hak refund = MAX(0, rentals.dp - potongan).
 */
export function getRentalCancellationBreakdown(
  rental: Pick<
    RentalTransaction,
    "total_bayar" | "dp" | "status_pembayaran"
  >
): {
  total: number;
  paidAmount: number;
  cancelFeeTarget: number;
  retainedFee: number;
  refundAmount: number;
} {
  const total = Math.max(0, Number(rental.total_bayar) || 0);
  const rawDp = Math.max(0, Number(rental.dp) || 0);
  const paidAmount = Math.min(total, rawDp);
  const cancelFeeTarget = Math.round(total * 0.25);
  const retainedFee = Math.min(paidAmount, cancelFeeTarget);
  const refundAmount = Math.max(0, paidAmount - retainedFee);

  return {
    total,
    paidAmount,
    cancelFeeTarget,
    retainedFee,
    refundAmount,
  };
}

export function getRemainingCancelRefund(
  rental: Pick<
    RentalTransaction,
    "total_bayar" | "dp" | "status_pembayaran" | "status_sewa" | "riwayat_pembayaran"
  >
): {
  hakRefund: number;
  sudahDirefund: number;
  sisaRefund: number;
} {
  if (rental.status_sewa !== "dibatalkan") {
    return { hakRefund: 0, sudahDirefund: 0, sisaRefund: 0 };
  }
  const { refundAmount: hakRefund } = getRentalCancellationBreakdown(rental);
  const sudahDirefund = getRecordedCancelRefundAmount(rental);
  return {
    hakRefund,
    sudahDirefund,
    sisaRefund: Math.max(0, hakRefund - sudahDirefund),
  };
}

/**
 * Total kas bersih yang sudah masuk dari satu transaksi (tanpa memasukkan piutang belum dibayar):
 * - Dibatalkan: rentals.dp - refund pembatalan yang sudah benar-benar ditransfer + denda yang sudah dibayar.
 * - Non-batal: rentals.dp + denda yang sudah dibayar.
 * (Untuk transaksi lama dengan [[DENDA:...]] yang sudah selesai & belum punya event pembayaran_denda,
 *  denda tidak otomatis dihitung sebagai kas masuk agar konsisten dengan akuntansi kas aktual.)
 */
export function getRentalRecognizedIncome(rental: RentalTransaction): number {
  const paidRental = Math.max(0, Number(rental.dp) || 0);
  const paidFine = getPaidFineAmount(rental);

  if (rental.status_sewa === "dibatalkan") {
    const refunded = getRecordedCancelRefundAmount(rental);
    return Math.max(0, paidRental - refunded) + paidFine;
  }

  return paidRental + paidFine;
}
