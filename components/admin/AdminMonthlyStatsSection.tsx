"use client";

import React, { useMemo, useState } from "react";
import { AdminDropdown } from "@/components/ui/AdminDropdown";
import { useClientMonthKey } from "@/lib/use-client-clock";
import {
  BarChartIcon,
  CalendarIcon,
  ReceiptIcon,
  SmartphoneIcon,
  SparklesIcon,
  StoreIcon,
  TrendingUpIcon,
  WalletIcon,
} from "@/components/ui/Icons";
import {
  Branch,
  ExpenseRecord,
  getRentalRecognizedIncome,
  RentalTransaction,
} from "@/lib/admin-types";
import {
  buildMonthlyFinanceSeries,
  computeFinanceAnalytics,
  MonthlyFinancePoint,
} from "@/lib/finance-analytics";
import { formatRupiah, getBranchDisplayName } from "@/lib/public-data";

interface AdminMonthlyStatsSectionProps {
  branches: Branch[];
  rentals: RentalTransaction[];
  expenses: ExpenseRecord[];
  /** Opsional: bila diisi (misal dari filter atas tab Keuangan), cakupan cabang mengikuti filter halaman */
  externalBranchId?: string;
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

function toMonthKey(dateStr?: string | null): string {
  if (!dateStr || dateStr.length < 7) return "";
  return dateStr.slice(0, 7); // YYYY-MM
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split("-");
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 1;
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthKey: string, short = false): string {
  if (!monthKey || !monthKey.includes("-")) return "-";
  const [yStr, mStr] = monthKey.split("-");
  const mIdx = (Number(mStr) || 1) - 1;
  const name = short
    ? MONTH_SHORT_ID[mIdx] || mStr
    : MONTH_NAMES_ID[mIdx] || mStr;
  return `${name} ${yStr}`;
}

function getRentalIncomeAmount(r: RentalTransaction): number {
  return getRentalRecognizedIncome(r);
}

function getRentalMonthKey(r: RentalTransaction): string {
  return toMonthKey(r.tanggal_pengambilan || r.created_at);
}

function getExpenseMonthKey(e: ExpenseRecord): string {
  return toMonthKey(e.tanggal || e.created_at);
}

function formatCompactRupiah(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${(abs / 1_000_000).toFixed(1)}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp${abs}`;
}

function calcDeltaPct(current: number, prev: number): number | null {
  if (prev === 0 && current === 0) return 0;
  if (prev === 0) return null; // baru ada di bulan ini
  return Math.round(((current - prev) / Math.abs(prev)) * 100);
}

export function AdminMonthlyStatsSection({
  branches,
  rentals,
  expenses,
  externalBranchId,
}: AdminMonthlyStatsSectionProps) {
  const currentMonthKey = useClientMonthKey();
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const effectiveBranchId = externalBranchId ?? selectedBranchId;

  // Build monthly finance series strictly from actual event dates (riwayat_pembayaran + expenses.tanggal)
  const monthlySeries = useMemo(
    () =>
      buildMonthlyFinanceSeries({
        rentals,
        expenses,
        branches,
        branchId: effectiveBranchId,
      }),
    [rentals, expenses, branches, effectiveBranchId]
  );

  const seriesByMonth = useMemo(() => {
    const map = new Map<string, MonthlyFinancePoint>();
    monthlySeries.forEach((pt) => map.set(pt.monthKey, pt));
    return map;
  }, [monthlySeries]);

  // Cross-period active receivables snapshot (never cut off by selected month)
  const activeSnapshot = useMemo(
    () =>
      computeFinanceAnalytics({
        rentals,
        expenses,
        branches,
        branchId: effectiveBranchId,
      }),
    [rentals, expenses, branches, effectiveBranchId]
  );

  // Build available month options (12 recent months + all event months from series)
  const monthOptions = useMemo(() => {
    const base = currentMonthKey || "2026-12";
    const set = new Set<string>();
    for (let i = 0; i < 12; i++) {
      set.add(shiftMonthKey(base, -i));
    }
    monthlySeries.forEach((pt) => {
      if (pt.monthKey) set.add(pt.monthKey);
    });
    if (selectedMonth) set.add(selectedMonth);

    return Array.from(set)
      .sort((a, b) => b.localeCompare(a))
      .map((k) => ({
        value: k,
        label: formatMonthLabel(k),
        sublabel: k === currentMonthKey ? "Bulan Ini" : undefined,
      }));
  }, [currentMonthKey, monthlySeries, selectedMonth]);

  const activeMonth = selectedMonth || currentMonthKey || "2026-12";
  const prevMonth = shiftMonthKey(activeMonth, -1);

  // Filter by branch for operational rental volume insights
  const scopedRentals = useMemo(
    () =>
      effectiveBranchId === "all"
        ? rentals
        : rentals.filter((r) => r.branch_id === effectiveBranchId),
    [rentals, effectiveBranchId]
  );

  const scopedExpenses = useMemo(
    () =>
      effectiveBranchId === "all"
        ? expenses
        : expenses.filter((e) => e.branch_id === effectiveBranchId),
    [expenses, effectiveBranchId]
  );

  // Helper to compute monthly summary (cashflow from actual payment/expense event dates!)
  const computeMonthStats = useMemo(() => {
    return (monthKey: string) => {
      const pt = seriesByMonth.get(monthKey);
      const income = pt?.income ?? 0;
      const uangMasukSewa = pt?.uangMasukSewa ?? 0;
      const dendaDibayar = pt?.dendaDibayar ?? 0;
      const pengeluaran = pt?.pengeluaran ?? 0;
      const refund = pt?.refund ?? 0;
      const expense = pt?.expense ?? 0;
      const netProfit = income - expense;
      const marginPct =
        income > 0 ? Math.round((netProfit / income) * 100) : 0;
      const diskon = pt?.diskon ?? 0;
      const dendaDitetapkan = pt?.dendaDitetapkan ?? 0;
      const potonganPembatalan = pt?.potonganPembatalan ?? 0;

      // Operational volume (unit & customer activity in month)
      const monthRentals = scopedRentals.filter(
        (r) => getRentalMonthKey(r) === monthKey
      );
      const validRentals = monthRentals.filter(
        (r) => r.status_sewa !== "dibatalkan"
      );
      const cancelledCount = monthRentals.length - validRentals.length;

      const monthExpenses = scopedExpenses.filter(
        (e) => getExpenseMonthKey(e) === monthKey
      );

      const avgRental =
        validRentals.length > 0
          ? Math.round(income / validRentals.length)
          : 0;

      const uniqueCustomers = new Set(
        validRentals.map((r) => r.customer_id || r.customers?.no_whatsapp)
      ).size;

      const completedCount = validRentals.filter(
        (r) => r.status_sewa === "selesai"
      ).length;
      const ongoingCount = validRentals.filter(
        (r) =>
          r.status_sewa === "sedang_disewa" || r.status_sewa === "terjadwal"
      ).length;

      return {
        monthKey,
        income,
        uangMasukSewa,
        dendaDibayar,
        pengeluaran,
        refund,
        expense,
        netProfit,
        marginPct,
        diskon,
        dendaDitetapkan,
        potonganPembatalan,
        eventCount: pt?.eventCount ?? 0,
        txCount: validRentals.length,
        cancelledCount,
        expenseCount: monthExpenses.length,
        avgRental,
        uniqueCustomers,
        pendingReceivable: activeSnapshot.totalPiutangSaatIni,
        completedCount,
        ongoingCount,
        validRentals,
        monthExpenses,
        branchBreakdownRaw: pt?.branchBreakdown ?? [],
      };
    };
  }, [seriesByMonth, scopedRentals, scopedExpenses, activeSnapshot.totalPiutangSaatIni]);

  const currentStats = useMemo(
    () => computeMonthStats(activeMonth),
    [computeMonthStats, activeMonth]
  );

  const prevStats = useMemo(
    () => computeMonthStats(prevMonth),
    [computeMonthStats, prevMonth]
  );

  const incomeDelta = calcDeltaPct(currentStats.income, prevStats.income);

  // 6-Month trend window: keep anchor stable on currentMonthKey if activeMonth is within last 6 months
  const trendMonths = useMemo(() => {
    const anchorBase = currentMonthKey || activeMonth;
    const sixAgoFromCurrent = shiftMonthKey(anchorBase, -5);
    const endMonth =
      activeMonth >= sixAgoFromCurrent && activeMonth <= anchorBase
        ? anchorBase
        : activeMonth;

    return Array.from({ length: 6 }, (_, idx) => {
      const mKey = shiftMonthKey(endMonth, idx - 5);
      return computeMonthStats(mKey);
    });
  }, [currentMonthKey, activeMonth, computeMonthStats]);

  const trendMaxValue = useMemo(() => {
    const maxVal = trendMonths.reduce(
      (acc, m) => Math.max(acc, m.income, m.expense),
      0
    );
    return maxVal > 0 ? maxVal : 1;
  }, [trendMonths]);

  // Branch breakdown for selected month — 100% consistent with event-based cashflow engine
  const branchBreakdown = useMemo(() => {
    const targetBranches =
      effectiveBranchId === "all"
        ? branches
        : branches.filter((b) => b.id === effectiveBranchId);

    const byBranchMap = new Map(
      currentStats.branchBreakdownRaw.map((b) => [b.branchId, b])
    );

    const rows = targetBranches.map((b) => {
      const stats = byBranchMap.get(b.id);
      const bIncome = stats?.income ?? 0;
      const bExpense = stats?.expense ?? 0;
      const bTxCount = rentals.filter(
        (r) =>
          r.branch_id === b.id &&
          r.status_sewa !== "dibatalkan" &&
          getRentalMonthKey(r) === activeMonth
      ).length;

      return {
        id: b.id,
        kota: b.kota,
        namaCabang: getBranchDisplayName(b),
        txCount: bTxCount,
        income: bIncome,
        expense: bExpense,
        net: bIncome - bExpense,
      };
    });

    rows.sort((a, b) => b.income - a.income);
    return rows;
  }, [branches, rentals, currentStats.branchBreakdownRaw, activeMonth, effectiveBranchId]);

  // Top rented iPhone units & popular duration variants in selected month
  const { topUnits, topVariants } = useMemo(() => {
    const unitMap = new Map<
      string,
      { name: string; count: number; revenue: number }
    >();
    const variantMap = new Map<string, { name: string; count: number }>();

    currentStats.validRentals.forEach((r) => {
      const uName = (
        r.iphones?.tipe ||
        r.iphones?.nama_unit ||
        "Unit iPhone"
      ).trim();
      const prevU = unitMap.get(uName) || { name: uName, count: 0, revenue: 0 };
      prevU.count += 1;
      prevU.revenue += getRentalIncomeAmount(r);
      unitMap.set(uName, prevU);

      const vName = (r.price_variants?.nama_varian || "Harian").trim();
      const prevV = variantMap.get(vName) || { name: vName, count: 0 };
      prevV.count += 1;
      variantMap.set(vName, prevV);
    });

    return {
      topUnits: Array.from(unitMap.values())
        .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
        .slice(0, 5),
      topVariants: Array.from(variantMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 4),
    };
  }, [currentStats.validRentals]);

  const topBranch = branchBreakdown[0] || null;
  const topUnit = topUnits[0] || null;
  const topVariant = topVariants[0] || null;
  const totalBranchIncome =
    branchBreakdown.reduce((sum, b) => sum + b.income, 0) || 1;

  return (
    <section className="space-y-5">
      {/* Section Header & Month Controls */}
      <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
            <BarChartIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[20px] font-bold text-[#1D1D1F] leading-tight truncate">
              Statistik &amp; Insight Bulanan
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Branch Scope Dropdown (tampil mandiri saat tidak dikontrol filter atas halaman) */}
          {externalBranchId === undefined && (
            <AdminDropdown
              variant="pill"
              align="right"
              value={selectedBranchId}
              onChange={setSelectedBranchId}
              icon={<StoreIcon className="h-3.5 w-3.5" />}
              className="admin-pill-white [&>button]:bg-white"
              options={[
                { value: "all", label: "Semua Cabang" },
                ...branches.map((b) => ({
                  value: b.id,
                  label: b.kota,
                })),
              ]}
              placeholder="Cabang"
            />
          )}

          {/* Month Stepper + Dropdown */}
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedMonth(shiftMonthKey(activeMonth, -1))}
              aria-label="Bulan sebelumnya"
              title="Bulan sebelumnya"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#D2D2D7]/70 hover:border-[#0071E3]/50 text-[16px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] shadow-2xs transition-all cursor-pointer"
            >
              ‹
            </button>

            <AdminDropdown
              variant="pill"
              align="right"
              value={activeMonth}
              onChange={setSelectedMonth}
              icon={<CalendarIcon className="h-3.5 w-3.5" />}
              className="admin-pill-white [&>button]:bg-white"
              options={monthOptions}
              placeholder="Pilih Bulan"
            />

            <button
              type="button"
              onClick={() => setSelectedMonth(shiftMonthKey(activeMonth, 1))}
              aria-label="Bulan berikutnya"
              title="Bulan berikutnya"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#D2D2D7]/70 hover:border-[#0071E3]/50 text-[16px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] shadow-2xs transition-all cursor-pointer"
            >
              ›
            </button>
          </div>

          {currentMonthKey && activeMonth !== currentMonthKey && (
            <button
              type="button"
              onClick={() => setSelectedMonth(currentMonthKey)}
              className="inline-flex h-10 items-center rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-4 text-[12px] font-semibold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
            >
              Bulan Ini
            </button>
          )}
        </div>
      </div>

      {/* 4 Monthly KPI Cards (2x2 on Mobile, 4-Column on Desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {/* 1. Pendapatan Bulan Terpilih */}
        <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5 flex flex-col justify-between space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] sm:text-[11.5px] font-bold uppercase tracking-wider text-[#0071E3] leading-tight">
              Pendapatan {formatMonthLabel(activeMonth, true)}
            </span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
              <TrendingUpIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <div>
            <p className="text-[16px] sm:text-2xl font-bold text-[#0071E3] truncate">
              {formatRupiah(currentStats.income)}
            </p>
          </div>
        </div>

        {/* 2. Pengeluaran Bulan Terpilih */}
        <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5 flex flex-col justify-between space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] sm:text-[11.5px] font-bold uppercase tracking-wider text-red-600 leading-tight">
              Pengeluaran {formatMonthLabel(activeMonth, true)}
            </span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
              <WalletIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <div>
            <p className="text-[16px] sm:text-2xl font-bold text-red-600 truncate">
              {formatRupiah(currentStats.expense)}
            </p>
          </div>
        </div>

        {/* 3. Laba Bersih Bulan Terpilih */}
        <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5 flex flex-col justify-between space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] sm:text-[11.5px] font-bold uppercase tracking-wider text-[#1D1D1F] leading-tight">
              Laba Bersih {formatMonthLabel(activeMonth, true)}
            </span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <CalendarIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <div>
            <p
              className={`text-[16px] sm:text-2xl font-bold truncate ${
                currentStats.netProfit < 0
                  ? "text-red-600"
                  : "text-emerald-700"
              }`}
            >
              {formatRupiah(currentStats.netProfit)}
            </p>
          </div>
        </div>

        {/* 4. Volume & Rata-rata Sewa */}
        <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5 flex flex-col justify-between space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] sm:text-[11.5px] font-bold uppercase tracking-wider text-[#0071E3] leading-tight">
              Transaksi {formatMonthLabel(activeMonth, true)}
            </span>
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
              <ReceiptIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-1 sm:gap-1.5">
              <span className="text-xl sm:text-2xl font-bold text-[#1D1D1F]">
                {currentStats.txCount}
              </span>
              <span className="text-[10.5px] sm:text-[12.5px] text-[#86868B]">
                sewa • {currentStats.uniqueCustomers} penyewa
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive 6-Month Trend Chart + Monthly Auto Insight */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: 6-Month Pemasukan vs Pengeluaran Bar Chart */}
        <div className="lg:col-span-8 apple-card rounded-3xl bg-white p-6 flex flex-col justify-between space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15.5px] font-bold text-[#1D1D1F]">
                Tren Pemasukan &amp; Pengeluaran (6 Bulan)
              </h3>
              <p className="text-[11.5px] text-[#86868B]">
                Klik batang bulan mana saja untuk melihat detail statistik bulan
                tersebut
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#0071E3]">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0071E3]" />
                Pemasukan
              </span>
              <span className="inline-flex items-center gap-1.5 text-red-600">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-400" />
                Pengeluaran
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end pt-3">
            {trendMonths.map((m) => {
              const isSelected = m.monthKey === activeMonth;
              const incHeightPct =
                m.income > 0
                  ? Math.max(8, Math.round((m.income / trendMaxValue) * 100))
                  : 0;
              const expHeightPct =
                m.expense > 0
                  ? Math.max(8, Math.round((m.expense / trendMaxValue) * 100))
                  : 0;

              return (
                <button
                  key={m.monthKey}
                  type="button"
                  onClick={() => setSelectedMonth(m.monthKey)}
                  title={`${formatMonthLabel(m.monthKey)}\nPemasukan: ${formatRupiah(
                    m.income
                  )}\nPengeluaran: ${formatRupiah(
                    m.expense
                  )}\nTransaksi: ${m.txCount}`}
                  className={`group flex flex-col items-center rounded-2xl p-2 transition-all cursor-pointer ${
                    isSelected
                      ? "monthly-bar-selected bg-[#E8F2FF]/70 ring-1 ring-[#0071E3]/40"
                      : "hover:bg-[#F5F5F7]"
                  }`}
                >
                  {/* Value micro-label on top */}
                  <span
                    className={`mb-2 text-[10px] font-bold truncate max-w-full ${
                      isSelected ? "text-[#0071E3]" : "text-[#6E6E73]"
                    }`}
                  >
                    {m.income > 0 ? formatCompactRupiah(m.income) : "Rp0"}
                  </span>

                  {/* Dual vertical bars */}
                  <div className="flex h-36 w-full items-end justify-center gap-1.5 px-1">
                    <div className="flex h-full w-4 sm:w-5 items-end">
                      <div
                        className={`w-full rounded-t-lg transition-all duration-500 ${
                          isSelected
                            ? "bg-[#0071E3] shadow-xs shadow-[#0071E3]/30"
                            : "bg-[#0071E3]/65 group-hover:bg-[#0071E3]"
                        }`}
                        style={{
                          height:
                            incHeightPct > 0 ? `${incHeightPct}%` : "4px",
                          opacity: incHeightPct > 0 ? 1 : 0.2,
                        }}
                      />
                    </div>
                    <div className="flex h-full w-4 sm:w-5 items-end">
                      <div
                        className={`w-full rounded-t-lg transition-all duration-500 ${
                          isSelected
                            ? "bg-red-500"
                            : "bg-red-400/70 group-hover:bg-red-500"
                        }`}
                        style={{
                          height:
                            expHeightPct > 0 ? `${expHeightPct}%` : "4px",
                          opacity: expHeightPct > 0 ? 1 : 0.2,
                        }}
                      />
                    </div>
                  </div>

                  {/* Month label */}
                  <span
                    className={`mt-2.5 text-[11px] font-bold ${
                      isSelected ? "text-[#0071E3]" : "text-[#1D1D1F]"
                    }`}
                  >
                    {formatMonthLabel(m.monthKey, true).split(" ")[0]}
                  </span>
                  <span className="text-[9.5px] text-[#86868B]">
                    {m.txCount} sewa
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Auto Monthly Executive Insight Card */}
        <div className="lg:col-span-4 rounded-3xl apple-deep-blue-banner p-6 text-white shadow-md flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[16px] font-bold uppercase tracking-widest text-sky-300">
              <SparklesIcon className="h-3.5 w-3.5" />
              <span>Insight {formatMonthLabel(activeMonth)}</span>
            </div>

            {currentStats.txCount === 0 && currentStats.expenseCount === 0 ? (
              <p className="text-[13.5px] leading-relaxed text-white/85">
                Belum ada transaksi sewa maupun pengeluaran tercatat pada{" "}
                <strong className="text-white">
                  {formatMonthLabel(activeMonth)}
                </strong>
                . Pilih bulan lain pada grafik di samping atau tambahkan
                transaksi baru untuk mulai melihat analisis.
              </p>
            ) : (
              <div className="space-y-2.5 text-[13px] leading-relaxed text-white/90">
                <p>
                  Pada{" "}
                  <strong className="text-white">
                    {formatMonthLabel(activeMonth)}
                  </strong>
                  , total pemasukan mencapai{" "}
                  <strong className="text-sky-300">
                    {formatRupiah(currentStats.income)}
                  </strong>{" "}
                  dari{" "}
                  <strong className="text-white">
                    {currentStats.txCount} transaksi
                  </strong>{" "}
                  dengan laba bersih{" "}
                  <strong className="text-white">
                    {formatRupiah(currentStats.netProfit)}
                  </strong>{" "}
                  (margin {currentStats.marginPct}%).
                </p>

                {incomeDelta !== null && prevStats.income > 0 && (
                  <p>
                    Dibandingkan{" "}
                    <strong className="text-white">
                      {formatMonthLabel(prevMonth)}
                    </strong>
                    , omset{" "}
                    <strong className="text-sky-300">
                      {incomeDelta > 0
                        ? `naik ${incomeDelta}%`
                        : incomeDelta < 0
                        ? `turun ${Math.abs(incomeDelta)}%`
                        : "stabil (0%)"}
                    </strong>
                    .
                  </p>
                )}

                {topBranch && topBranch.income > 0 && (
                  <p>
                    Kontributor terbesar adalah cabang{" "}
                    <strong className="text-white">{topBranch.kota}</strong> (
                    {formatRupiah(topBranch.income)} • {topBranch.txCount} sewa)
                    {topUnit ? (
                      <>
                        , dengan seri terlaris{" "}
                        <strong className="text-sky-300">{topUnit.name}</strong>{" "}
                        ({topUnit.count}x disewa).
                      </>
                    ) : (
                      "."
                    )}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-white/15 grid grid-cols-2 gap-3 text-[11px]">
            <div className="rounded-2xl bg-white/10 p-3">
              <p className="text-white/65 uppercase font-bold text-[12px]">
                Selesai / Berjalan
              </p>
              <p className="mt-1 text-[18px] font-bold text-white">
                {currentStats.completedCount} / {currentStats.ongoingCount}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <p className="text-white/65 uppercase font-bold text-[12px]">
                Piutang Aktif
              </p>
              <p className="mt-1 text-[18px] font-bold text-sky-300">
                {formatCompactRupiah(currentStats.pendingReceivable)}
              </p>
            </div>
          </div>
          {(currentStats.diskon !== 0 ||
            currentStats.dendaDitetapkan !== 0 ||
            currentStats.potonganPembatalan > 0) && (
            <div className="pt-2 border-t border-white/15 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/80">
              {currentStats.diskon !== 0 && (
                <span>Diskon: {formatRupiah(currentStats.diskon)}</span>
              )}
              {currentStats.dendaDitetapkan !== 0 && (
                <span>
                  Denda Ditetapkan: {formatRupiah(currentStats.dendaDitetapkan)}
                </span>
              )}
              {currentStats.potonganPembatalan > 0 && (
                <span>
                  Potongan Batal: {formatRupiah(currentStats.potonganPembatalan)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom 2-Column Detail Breakdown: Per Cabang & Unit Terlaris */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Performa Per Cabang Bulan Terpilih */}
        <div className="apple-card rounded-3xl bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F5F5F7]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
                <StoreIcon className="h-4.5 w-4.5" />
              </span>
              <div>
                <h3 className="text-[14.5px] font-bold text-[#1D1D1F]">
                  Performa Cabang - {formatMonthLabel(activeMonth, true)}
                </h3>
              </div>
            </div>
          </div>

          {branchBreakdown.length === 0 ? (
            <p className="py-8 text-center text-[12.5px] text-[#86868B]">
              Belum ada data cabang.
            </p>
          ) : (
            <div className="space-y-3.5">
              {branchBreakdown.map((b, idx) => {
                const sharePct =
                  b.income > 0
                    ? Math.round((b.income / totalBranchIncome) * 100)
                    : 0;
                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[10px] font-bold text-[#0071E3]">
                          {idx + 1}
                        </span>
                        <span className="font-bold text-[#1D1D1F] truncate">
                          {b.kota}
                        </span>
                        <span className="text-[11px] text-[#86868B] shrink-0">
                          ({b.txCount} sewa)
                        </span>
                      </div>
                      <span className="font-bold text-[#0071E3] shrink-0">
                        {formatRupiah(b.income)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F5F5F7] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          idx === 0 ? "bg-[#0071E3]" : "bg-[#0071E3]/55"
                        }`}
                        style={{
                          width: b.income > 0 ? `${Math.max(5, sharePct)}%` : "0%",
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] text-[#86868B]">
                      <span>Kontribusi {sharePct}%</span>
                      <span>
                        Pengeluaran:{" "}
                        <span className="font-semibold text-red-600">
                          {formatRupiah(b.expense)}
                        </span>{" "}
                        • Bersih:{" "}
                        <span className="font-semibold text-[#1D1D1F]">
                          {formatRupiah(b.net)}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Unit & Paket Terlaris Bulan Terpilih */}
        <div className="apple-card rounded-3xl bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F5F5F7]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
                <SmartphoneIcon className="h-4.5 w-4.5" />
              </span>
              <div>
                <h3 className="text-[14.5px] font-bold text-[#1D1D1F]">
                  Unit &amp; Paket Terlaris - {formatMonthLabel(activeMonth, true)}
                </h3>
              </div>
            </div>
            {topVariant && (
              <span className="rounded-full bg-[#E8F2FF] px-3 py-1 text-[10.5px] font-bold text-[#0071E3]">
                Favorit: {topVariant.name}
              </span>
            )}
          </div>

          {topUnits.length === 0 ? (
            <p className="py-8 text-center text-[12.5px] text-[#86868B]">
              Belum ada unit yang disewa pada {formatMonthLabel(activeMonth)}.
            </p>
          ) : (
            <div className="space-y-3">
              {topUnits.map((u, idx) => {
                const maxCount = topUnits[0]?.count || 1;
                const widthPct = Math.max(
                  10,
                  Math.round((u.count / maxCount) * 100)
                );
                return (
                  <div key={u.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-bold text-[#1D1D1F] truncate">
                        {idx + 1}. {u.name}
                      </span>
                      <span className="shrink-0 text-[11.5px] font-bold text-[#0071E3]">
                        {u.count}x{" "}
                        <span className="font-medium text-[#86868B]">
                          • {formatRupiah(u.revenue)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F5F5F7] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          idx === 0 ? "bg-[#0071E3]" : "bg-[#0071E3]/55"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              {topVariants.length > 0 && (
                <div className="pt-3 border-t border-[#F5F5F7] flex flex-wrap items-center gap-2">
                  <span className="text-[10.5px] font-bold uppercase text-[#86868B]">
                    Durasi Sewa:
                  </span>
                  {topVariants.map((v) => (
                    <span
                      key={v.name}
                      className="rounded-full bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F]"
                    >
                      {v.name}{" "}
                      <span className="text-[#0071E3] font-bold">
                        ({v.count})
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
