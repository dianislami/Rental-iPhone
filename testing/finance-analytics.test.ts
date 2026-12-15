import assert from "node:assert/strict";
import test from "node:test";
import {
  Branch,
  ExpenseRecord,
  RentalTransaction,
  extractRentalFine,
  getRemainingCancelRefund,
  getRentalRecognizedIncome,
  getUntrackedLegacyDp,
} from "@/lib/admin-types";
import {
  buildMonthlyFinanceSeries,
  computeFinanceAnalytics,
} from "@/lib/finance-analytics";

const BRANCH_A: Branch = {
  id: "branch-a",
  nama_cabang: "Cabang Banda Aceh",
  kota: "Banda Aceh",
  alamat: "Jl. Teuku Umar",
};

const BRANCH_B: Branch = {
  id: "branch-b",
  nama_cabang: "Cabang Lhokseumawe",
  kota: "Lhokseumawe",
  alamat: "Pusat Kota",
};

function makeRental(
  overrides: Partial<RentalTransaction>
): RentalTransaction {
  return {
    id: "r-default",
    customer_id: "cust-1",
    iphone_id: "ip-1",
    branch_id: BRANCH_A.id,
    price_variant_id: "var-1",
    tanggal_pengambilan: "2026-12-05",
    jam_pengambilan: "14:00",
    tanggal_pengembalian: "2026-12-06",
    jam_pengembalian: "14:00",
    total_bayar: 300000,
    dp: 0,
    sisa_pembayaran: 300000,
    status_pembayaran: "belum_bayar",
    status_sewa: "terjadwal",
    catatan: null,
    harga_normal: 300000,
    nominal_diskon: 0,
    denda: 0,
    riwayat_pembayaran: [],
    bukti_pembayaran: [],
    created_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

test("F1: Belum bayar (dp=0) tidak dihitung pemasukan dan tercatat di piutang lintas periode", () => {
  const rental = makeRental({
    id: "r-f1",
    total_bayar: 300000,
    dp: 0,
    sisa_pembayaran: 300000,
    status_pembayaran: "belum_bayar",
  });

  assert.equal(getRentalRecognizedIncome(rental), 0);

  const resJan = computeFinanceAnalytics({
    rentals: [rental],
    expenses: [],
    branches: [BRANCH_A],
    branchId: "all",
    startDate: "2027-01-01",
    endDate: "2027-01-31",
  });

  assert.equal(resJan.totalKasMasuk, 0);
  assert.equal(resJan.piutangSewaSaatIni, 300000);
  assert.equal(resJan.totalPiutangSaatIni, 300000);
});

test("F2: DP & pelunasan beda bulan dihitung berdasarkan tanggal aktual event, bukan tanggal pengambilan", () => {
  const rental = makeRental({
    id: "r-f2",
    tanggal_pengambilan: "2026-12-05",
    total_bayar: 500000,
    dp: 500000,
    sisa_pembayaran: 0,
    status_pembayaran: "lunas",
    status_sewa: "selesai",
    riwayat_pembayaran: [
      {
        id: "ev-1",
        tipe: "dp",
        arah: "masuk",
        nominal: 200000,
        tanggal: "2026-11-28",
        dicatat_pada: "2026-11-28T09:00:00.000Z",
      },
      {
        id: "ev-2",
        tipe: "pelunasan",
        arah: "masuk",
        nominal: 300000,
        tanggal: "2026-12-02",
        dicatat_pada: "2026-12-02T10:00:00.000Z",
      },
    ],
  });

  const nov = computeFinanceAnalytics({
    rentals: [rental],
    expenses: [],
    branches: [BRANCH_A],
    startDate: "2026-11-01",
    endDate: "2026-11-30",
  });
  const dec = computeFinanceAnalytics({
    rentals: [rental],
    expenses: [],
    branches: [BRANCH_A],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  assert.equal(nov.uangMasukSewa, 200000);
  assert.equal(dec.uangMasukSewa, 300000);
  assert.equal(dec.piutangSewaSaatIni, 0);
});

test("F3: Riwayat diskon & penyesuaian diskon menggunakan selisih per periode + menjaga NULL legacy", () => {
  const rNew = makeRental({
    id: "r-f3-new",
    harga_normal: 400000,
    total_bayar: 360000,
    nominal_diskon: 40000,
    riwayat_pembayaran: [
      {
        id: "ev-d1",
        tipe: "diskon",
        arah: "non_kas",
        nominal: 60000,
        sebelumnya: 0,
        selisih: 60000,
        tanggal: "2026-11-01",
        dicatat_pada: "2026-11-01T10:00:00.000Z",
      },
      {
        id: "ev-d2",
        tipe: "penyesuaian_diskon",
        arah: "non_kas",
        nominal: 40000,
        sebelumnya: 60000,
        selisih: -20000,
        tanggal: "2026-12-05",
        dicatat_pada: "2026-12-05T10:00:00.000Z",
      },
    ],
  });
  const rLegacy = makeRental({
    id: "r-f3-legacy",
    harga_normal: null,
    nominal_diskon: null,
  });

  const nov = computeFinanceAnalytics({
    rentals: [rNew, rLegacy],
    expenses: [],
    startDate: "2026-11-01",
    endDate: "2026-11-30",
  });
  const dec = computeFinanceAnalytics({
    rentals: [rNew, rLegacy],
    expenses: [],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });
  const year = computeFinanceAnalytics({
    rentals: [rNew, rLegacy],
    expenses: [],
    startDate: "2026-01-01",
    endDate: "2026-12-31",
  });

  assert.equal(nov.diskonPeriode, 60000);
  assert.equal(dec.diskonPeriode, -20000);
  assert.equal(year.diskonPeriode, 40000);
  assert.equal(year.diskonSnapshotSaatIni, 40000);
  assert.equal(year.legacyUnknownDiscountCount, 1);
});

test("F4: Denda ditetapkan memakai selisih (bukan penjumlahan ganda) & dipisah dari denda dibayar dan piutang denda", () => {
  const rental = makeRental({
    id: "r-f4",
    total_bayar: 300000,
    dp: 300000,
    status_pembayaran: "lunas",
    status_sewa: "selesai",
    denda: 80000,
    riwayat_pembayaran: [
      {
        id: "ev-p",
        tipe: "pelunasan",
        arah: "masuk",
        nominal: 300000,
        tanggal: "2026-12-01",
        dicatat_pada: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "ev-f1",
        tipe: "penetapan_denda",
        arah: "non_kas",
        nominal: 50000,
        sebelumnya: 0,
        selisih: 50000,
        tanggal: "2026-12-10",
        dicatat_pada: "2026-12-10T10:00:00.000Z",
      },
      {
        id: "ev-f2",
        tipe: "penetapan_denda",
        arah: "non_kas",
        nominal: 80000,
        sebelumnya: 50000,
        selisih: 30000,
        tanggal: "2026-12-12",
        dicatat_pada: "2026-12-12T10:00:00.000Z",
      },
      {
        id: "ev-fp1",
        tipe: "pembayaran_denda",
        arah: "masuk",
        nominal: 30000,
        tanggal: "2026-12-13",
        dicatat_pada: "2026-12-13T10:00:00.000Z",
      },
    ],
  });

  const dec = computeFinanceAnalytics({
    rentals: [rental],
    expenses: [],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  assert.equal(dec.dendaDitetapkanPeriode, 80000);
  assert.equal(dec.dendaDibayar, 30000);
  assert.equal(dec.dendaSaatIni, 80000);
  assert.equal(dec.piutangDendaSaatIni, 50000);
  assert.equal(dec.totalKasMasuk, 330000);
});

test("F5: Pembatalan terpisah dari tanggal refund aktual + utang refund + bebas double-counting potongan", () => {
  // 5 Des dibatalkan, refund BELUM ditransfer
  const cancelledPendingRefund = makeRental({
    id: "r-f5",
    total_bayar: 400000,
    dp: 200000,
    sisa_pembayaran: 200000,
    status_pembayaran: "dp",
    status_sewa: "dibatalkan",
    riwayat_pembayaran: [
      {
        id: "ev-dp",
        tipe: "dp",
        arah: "masuk",
        nominal: 200000,
        tanggal: "2026-12-01",
        dicatat_pada: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "ev-pot",
        tipe: "potongan_pembatalan",
        arah: "non_kas",
        nominal: 100000,
        hak_refund: 100000,
        tanggal: "2026-12-05",
        dicatat_pada: "2026-12-05T10:00:00.000Z",
      },
    ],
  });

  const beforeRefund = computeFinanceAnalytics({
    rentals: [cancelledPendingRefund],
    expenses: [],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  assert.equal(beforeRefund.uangMasukSewa, 200000);
  assert.equal(beforeRefund.pendapatanPotonganPembatalan, 100000);
  assert.equal(beforeRefund.totalRefund, 0);
  assert.equal(beforeRefund.saldoKasBersih, 200000);
  assert.equal(beforeRefund.utangRefundSaatIni, 100000);
  assert.equal(beforeRefund.piutangSewaSaatIni, 0);

  // 7 Des refund benar-benar ditransfer
  const afterRefundRental: RentalTransaction = {
    ...cancelledPendingRefund,
    riwayat_pembayaran: [
      ...(cancelledPendingRefund.riwayat_pembayaran || []),
      {
        id: "ev-ref",
        tipe: "refund_pembatalan",
        arah: "keluar",
        nominal: 100000,
        tanggal: "2026-12-07",
        dicatat_pada: "2026-12-07T10:00:00.000Z",
      },
    ],
  };

  assert.equal(getRemainingCancelRefund(afterRefundRental).sisaRefund, 0);

  const afterRefund = computeFinanceAnalytics({
    rentals: [afterRefundRental],
    expenses: [],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  assert.equal(afterRefund.totalKasMasuk, 200000);
  assert.equal(afterRefund.totalRefundPembatalan, 100000);
  assert.equal(afterRefund.pendapatanPotonganPembatalan, 100000);
  assert.equal(afterRefund.saldoKasBersih, 100000); // tidak double-count potongan!
  assert.equal(afterRefund.utangRefundSaatIni, 0);
});

test("F6: Koreksi salah input DP memperbaiki bulan asli (bukan kas keluar), berbeda dengan refund kelebihan bayar", () => {
  const rTypoCorrection = makeRental({
    id: "r-f6-typo",
    total_bayar: 400000,
    dp: 150000,
    status_pembayaran: "dp",
    riwayat_pembayaran: [
      {
        id: "ev-1",
        tipe: "dp",
        arah: "masuk",
        nominal: 200000,
        tanggal: "2026-11-10",
        dicatat_pada: "2026-11-10T10:00:00.000Z",
      },
      {
        id: "ev-2",
        tipe: "koreksi_dp",
        arah: "masuk",
        nominal: -50000,
        tanggal: "2026-11-10",
        dicatat_pada: "2026-12-15T10:00:00.000Z",
      },
    ],
  });

  const rOverpayRefund = makeRental({
    id: "r-f6-overpay",
    total_bayar: 400000,
    dp: 150000,
    status_pembayaran: "dp",
    riwayat_pembayaran: [
      {
        id: "ev-3",
        tipe: "dp",
        arah: "masuk",
        nominal: 200000,
        tanggal: "2026-11-10",
        dicatat_pada: "2026-11-10T10:00:00.000Z",
      },
      {
        id: "ev-4",
        tipe: "refund_kelebihan_bayar",
        arah: "keluar",
        nominal: 50000,
        tanggal: "2026-12-15",
        dicatat_pada: "2026-12-15T10:00:00.000Z",
      },
    ],
  });

  const novTypo = computeFinanceAnalytics({
    rentals: [rTypoCorrection],
    expenses: [],
    startDate: "2026-11-01",
    endDate: "2026-11-30",
  });
  const decTypo = computeFinanceAnalytics({
    rentals: [rTypoCorrection],
    expenses: [],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  assert.equal(novTypo.uangMasukSewa, 150000);
  assert.equal(novTypo.totalKasKeluar, 0);
  assert.equal(decTypo.uangMasukSewa, 0);
  assert.equal(decTypo.totalRefund, 0);
  assert.equal(decTypo.totalKasKeluar, 0);
  assert.equal(getUntrackedLegacyDp(rTypoCorrection), 0);

  const novOverpay = computeFinanceAnalytics({
    rentals: [rOverpayRefund],
    expenses: [],
    startDate: "2026-11-01",
    endDate: "2026-11-30",
  });
  const decOverpay = computeFinanceAnalytics({
    rentals: [rOverpayRefund],
    expenses: [],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  assert.equal(novOverpay.uangMasukSewa, 200000);
  assert.equal(decOverpay.totalRefundKelebihan, 50000);
  assert.equal(decOverpay.totalKasKeluar, 50000);
  assert.equal(getUntrackedLegacyDp(rOverpayRefund), 0);
});

test("F7: Rekonsiliasi DP historis tetap terdeteksi meski sudah ada event pelunasan baru + fallback [[DENDA]]", () => {
  const legacyPartialThenPaid = makeRental({
    id: "r-f7-legacy",
    total_bayar: 300000,
    dp: 300000,
    sisa_pembayaran: 0,
    status_pembayaran: "lunas",
    status_sewa: "selesai",
    harga_normal: null,
    nominal_diskon: null,
    denda: 0,
    catatan: "[[DENDA:50000]] telat 2 jam",
    riwayat_pembayaran: [
      {
        id: "ev-pelunasan",
        tipe: "pelunasan",
        arah: "masuk",
        nominal: 200000,
        tanggal: "2026-12-15",
        dicatat_pada: "2026-12-15T10:00:00.000Z",
      },
    ],
  });

  assert.equal(extractRentalFine(legacyPartialThenPaid).fineAmount, 50000);
  assert.equal(extractRentalFine(legacyPartialThenPaid).cleanCatatan, "telat 2 jam");
  assert.equal(getUntrackedLegacyDp(legacyPartialThenPaid), 100000);

  const dec = computeFinanceAnalytics({
    rentals: [legacyPartialThenPaid],
    expenses: [],
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  assert.equal(dec.uangMasukSewa, 300000); // 100.000 DP lama + 200.000 pelunasan baru (bebas double-counting)
  assert.equal(dec.dendaDibayar, 50000); // denda legacy pada transaksi selesai ikut terhitung
  assert.equal(dec.totalUntrackedLegacyDp, 100000);
  assert.equal(dec.totalLegacyFineUnrecorded, 50000);
  assert.equal(dec.legacyItems.length, 1);
});

test("F8: buildMonthlyFinanceSeries konsisten antar total bulan dan breakdown cabang", () => {
  const rA = makeRental({
    id: "r-a",
    branch_id: BRANCH_A.id,
    total_bayar: 400000,
    dp: 400000,
    status_pembayaran: "lunas",
    riwayat_pembayaran: [
      {
        id: "ev-a1",
        tipe: "pelunasan",
        arah: "masuk",
        nominal: 400000,
        tanggal: "2026-12-04",
        dicatat_pada: "2026-12-04T10:00:00.000Z",
      },
    ],
  });
  const rB = makeRental({
    id: "r-b",
    branch_id: BRANCH_B.id,
    total_bayar: 200000,
    dp: 200000,
    status_pembayaran: "lunas",
    status_sewa: "dibatalkan",
    riwayat_pembayaran: [
      {
        id: "ev-b1",
        tipe: "pelunasan",
        arah: "masuk",
        nominal: 200000,
        tanggal: "2026-12-02",
        dicatat_pada: "2026-12-02T10:00:00.000Z",
      },
      {
        id: "ev-b2",
        tipe: "potongan_pembatalan",
        arah: "non_kas",
        nominal: 50000,
        tanggal: "2026-12-03",
        dicatat_pada: "2026-12-03T10:00:00.000Z",
      },
      {
        id: "ev-b3",
        tipe: "refund_pembatalan",
        arah: "keluar",
        nominal: 150000,
        tanggal: "2026-12-03",
        dicatat_pada: "2026-12-03T10:00:00.000Z",
      },
    ],
  });
  const expA: ExpenseRecord = {
    id: "exp-a",
    branch_id: BRANCH_A.id,
    nominal: 75000,
    tanggal: "2026-12-05",
    keterangan: "Aksesoris: Kabel USB-C",
    created_at: "2026-12-05T10:00:00.000Z",
  };

  const series = buildMonthlyFinanceSeries({
    rentals: [rA, rB],
    expenses: [expA],
    branches: [BRANCH_A, BRANCH_B],
  });

  const dec = series.find((p) => p.monthKey === "2026-12");
  if (!dec) {
    assert.fail("Expected 2026-12 point in monthly finance series");
  }
  assert.equal(dec.income, 600000);
  assert.equal(dec.pengeluaran, 75000);
  assert.equal(dec.refund, 150000);
  assert.equal(dec.expense, 225000);
  assert.equal(dec.net, 375000);

  const sumBranchIncome = dec.branchBreakdown.reduce((s, b) => s + b.income, 0);
  const sumBranchExpense = dec.branchBreakdown.reduce((s, b) => s + b.expense, 0);
  assert.equal(sumBranchIncome, dec.income);
  assert.equal(sumBranchExpense, dec.expense);
});
