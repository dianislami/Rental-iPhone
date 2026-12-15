import {
  Branch,
  ExpenseRecord,
  PaymentEventDirection,
  PaymentEventType,
  RentalTransaction,
  extractRentalFine,
  getPaidFineAmount,
  getRecordedCancelRefundAmount,
  getRentalCancellationBreakdown,
  getUntrackedLegacyDp,
  normalizePaymentHistory,
} from "@/lib/admin-types";
import { getBranchDisplayName } from "@/lib/public-data";

export type CashbookEntryType =
  | PaymentEventType
  | "pengeluaran";

export interface CashbookEntry {
  id: string;
  tanggal: string; // YYYY-MM-DD (tanggal aktual event / pengeluaran)
  dicatatPada: string; // ISO-8601
  tipe: CashbookEntryType;
  arah: PaymentEventDirection;
  nominal: number; // positif normal; negatif khusus koreksi_dp (koreksi masuk di tanggal asal)
  selisih?: number;
  branchId: string;
  branchName: string;
  judul: string;
  subjudul: string;
  catatan: string | null;
  rentalId?: string;
  expenseId?: string;
  proofCount: number;
  saldoBerjalan?: number;
}

export interface LegacyHistoricalItem {
  rental: RentalTransaction;
  untrackedLegacyDp: number;
  legacyFineUnpaid: number;
  legacyCancelWithoutEvent: boolean;
  hasUnknownDiscount: boolean;
  reasonLabels: string[];
}

export interface ExpenseCategorySummary {
  kategori: string;
  nominal: number;
  jumlah: number;
  persen: number;
}

export interface FinanceAnalyticsResult {
  // 1. Arus Kas Periode (mengikuti branchId + [startDate, endDate] berdasarkan tanggal aktual event)
  uangMasukSewa: number; // SUM(dp, pelunasan, koreksi_dp)
  dendaDibayar: number; // SUM(pembayaran_denda)
  totalKasMasuk: number; // uangMasukSewa + dendaDibayar
  totalPengeluaran: number; // SUM(expenses)
  totalRefundPembatalan: number; // SUM(refund_pembatalan)
  totalRefundKelebihan: number; // SUM(refund_kelebihan_bayar)
  totalRefund: number; // totalRefundPembatalan + totalRefundKelebihan
  totalKasKeluar: number; // totalPengeluaran + totalRefund
  saldoKasBersih: number; // totalKasMasuk - totalKasKeluar

  // 2. Aktivitas Non-Kas Periode (mengikuti branchId + [startDate, endDate] berdasarkan event.tanggal)
  pendapatanPotonganPembatalan: number; // SUM(potongan_pembatalan) — NON-KAS
  jumlahPembatalanPeriode: number;
  diskonPeriode: number; // SUM(selisih) diskon & penyesuaian_diskon
  dendaDitetapkanPeriode: number; // SUM(selisih) penetapan_denda

  // 3. Posisi Snapshot Saat Ini — Lintas Periode (hanya filter branchId, TIDAK dipotong filter tanggal/bulan)
  piutangSewaSaatIni: number; // status_sewa !== 'dibatalkan'
  jumlahTransaksiPiutangSewa: number;
  dendaSaatIni: number; // SUM(effectiveFine)
  dendaDibayarTotal: number; // SUM(paidFineAllTime)
  piutangDendaSaatIni: number; // SUM(max(0, effectiveFine - paidFineAllTime)) aktif
  jumlahTransaksiPiutangDenda: number;
  totalPiutangSaatIni: number; // piutangSewaSaatIni + piutangDendaSaatIni
  utangRefundSaatIni: number; // kewajiban refund pembatalan belum ditransfer
  jumlahTransaksiUtangRefund: number;
  utangRefundRentals: RentalTransaction[];
  diskonSnapshotSaatIni: number; // SUM(nominal_diskon) non-null
  legacyUnknownDiscountCount: number; // count(nominal_diskon === null)

  // 4. Buku Kas & Breakdown
  cashEntries: CashbookEntry[]; // hanya masuk & keluar dengan running balance
  allEntries: CashbookEntry[]; // termasuk non_kas
  filteredExpenses: ExpenseRecord[];
  expenseCategories: ExpenseCategorySummary[];

  // 5. Rekonsiliasi Data Historis Tanpa Tanggal Pembayaran
  legacyItems: LegacyHistoricalItem[];
  totalUntrackedLegacyDp: number;
  totalLegacyFineUnrecorded: number;
}

export interface MonthlyBranchBreakdown {
  branchId: string;
  branchName: string;
  uangMasukSewa: number;
  dendaDibayar: number;
  income: number; // uangMasukSewa + dendaDibayar
  pengeluaran: number;
  refund: number;
  expense: number; // pengeluaran + refund
  net: number;
  diskon: number;
  dendaDitetapkan: number;
  potonganPembatalan: number;
  eventCount: number;
}

export interface MonthlyFinancePoint {
  monthKey: string; // YYYY-MM
  label: string;
  shortLabel: string;
  uangMasukSewa: number;
  dendaDibayar: number;
  income: number; // total kas masuk (sewa + denda dibayar)
  pengeluaran: number;
  refund: number;
  expense: number; // total kas keluar (pengeluaran + refund)
  net: number; // income - expense
  diskon: number; // SUM(selisih) diskon bulan itu
  dendaDitetapkan: number; // SUM(selisih) penetapan_denda bulan itu
  potonganPembatalan: number; // non-kas
  eventCount: number;
  branchBreakdown: MonthlyBranchBreakdown[];
}

export function getWibTodayDateKey(): string {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

export function isDateInRange(
  dateKey: string,
  startDate?: string,
  endDate?: string
): boolean {
  if (!dateKey || dateKey.length < 10) return false;
  const clean = dateKey.slice(0, 10);
  if (startDate && clean < startDate) return false;
  if (endDate && clean > endDate) return false;
  return true;
}

export function extractExpenseCategory(keterangan: string | null | undefined): string {
  const text = (keterangan || "").trim();
  if (!text) return "Lainnya";
  const bracketMatch = text.match(/^\[([^\]]+)\]/);
  if (bracketMatch && bracketMatch[1].trim()) {
    return bracketMatch[1].trim();
  }
  const colonMatch = text.match(/^([^:]{2,32}):/);
  if (colonMatch && colonMatch[1].trim()) {
    return colonMatch[1].trim();
  }
  const lower = text.toLowerCase();
  if (lower.includes("servis") || lower.includes("service") || lower.includes("baterai") || lower.includes("lcd") || lower.includes("perbaikan")) {
    return "Perawatan & Servis";
  }
  if (lower.includes("aksesoris") || lower.includes("case") || lower.includes("charger") || lower.includes("kabel") || lower.includes("tempered")) {
    return "Aksesoris & Perlengkapan";
  }
  if (lower.includes("gaji") || lower.includes("komisi") || lower.includes("karyawan") || lower.includes("admin")) {
    return "SDM & Operasional";
  }
  if (lower.includes("iklan") || lower.includes("ads") || lower.includes("promo") || lower.includes("marketing")) {
    return "Pemasaran & Iklan";
  }
  if (lower.includes("listrik") || lower.includes("wifi") || lower.includes("sewa toko") || lower.includes("sewa tempat") || lower.includes("air")) {
    return "Utilitas & Sewa Tempat";
  }
  return "Operasional Umum";
}

function getEventDisplayTitle(tipe: CashbookEntryType): string {
  switch (tipe) {
    case "dp":
      return "Pembayaran DP Sewa";
    case "pelunasan":
      return "Pelunasan Sewa";
    case "koreksi_dp":
      return "Koreksi Input DP";
    case "refund_kelebihan_bayar":
      return "Refund Kelebihan Bayar";
    case "diskon":
      return "Diskon Transaksi";
    case "penyesuaian_diskon":
      return "Penyesuaian Diskon";
    case "penetapan_denda":
      return "Penetapan Denda";
    case "pembayaran_denda":
      return "Pembayaran Denda";
    case "potongan_pembatalan":
      return "Potongan Pembatalan 25%";
    case "refund_pembatalan":
      return "Refund Pembatalan";
    case "pengeluaran":
      return "Pengeluaran Operasional";
  }
}

function getBranchLabel(
  branchId: string,
  branchNameFallback: string | null | undefined,
  branchesMap: Map<string, string>
): string {
  if (branchesMap.has(branchId)) return branchesMap.get(branchId)!;
  if (branchNameFallback) return getBranchDisplayName({ nama_cabang: branchNameFallback });
  return "Cabang";
}

/**
 * Engine utama analitik keuangan.
 * Menerima SELURUH rentals & expenses sesuai filter cabang (TIDAK dipotong tanggal_pengambilan).
 */
export function computeFinanceAnalytics(params: {
  rentals: RentalTransaction[];
  expenses: ExpenseRecord[];
  branches?: Branch[];
  branchId?: string; // "all" atau UUID cabang
  startDate?: string; // YYYY-MM-DD (opsional)
  endDate?: string; // YYYY-MM-DD (opsional)
}): FinanceAnalyticsResult {
  const {
    rentals,
    expenses,
    branches = [],
    branchId = "all",
    startDate = "",
    endDate = "",
  } = params;

  const branchesMap = new Map<string, string>();
  for (const b of branches) {
    branchesMap.set(b.id, getBranchDisplayName(b));
  }

  const branchRentals =
    branchId === "all"
      ? rentals
      : rentals.filter((r) => r.branch_id === branchId);

  const branchExpenses =
    branchId === "all"
      ? expenses
      : expenses.filter((e) => e.branch_id === branchId);

  // 1. Arus kas & aktivitas non-kas periode
  let uangMasukSewa = 0;
  let dendaDibayar = 0;
  let totalRefundPembatalan = 0;
  let totalRefundKelebihan = 0;
  let pendapatanPotonganPembatalan = 0;
  let jumlahPembatalanPeriode = 0;
  let diskonPeriode = 0;
  let dendaDitetapkanPeriode = 0;

  // 2. Posisi snapshot saat ini (lintas periode)
  let piutangSewaSaatIni = 0;
  let jumlahTransaksiPiutangSewa = 0;
  let dendaSaatIni = 0;
  let dendaDibayarTotal = 0;
  let piutangDendaSaatIni = 0;
  let jumlahTransaksiPiutangDenda = 0;
  let utangRefundSaatIni = 0;
  let jumlahTransaksiUtangRefund = 0;
  const utangRefundRentals: RentalTransaction[] = [];
  let diskonSnapshotSaatIni = 0;
  let legacyUnknownDiscountCount = 0;

  // 3. Rekonsiliasi legacy
  const legacyItems: LegacyHistoricalItem[] = [];
  let totalUntrackedLegacyDp = 0;
  let totalLegacyFineUnrecorded = 0;

  // 4. Ledger entries (periode terfilter)
  const rawEntries: CashbookEntry[] = [];

  for (const r of branchRentals) {
    const history = normalizePaymentHistory(r.riwayat_pembayaran);
    const branchName = getBranchLabel(
      r.branch_id,
      r.branches?.nama_cabang,
      branchesMap
    );
    const customerName = r.customers?.nama || "Pelanggan";
    const unitName = r.iphones?.nama_unit || "Unit iPhone";
    const proofCount = Array.isArray(r.bukti_pembayaran)
      ? r.bukti_pembayaran.length
      : 0;

    // --- Snapshot Diskon ---
    if (r.nominal_diskon === null || r.nominal_diskon === undefined) {
      legacyUnknownDiscountCount += 1;
    } else if (r.status_sewa !== "dibatalkan") {
      diskonSnapshotSaatIni += Math.max(0, Number(r.nominal_diskon) || 0);
    }

    // --- Snapshot Piutang Sewa Aktif (Lintas Periode; kecualikan dibatalkan) ---
    if (r.status_sewa !== "dibatalkan") {
      const sisaSewa = Math.max(
        0,
        (Number(r.total_bayar) || 0) - (Number(r.dp) || 0)
      );
      if (sisaSewa > 0) {
        piutangSewaSaatIni += sisaSewa;
        jumlahTransaksiPiutangSewa += 1;
      }
    }

    // --- Snapshot Denda & Piutang Denda (Lintas Periode) ---
    const { fineAmount: effectiveFine } = extractRentalFine(r);
    const paidFineAll = getPaidFineAmount(r);
    const hasPenetapanDendaEvent = history.some(
      (ev) => ev.tipe === "penetapan_denda"
    );
    const isLegacyFineOnly =
      effectiveFine > 0 &&
      !(Number(r.denda) > 0) &&
      !hasPenetapanDendaEvent;

    dendaSaatIni += effectiveFine;
    dendaDibayarTotal += paidFineAll;

    const sisaDenda = Math.max(0, effectiveFine - paidFineAll);
    const isLegacyFinishedFine = isLegacyFineOnly && r.status_sewa === "selesai";

    if (sisaDenda > 0) {
      if (isLegacyFinishedFine) {
        // Denda lama pada transaksi selesai sebelum sistem pembayaran denda:
        // masuk rekonsiliasi historis agar tidak diam-diam dianggap kas masuk
        totalLegacyFineUnrecorded += sisaDenda;
      } else if (r.status_sewa !== "dibatalkan") {
        piutangDendaSaatIni += sisaDenda;
        jumlahTransaksiPiutangDenda += 1;
      }
    }

    // --- Snapshot Kewajiban Refund Pembatalan Belum Dibayar (Lintas Periode) ---
    let legacyCancelWithoutEvent = false;
    if (r.status_sewa === "dibatalkan") {
      const { refundAmount: hakRefund } = getRentalCancellationBreakdown(r);
      const recordedRefund = getRecordedCancelRefundAmount(r);
      const hasCancelPotonganEvent = history.some(
        (ev) => ev.tipe === "potongan_pembatalan"
      );

      if (!hasCancelPotonganEvent && (Number(r.dp) || 0) > 0) {
        legacyCancelWithoutEvent = true;
      }

      const sisaRefund = Math.max(0, hakRefund - recordedRefund);
      if (sisaRefund > 0 && !legacyCancelWithoutEvent) {
        utangRefundSaatIni += sisaRefund;
        jumlahTransaksiUtangRefund += 1;
        utangRefundRentals.push(r);
      }
    }

    // --- Rekonsiliasi & Penggabungan Data Historis Lama (menggunakan tanggal transaksi tanpa double-counting) ---
    const untrackedLegacyDp = getUntrackedLegacyDp(r);
    const legacyDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
      0,
      10
    );
    const legacyDicatatPada =
      r.created_at || `${legacyDate}T00:00:00.000Z`;

    if (untrackedLegacyDp > 0) {
      totalUntrackedLegacyDp += untrackedLegacyDp;

      if (isDateInRange(legacyDate, startDate, endDate)) {
        uangMasukSewa += untrackedLegacyDp;
        const legacyPayType: CashbookEntryType =
          r.status_pembayaran === "lunas" && history.length === 0
            ? "pelunasan"
            : "dp";
        rawEntries.push({
          id: `legacy-dp-${r.id}`,
          tanggal: legacyDate,
          dicatatPada: legacyDicatatPada,
          tipe: legacyPayType,
          arah: "masuk",
          nominal: untrackedLegacyDp,
          branchId: r.branch_id,
          branchName,
          judul:
            legacyPayType === "pelunasan"
              ? "Pelunasan Sewa (Data Lama)"
              : "Pembayaran DP Sewa (Data Lama)",
          subjudul: `${customerName} • ${unitName}`,
          catatan: "Transaksi sebelum pencatatan tanggal bayar aktual",
          rentalId: r.id,
          proofCount,
        });

        // Jika transaksi batal lama (belum ada event potongan_pembatalan):
        // catat potongan 25% (non_kas) dan refund (keluar) agar saldo bersih = potongan 25%
        if (legacyCancelWithoutEvent) {
          const { retainedFee, refundAmount } = getRentalCancellationBreakdown(r);
          if (retainedFee > 0) {
            pendapatanPotonganPembatalan += retainedFee;
            jumlahPembatalanPeriode += 1;
            rawEntries.push({
              id: `legacy-pot-${r.id}`,
              tanggal: legacyDate,
              dicatatPada: legacyDicatatPada,
              tipe: "potongan_pembatalan",
              arah: "non_kas",
              nominal: retainedFee,
              branchId: r.branch_id,
              branchName,
              judul: "Potongan Pembatalan 25% (Data Lama)",
              subjudul: `${customerName} • ${unitName}`,
              catatan: "Potongan pembatalan 25% transaksi historis",
              rentalId: r.id,
              proofCount,
            });
          }
          if (refundAmount > 0) {
            totalRefundPembatalan += refundAmount;
            rawEntries.push({
              id: `legacy-ref-${r.id}`,
              tanggal: legacyDate,
              dicatatPada: legacyDicatatPada,
              tipe: "refund_pembatalan",
              arah: "keluar",
              nominal: refundAmount,
              branchId: r.branch_id,
              branchName,
              judul: "Refund Pembatalan (Data Lama)",
              subjudul: `${customerName} • ${unitName}`,
              catatan: "Refund pembatalan transaksi historis",
              rentalId: r.id,
              proofCount,
            });
          }
        }
      }
    }

    // Denda legacy ([[DENDA:...]]) pada transaksi lama yang sudah selesai ikut dihitung sebagai denda dibayar
    if (isLegacyFinishedFine && sisaDenda > 0) {
      if (isDateInRange(legacyDate, startDate, endDate)) {
        dendaDibayar += sisaDenda;
        rawEntries.push({
          id: `legacy-fine-${r.id}`,
          tanggal: legacyDate,
          dicatatPada: legacyDicatatPada,
          tipe: "pembayaran_denda",
          arah: "masuk",
          nominal: sisaDenda,
          branchId: r.branch_id,
          branchName,
          judul: "Pembayaran Denda (Data Lama)",
          subjudul: `${customerName} • ${unitName}`,
          catatan: "Denda transaksi historis (selesai)",
          rentalId: r.id,
          proofCount,
        });
      }
    }

    const reasonLabels: string[] = [];
    if (untrackedLegacyDp > 0) {
      reasonLabels.push("DP historis (pakai tgl transaksi)");
    }
    if (isLegacyFinishedFine) {
      reasonLabels.push("Denda legacy ([[DENDA]])");
    }
    if (legacyCancelWithoutEvent) {
      reasonLabels.push("Pembatalan historis");
    }

    if (reasonLabels.length > 0) {
      legacyItems.push({
        rental: r,
        untrackedLegacyDp,
        legacyFineUnpaid: isLegacyFinishedFine ? sisaDenda : 0,
        legacyCancelWithoutEvent,
        hasUnknownDiscount:
          r.nominal_diskon === null || r.nominal_diskon === undefined,
        reasonLabels,
      });
    }

    // --- Agregasi Event Periode Berdasarkan event.tanggal ---
    for (const ev of history) {
      if (!isDateInRange(ev.tanggal, startDate, endDate)) continue;

      if (
        (ev.tipe === "dp" || ev.tipe === "pelunasan" || ev.tipe === "koreksi_dp") &&
        ev.arah === "masuk"
      ) {
        uangMasukSewa += ev.nominal;
      } else if (ev.tipe === "pembayaran_denda" && ev.arah === "masuk") {
        dendaDibayar += ev.nominal;
      } else if (ev.tipe === "refund_pembatalan" && ev.arah === "keluar") {
        totalRefundPembatalan += Math.max(0, ev.nominal);
      } else if (ev.tipe === "refund_kelebihan_bayar" && ev.arah === "keluar") {
        totalRefundKelebihan += Math.max(0, ev.nominal);
      } else if (ev.tipe === "potongan_pembatalan" && ev.arah === "non_kas") {
        pendapatanPotonganPembatalan += Math.max(0, ev.nominal);
        jumlahPembatalanPeriode += 1;
      } else if (
        (ev.tipe === "diskon" || ev.tipe === "penyesuaian_diskon") &&
        ev.arah === "non_kas"
      ) {
        const delta =
          ev.selisih !== undefined
            ? ev.selisih
            : ev.sebelumnya !== undefined
            ? ev.nominal - ev.sebelumnya
            : ev.nominal;
        diskonPeriode += delta;
      } else if (ev.tipe === "penetapan_denda" && ev.arah === "non_kas") {
        const delta =
          ev.selisih !== undefined
            ? ev.selisih
            : ev.sebelumnya !== undefined
            ? ev.nominal - ev.sebelumnya
            : ev.nominal;
        dendaDitetapkanPeriode += delta;
      }

      rawEntries.push({
        id: `${r.id}-${ev.id}`,
        tanggal: ev.tanggal,
        dicatatPada: ev.dicatat_pada,
        tipe: ev.tipe,
        arah: ev.arah,
        nominal: ev.nominal,
        selisih: ev.selisih,
        branchId: r.branch_id,
        branchName,
        judul: getEventDisplayTitle(ev.tipe),
        subjudul: `${customerName} • ${unitName}`,
        catatan: ev.catatan || null,
        rentalId: r.id,
        proofCount,
      });
    }
  }

  // --- Pengeluaran Operasional Periode Berdasarkan expense.tanggal ---
  const filteredExpenses = branchExpenses.filter((e) =>
    isDateInRange(e.tanggal, startDate, endDate)
  );

  let totalPengeluaran = 0;
  const catMap = new Map<string, { nominal: number; jumlah: number }>();

  for (const exp of filteredExpenses) {
    const nominal = Math.max(0, Number(exp.nominal) || 0);
    totalPengeluaran += nominal;

    const kategori = extractExpenseCategory(exp.keterangan);
    const prev = catMap.get(kategori) || { nominal: 0, jumlah: 0 };
    catMap.set(kategori, {
      nominal: prev.nominal + nominal,
      jumlah: prev.jumlah + 1,
    });

    const branchName = getBranchLabel(
      exp.branch_id,
      exp.branches?.nama_cabang,
      branchesMap
    );

    rawEntries.push({
      id: `exp-${exp.id}`,
      tanggal: exp.tanggal.slice(0, 10),
      dicatatPada: exp.created_at || `${exp.tanggal.slice(0, 10)}T00:00:00.000Z`,
      tipe: "pengeluaran",
      arah: "keluar",
      nominal,
      branchId: exp.branch_id,
      branchName,
      judul: kategori,
      subjudul: exp.keterangan || "Pengeluaran operasional",
      catatan: exp.keterangan || null,
      expenseId: exp.id,
      proofCount: Array.isArray(exp.bukti_pengeluaran)
        ? exp.bukti_pengeluaran.length
        : 0,
    });
  }

  const expenseCategories: ExpenseCategorySummary[] = Array.from(catMap.entries())
    .map(([kategori, val]) => ({
      kategori,
      nominal: val.nominal,
      jumlah: val.jumlah,
      persen:
        totalPengeluaran > 0
          ? Math.round((val.nominal / totalPengeluaran) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.nominal - a.nominal);

  // Urutkan kronologis naik untuk hitung saldo berjalan kas, lalu balik (terbaru di atas) untuk tampilan
  const sortedAsc = [...rawEntries].sort((a, b) => {
    const d = a.tanggal.localeCompare(b.tanggal);
    if (d !== 0) return d;
    return a.dicatatPada.localeCompare(b.dicatatPada);
  });

  let runningBalance = 0;
  const allWithBalanceAsc = sortedAsc.map((entry) => {
    if (entry.arah === "masuk") {
      runningBalance += entry.nominal;
    } else if (entry.arah === "keluar") {
      runningBalance -= Math.max(0, entry.nominal);
    }
    return {
      ...entry,
      saldoBerjalan: runningBalance,
    };
  });

  const allEntries = [...allWithBalanceAsc].reverse();
  const cashEntries = allEntries.filter((e) => e.arah !== "non_kas");

  const totalKasMasuk = uangMasukSewa + dendaDibayar;
  const totalRefund = totalRefundPembatalan + totalRefundKelebihan;
  const totalKasKeluar = totalPengeluaran + totalRefund;
  const saldoKasBersih = totalKasMasuk - totalKasKeluar;
  const totalPiutangSaatIni = piutangSewaSaatIni + piutangDendaSaatIni;

  return {
    uangMasukSewa,
    dendaDibayar,
    totalKasMasuk,
    totalPengeluaran,
    totalRefundPembatalan,
    totalRefundKelebihan,
    totalRefund,
    totalKasKeluar,
    saldoKasBersih,
    pendapatanPotonganPembatalan,
    jumlahPembatalanPeriode,
    diskonPeriode,
    dendaDitetapkanPeriode,
    piutangSewaSaatIni,
    jumlahTransaksiPiutangSewa,
    dendaSaatIni,
    dendaDibayarTotal,
    piutangDendaSaatIni,
    jumlahTransaksiPiutangDenda,
    totalPiutangSaatIni,
    utangRefundSaatIni,
    jumlahTransaksiUtangRefund,
    utangRefundRentals,
    diskonSnapshotSaatIni,
    legacyUnknownDiscountCount,
    cashEntries,
    allEntries,
    filteredExpenses,
    expenseCategories,
    legacyItems,
    totalUntrackedLegacyDp,
    totalLegacyFineUnrecorded,
  };
}

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatMonthKeyLabel(monthKey: string): {
  label: string;
  shortLabel: string;
} {
  const [yStr, mStr] = monthKey.split("-");
  const mIdx = Math.max(0, Math.min(11, (Number(mStr) || 1) - 1));
  return {
    label: `${MONTH_NAMES_ID[mIdx]} ${yStr}`,
    shortLabel: `${MONTH_SHORT_ID[mIdx]} '${yStr.slice(-2)}`,
  };
}

/**
 * Membangun seri statistik bulanan berbasis TANGGAL AKTUAL EVENT (riwayat_pembayaran & expenses.tanggal),
 * BUKAN berdasarkan tanggal_pengambilan iPhone.
 */
export function buildMonthlyFinanceSeries(params: {
  rentals: RentalTransaction[];
  expenses: ExpenseRecord[];
  branches: Branch[];
  branchId?: string;
}): MonthlyFinancePoint[] {
  const { rentals, expenses, branches, branchId = "all" } = params;

  const branchesMap = new Map<string, string>();
  for (const b of branches) {
    branchesMap.set(b.id, getBranchDisplayName(b));
  }

  const branchRentals =
    branchId === "all"
      ? rentals
      : rentals.filter((r) => r.branch_id === branchId);

  const branchExpenses =
    branchId === "all"
      ? expenses
      : expenses.filter((e) => e.branch_id === branchId);

  type BucketAcc = {
    uangMasukSewa: number;
    dendaDibayar: number;
    pengeluaran: number;
    refund: number;
    diskon: number;
    dendaDitetapkan: number;
    potonganPembatalan: number;
    eventCount: number;
    byBranch: Map<
      string,
      {
        branchName: string;
        uangMasukSewa: number;
        dendaDibayar: number;
        pengeluaran: number;
        refund: number;
        diskon: number;
        dendaDitetapkan: number;
        potonganPembatalan: number;
        eventCount: number;
      }
    >;
  };

  const monthMap = new Map<string, BucketAcc>();

  const ensureMonth = (monthKey: string): BucketAcc => {
    let acc = monthMap.get(monthKey);
    if (!acc) {
      acc = {
        uangMasukSewa: 0,
        dendaDibayar: 0,
        pengeluaran: 0,
        refund: 0,
        diskon: 0,
        dendaDitetapkan: 0,
        potonganPembatalan: 0,
        eventCount: 0,
        byBranch: new Map(),
      };
      monthMap.set(monthKey, acc);
    }
    return acc;
  };

  const ensureBranch = (acc: BucketAcc, bId: string, fallbackName?: string | null) => {
    let b = acc.byBranch.get(bId);
    if (!b) {
      b = {
        branchName: getBranchLabel(bId, fallbackName, branchesMap),
        uangMasukSewa: 0,
        dendaDibayar: 0,
        pengeluaran: 0,
        refund: 0,
        diskon: 0,
        dendaDitetapkan: 0,
        potonganPembatalan: 0,
        eventCount: 0,
      };
      acc.byBranch.set(bId, b);
    }
    return b;
  };

  // Pastikan 6 bulan terakhir (termasuk bulan ini WIB) selalu ada di grafik
  const todayKey = getWibTodayDateKey();
  const [nowY, nowM] = todayKey.split("-").map(Number);
  for (let i = 0; i < 6; i++) {
    const d = new Date(Date.UTC(nowY, nowM - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    ensureMonth(key);
  }

  for (const r of branchRentals) {
    const history = normalizePaymentHistory(r.riwayat_pembayaran);

    // 1. Sertakan komponen data lama (untrackedLegacyDp, denda legacy selesai, batal lama)
    //    menggunakan tanggal transaksi agar grafik bulanan sinkron dengan kartu Keuangan
    const legacyDate = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
      0,
      10
    );
    const untrackedLegacyDp = getUntrackedLegacyDp(r);
    const hasCancelPotonganEvent = history.some(
      (ev) => ev.tipe === "potongan_pembatalan"
    );
    const legacyCancelWithoutEvent =
      r.status_sewa === "dibatalkan" &&
      !hasCancelPotonganEvent &&
      (Number(r.dp) || 0) > 0;

    if (legacyDate.length >= 7 && untrackedLegacyDp > 0) {
      const mKey = legacyDate.slice(0, 7);
      const acc = ensureMonth(mKey);
      const bAcc = ensureBranch(acc, r.branch_id, r.branches?.nama_cabang);
      acc.uangMasukSewa += untrackedLegacyDp;
      bAcc.uangMasukSewa += untrackedLegacyDp;
      acc.eventCount += 1;
      bAcc.eventCount += 1;

      if (legacyCancelWithoutEvent) {
        const { retainedFee, refundAmount } = getRentalCancellationBreakdown(r);
        if (retainedFee > 0) {
          acc.potonganPembatalan += retainedFee;
          bAcc.potonganPembatalan += retainedFee;
        }
        if (refundAmount > 0) {
          acc.refund += refundAmount;
          bAcc.refund += refundAmount;
          acc.eventCount += 1;
          bAcc.eventCount += 1;
        }
      }
    }

    const { fineAmount: effectiveFine } = extractRentalFine(r);
    const paidFineAll = getPaidFineAmount(r);
    const hasPenetapanDendaEvent = history.some(
      (ev) => ev.tipe === "penetapan_denda"
    );
    const isLegacyFinishedFine =
      effectiveFine > 0 &&
      !(Number(r.denda) > 0) &&
      !hasPenetapanDendaEvent &&
      r.status_sewa === "selesai";
    const sisaLegacyFine = Math.max(0, effectiveFine - paidFineAll);

    if (legacyDate.length >= 7 && isLegacyFinishedFine && sisaLegacyFine > 0) {
      const mKey = legacyDate.slice(0, 7);
      const acc = ensureMonth(mKey);
      const bAcc = ensureBranch(acc, r.branch_id, r.branches?.nama_cabang);
      acc.dendaDibayar += sisaLegacyFine;
      bAcc.dendaDibayar += sisaLegacyFine;
      acc.eventCount += 1;
      bAcc.eventCount += 1;
    }

    // 2. Event bertanggal aktual dari riwayat_pembayaran
    for (const ev of history) {
      if (!ev.tanggal || ev.tanggal.length < 7) continue;
      const monthKey = ev.tanggal.slice(0, 7);
      const acc = ensureMonth(monthKey);
      const bAcc = ensureBranch(acc, r.branch_id, r.branches?.nama_cabang);

      if (
        (ev.tipe === "dp" || ev.tipe === "pelunasan" || ev.tipe === "koreksi_dp") &&
        ev.arah === "masuk"
      ) {
        acc.uangMasukSewa += ev.nominal;
        bAcc.uangMasukSewa += ev.nominal;
        acc.eventCount += 1;
        bAcc.eventCount += 1;
      } else if (ev.tipe === "pembayaran_denda" && ev.arah === "masuk") {
        acc.dendaDibayar += ev.nominal;
        bAcc.dendaDibayar += ev.nominal;
        acc.eventCount += 1;
        bAcc.eventCount += 1;
      } else if (
        (ev.tipe === "refund_pembatalan" || ev.tipe === "refund_kelebihan_bayar") &&
        ev.arah === "keluar"
      ) {
        const refVal = Math.max(0, ev.nominal);
        acc.refund += refVal;
        bAcc.refund += refVal;
        acc.eventCount += 1;
        bAcc.eventCount += 1;
      } else if (ev.tipe === "potongan_pembatalan" && ev.arah === "non_kas") {
        const pot = Math.max(0, ev.nominal);
        acc.potonganPembatalan += pot;
        bAcc.potonganPembatalan += pot;
      } else if (
        (ev.tipe === "diskon" || ev.tipe === "penyesuaian_diskon") &&
        ev.arah === "non_kas"
      ) {
        const delta =
          ev.selisih !== undefined
            ? ev.selisih
            : ev.sebelumnya !== undefined
            ? ev.nominal - ev.sebelumnya
            : ev.nominal;
        acc.diskon += delta;
        bAcc.diskon += delta;
      } else if (ev.tipe === "penetapan_denda" && ev.arah === "non_kas") {
        const delta =
          ev.selisih !== undefined
            ? ev.selisih
            : ev.sebelumnya !== undefined
            ? ev.nominal - ev.sebelumnya
            : ev.nominal;
        acc.dendaDitetapkan += delta;
        bAcc.dendaDitetapkan += delta;
      }
    }
  }

  for (const exp of branchExpenses) {
    if (!exp.tanggal || exp.tanggal.length < 7) continue;
    const monthKey = exp.tanggal.slice(0, 7);
    const nominal = Math.max(0, Number(exp.nominal) || 0);
    const acc = ensureMonth(monthKey);
    const bAcc = ensureBranch(acc, exp.branch_id, exp.branches?.nama_cabang);
    acc.pengeluaran += nominal;
    bAcc.pengeluaran += nominal;
    acc.eventCount += 1;
    bAcc.eventCount += 1;
  }

  return Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, acc]) => {
      const { label, shortLabel } = formatMonthKeyLabel(monthKey);
      const income = acc.uangMasukSewa + acc.dendaDibayar;
      const expense = acc.pengeluaran + acc.refund;
      const branchBreakdown: MonthlyBranchBreakdown[] = Array.from(
        acc.byBranch.entries()
      )
        .map(([bId, b]) => {
          const bIncome = b.uangMasukSewa + b.dendaDibayar;
          const bExpense = b.pengeluaran + b.refund;
          return {
            branchId: bId,
            branchName: b.branchName,
            uangMasukSewa: b.uangMasukSewa,
            dendaDibayar: b.dendaDibayar,
            income: bIncome,
            pengeluaran: b.pengeluaran,
            refund: b.refund,
            expense: bExpense,
            net: bIncome - bExpense,
            diskon: b.diskon,
            dendaDitetapkan: b.dendaDitetapkan,
            potonganPembatalan: b.potonganPembatalan,
            eventCount: b.eventCount,
          };
        })
        .sort((a, b) => b.net - a.net);

      return {
        monthKey,
        label,
        shortLabel,
        uangMasukSewa: acc.uangMasukSewa,
        dendaDibayar: acc.dendaDibayar,
        income,
        pengeluaran: acc.pengeluaran,
        refund: acc.refund,
        expense,
        net: income - expense,
        diskon: acc.diskon,
        dendaDitetapkan: acc.dendaDitetapkan,
        potonganPembatalan: acc.potonganPembatalan,
        eventCount: acc.eventCount,
        branchBreakdown,
      };
    });
}
