"use client";

import React, { useMemo, useState } from "react";
import { CustomerSurveyRecord } from "@/lib/admin-types";
import { AdminDropdown } from "@/components/ui/AdminDropdown";
import { useClientMonthKey } from "@/lib/use-client-clock";
import { exportSurveysToExcel } from "@/lib/excel-export";
import {
  BarChartIcon,
  BriefcaseIcon,
  CalendarIcon,
  FileSpreadsheetIcon,
  MapPinIcon,
  SparklesIcon,
  StarIcon,
  TargetIcon,
  UserIcon,
} from "@/components/ui/Icons";

interface AdminSurveyStatsViewProps {
  surveys: CustomerSurveyRecord[];
  onBack: () => void;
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

function formatSurveyMonth(monthKey: string, short = false): string {
  if (!monthKey || !monthKey.includes("-")) return monthKey;
  const [y, m] = monthKey.split("-");
  const idx = (Number(m) || 1) - 1;
  const label = short ? MONTH_SHORT_ID[idx] || m : MONTH_NAMES_ID[idx] || m;
  return `${label} ${y}`;
}

function shiftSurveyMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y || 2026, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

interface StatBucket {
  label: string;
  count: number;
  pct: number;
}

function buildDistribution(
  surveys: CustomerSurveyRecord[],
  getter: (s: CustomerSurveyRecord) => string | null | undefined
): StatBucket[] {
  const map = new Map<string, number>();
  surveys.forEach((s) => {
    const raw = (getter(s) || "Tidak Diisi").trim() || "Tidak Diisi";
    map.set(raw, (map.get(raw) || 0) + 1);
  });
  const total = surveys.length || 1;
  return Array.from(map.entries())
    .map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / total) * 100),
    }))
    .sort((a, b) => b.count - a.count);
}

export function AdminSurveyStatsView({
  surveys,
  onBack,
}: AdminSurveyStatsViewProps) {
  const currentMonthKey = useClientMonthKey();
  const [selectedMonth, setSelectedMonth] = useState<string>("all");

  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    const base = currentMonthKey || "2026-12";
    for (let i = 0; i < 6; i++) {
      set.add(shiftSurveyMonth(base, -i));
    }
    surveys.forEach((s) => {
      if (s.created_at && s.created_at.length >= 7) {
        set.add(s.created_at.slice(0, 7));
      }
    });
    return [
      { value: "all", label: "Semua Bulan" },
      ...Array.from(set)
        .sort((a, b) => b.localeCompare(a))
        .map((k) => ({
          value: k,
          label: formatSurveyMonth(k),
          sublabel: k === currentMonthKey ? "Bulan Ini" : undefined,
        })),
    ];
  }, [surveys, currentMonthKey]);

  const filteredSurveys = useMemo(() => {
    if (selectedMonth === "all") return surveys;
    return surveys.filter((s) => (s.created_at || "").startsWith(selectedMonth));
  }, [surveys, selectedMonth]);

  // Monthly respondent count for last 6 months
  const monthlyTrend = useMemo(() => {
    const base = currentMonthKey || "2026-12";
    const items = Array.from({ length: 6 }, (_, i) => {
      const mKey = shiftSurveyMonth(base, i - 5);
      const count = surveys.filter((s) =>
        (s.created_at || "").startsWith(mKey)
      ).length;
      return { monthKey: mKey, count };
    });
    const maxCount = Math.max(1, ...items.map((x) => x.count));
    return { items, maxCount };
  }, [surveys, currentMonthKey]);

  const stats = useMemo(() => {
    const usia = buildDistribution(filteredSurveys, (s) => s.rentang_usia);
    const gender = buildDistribution(filteredSurveys, (s) => s.jenis_kelamin);
    const pekerjaan = buildDistribution(filteredSurveys, (s) => s.pekerjaan);
    const domisili = buildDistribution(filteredSurveys, (s) => s.domisili);
    const pengalaman = buildDistribution(
      filteredSurveys,
      (s) => s.pengalaman_sewa
    );
    const tujuan = buildDistribution(
      filteredSurveys,
      (s) => s.tujuan_penyewaan
    );

    const firstTimeCount = filteredSurveys.filter((s) => {
      const val = (s.pengalaman_sewa || "").toLowerCase();
      return val.includes("pertama") || val.includes("belum");
    }).length;
    const firstTimePct =
      filteredSurveys.length > 0
        ? Math.round((firstTimeCount / filteredSurveys.length) * 100)
        : 0;

    const notes = filteredSurveys
      .filter((s) => s.tujuan_lainnya && s.tujuan_lainnya.trim())
      .slice(0, 8);

    return {
      usia,
      gender,
      pekerjaan,
      domisili,
      pengalaman,
      tujuan,
      firstTimeCount,
      firstTimePct,
      topPekerjaan: pekerjaan[0] || null,
      topDomisili: domisili[0] || null,
      topTujuan: tujuan[0] || null,
      topUsia: usia[0] || null,
      notes,
    };
  }, [filteredSurveys]);

  const charts: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    data: StatBucket[];
  }> = [
    {
      title: "Tujuan Penyewaan Utama",
      subtitle: "Alasan utama pengunjung menyewa di Sewa iPhone",
      icon: <TargetIcon className="h-4.5 w-4.5" />,
      data: stats.tujuan,
    },
    {
      title: "Sebaran Domisili Pengunjung",
      subtitle: "Wilayah asal calon penyewa di Aceh & sekitarnya",
      icon: <MapPinIcon className="h-4.5 w-4.5" />,
      data: stats.domisili,
    },
    {
      title: "Latar Belakang / Pekerjaan",
      subtitle: "Segmen profesi yang paling aktif menghubungi admin",
      icon: <BriefcaseIcon className="h-4.5 w-4.5" />,
      data: stats.pekerjaan,
    },
    {
      title: "Distribusi Rentang Usia",
      subtitle: "Kelompok umur pengunjung Live Chat",
      icon: <UserIcon className="h-4.5 w-4.5" />,
      data: stats.usia,
    },
    {
      title: "Pengalaman Sewa Sebelumnya",
      subtitle: "Perbandingan pelanggan baru vs pernah menyewa",
      icon: <StarIcon className="h-4.5 w-4.5" />,
      data: stats.pengalaman,
    },
    {
      title: "Komposisi Jenis Kelamin",
      subtitle: "Demografi gender responden survei",
      icon: <BarChartIcon className="h-4.5 w-4.5" />,
      data: stats.gender,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#E8F2FF] border border-[#D2D2D7]/70 px-3.5 py-1.5 text-[12px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            <span>←</span>
            <span>Kembali ke Live Chat</span>
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
            Statistik &amp; Insight Survei Pengunjung
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
          <AdminDropdown
            variant="pill"
            align="right"
            value={selectedMonth}
            onChange={setSelectedMonth}
            icon={<CalendarIcon className="h-3.5 w-3.5" />}
            className="admin-pill-white [&>button]:bg-white"
            options={monthOptions}
            placeholder="Filter Bulan"
          />
          <span className="inline-flex h-10 items-center gap-2 rounded-full bg-[#E8F2FF] px-4 text-[12px] font-bold text-[#0071E3]">
            <BarChartIcon className="h-4 w-4" />
            <span>{filteredSurveys.length} Responden</span>
          </span>
          <button
            type="button"
            disabled={filteredSurveys.length === 0}
            onClick={() => {
              const periodLabel =
                selectedMonth === "all"
                  ? "Semua Bulan"
                  : formatSurveyMonth(selectedMonth);
              exportSurveysToExcel({
                surveys: filteredSurveys,
                periodLabel,
              });
            }}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-45 disabled:cursor-not-allowed px-4 text-[12px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
          >
            <FileSpreadsheetIcon className="h-3.5 w-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Tren Responden Survei Per Bulan (6 Bulan Terakhir) */}
      <div className="apple-card rounded-3xl bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-[#0071E3]" />
            <h2 className="text-[14px] font-bold text-[#1D1D1F]">
              Responden Survei Per Bulan
            </h2>
          </div>
          {selectedMonth !== "all" && (
            <button
              type="button"
              onClick={() => setSelectedMonth("all")}
              className="text-[11.5px] font-semibold text-[#0071E3] hover:underline cursor-pointer"
            >
              Tampilkan Semua Bulan
            </button>
          )}
        </div>
        <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end pt-1">
          {monthlyTrend.items.map((item) => {
            const active = selectedMonth === item.monthKey;
            const barPct =
              item.count > 0
                ? Math.max(14, Math.round((item.count / monthlyTrend.maxCount) * 100))
                : 0;
            return (
              <button
                key={item.monthKey}
                type="button"
                onClick={() =>
                  setSelectedMonth((prev) =>
                    prev === item.monthKey ? "all" : item.monthKey
                  )
                }
                className={`flex flex-col items-center rounded-2xl p-2 transition-all cursor-pointer ${
                  active
                    ? "monthly-bar-selected bg-[#E8F2FF] ring-1 ring-[#0071E3]/40"
                    : "hover:bg-[#F5F5F7]"
                }`}
              >
                <span className="text-[11px] font-bold text-[#0071E3]">
                  {item.count}
                </span>
                <div className="mt-1.5 flex h-16 w-full items-end justify-center">
                  <div
                    className={`w-6 sm:w-8 rounded-t-lg transition-all duration-500 ${
                      active ? "bg-[#0071E3]" : "bg-[#0071E3]/55"
                    }`}
                    style={{
                      height: barPct > 0 ? `${barPct}%` : "4px",
                      opacity: barPct > 0 ? 1 : 0.2,
                    }}
                  />
                </div>
                <span className="mt-1.5 text-[10.5px] font-semibold text-[#1D1D1F]">
                  {formatSurveyMonth(item.monthKey, true).split(" ")[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredSurveys.length === 0 ? (
        <div className="apple-card rounded-3xl bg-white p-12 text-center space-y-2">
          <p className="text-[15px] font-bold text-[#1D1D1F]">
            {selectedMonth === "all"
              ? "Belum Ada Data Survei Pengunjung"
              : `Belum Ada Data Survei pada ${formatSurveyMonth(selectedMonth)}`}
          </p>
          <p className="text-[12.5px] text-[#86868B]">
            {selectedMonth === "all"
              ? "Statistik dan insight akan otomatis terbentuk setelah pengunjung mengisi survei sebelum memulai Live Chat."
              : "Pilih bulan lain atau klik Tampilkan Semua Bulan untuk melihat keseluruhan data survei."}
          </p>
        </div>
      ) : (
        <>
          {/* 4 KPI Highlight Cards (2x2 on Mobile, 4-Column on Desktop) */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[12px] font-bold uppercase text-[#0071E3]">
                <span className="leading-tight">TOTAL RESPONDEN</span>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <BarChartIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
              </div>
              <p className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                {filteredSurveys.length}
              </p>
              <p className="mt-1 text-[10px] sm:text-[11px] text-[#86868B]">
                {stats.firstTimePct}% penyewa pertama kali
              </p>
            </div>

            <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[12px] font-bold uppercase text-[#0071E3]">
                <span className="leading-tight">DOMISILI TERBANYAK</span>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <MapPinIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
              </div>
              <p className="mt-2.5 sm:mt-3 text-[15px] sm:text-xl font-bold text-[#1D1D1F] truncate">
                {stats.topDomisili?.label || "-"}
              </p>
              <p className="mt-1 text-[10px] sm:text-[11px] text-[#0071E3] font-semibold">
                {stats.topDomisili
                  ? `${stats.topDomisili.count} responden (${stats.topDomisili.pct}%)`
                  : "-"}
              </p>
            </div>

            <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[12px] font-bold uppercase text-[#0071E3]">
                <span className="leading-tight">SEGMEN UTAMA</span>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <BriefcaseIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
              </div>
              <p className="mt-2.5 sm:mt-3 text-[15px] sm:text-xl font-bold text-[#1D1D1F] truncate">
                {stats.topPekerjaan?.label || "-"}
              </p>
              <p className="mt-1 text-[10px] sm:text-[11px] text-[#0071E3] font-semibold">
                {stats.topPekerjaan
                  ? `${stats.topPekerjaan.count} responden (${stats.topPekerjaan.pct}%)`
                  : "-"}
              </p>
            </div>

            <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[12px] font-bold uppercase text-[#0071E3]">
                <span className="leading-tight">TUJUAN TERPOPULER</span>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <TargetIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
              </div>
              <p className="mt-2.5 sm:mt-3 text-[15px] sm:text-xl font-bold text-[#1D1D1F] truncate">
                {stats.topTujuan?.label || "-"}
              </p>
              <p className="mt-1 text-[10px] sm:text-[11px] text-[#0071E3] font-semibold">
                {stats.topTujuan
                  ? `${stats.topTujuan.count} responden (${stats.topTujuan.pct}%)`
                  : "-"}
              </p>
            </div>
          </div>

          {/* Executive Insight Banner */}
          <div className="rounded-3xl apple-deep-blue-banner p-6 text-white shadow-md space-y-2.5">
            <div className="inline-flex items-center gap-2.5 rounded-full bg-white/10 px-3 py-1 text-[14px] font-bold uppercase tracking-widest text-sky-300">
              <SparklesIcon className="h-3.5 w-3.5" />
              <p className="text-[18px] font-bold uppercase tracking-widest text-sky-300">
                RINGKASAN INSIGHT OTOMATIS
              </p>
            </div>
            <p className="text-[14px] leading-relaxed text-white/90">
              Mayoritas calon penyewa berasal dari{" "}
              <strong className="text-white">
                {stats.topDomisili?.label || "Aceh"} ({stats.topDomisili?.pct || 0}%)
              </strong>{" "}
              dengan segmen terbesar{" "}
              <strong className="text-white">
                {stats.topPekerjaan?.label || "-"} ({stats.topPekerjaan?.pct || 0}%)
              </strong>{" "}
              pada rentang usia{" "}
              <strong className="text-white">
                {stats.topUsia?.label || "-"}
              </strong>
              . Kebutuhan penyewaan paling tinggi adalah untuk{" "}
              <strong className="text-sky-300">
                {stats.topTujuan?.label || "-"} ({stats.topTujuan?.pct || 0}%)
              </strong>
              , dengan{" "}
              <strong className="text-white">{stats.firstTimePct}%</strong> di
              antaranya merupakan penyewa pertama kali.
            </p>
          </div>

          {/* 6 Distribution Charts */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {charts.map((chart) => (
              <div
                key={chart.title}
                className="apple-card rounded-3xl bg-white p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#F5F5F7]">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
                      {chart.icon}
                    </span>
                    <div>
                      <h3 className="text-[14.5px] font-bold text-[#1D1D1F]">
                        {chart.title}
                      </h3>
                      <p className="text-[11px] text-[#86868B]">
                        {chart.subtitle}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {chart.data.map((bucket, idx) => (
                    <div key={bucket.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-semibold text-[#1D1D1F] truncate pr-3">
                          {bucket.label}
                        </span>
                        <span className="shrink-0 font-bold text-[#0071E3]">
                          {bucket.count}{" "}
                          <span className="font-medium text-[#86868B]">
                            ({bucket.pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#F5F5F7] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            idx === 0 ? "bg-[#0071E3]" : "bg-[#0071E3]/55"
                          }`}
                          style={{ width: `${Math.max(4, bucket.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Recent Custom Notes from Visitors */}
          {stats.notes.length > 0 && (
            <div className="apple-card rounded-3xl bg-white p-6 space-y-3">
              <h3 className="text-[15px] font-bold text-[#1D1D1F]">
                Catatan &amp; Minat Khusus Pengunjung Terbaru
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {stats.notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-2xl bg-[#F5F5F7] p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#0071E3]">
                        {n.pekerjaan} • {n.domisili}
                      </span>
                      <span className="text-[#86868B]">{n.tujuan_penyewaan}</span>
                    </div>
                    <p className="text-[12.5px] text-[#1D1D1F]">
                      &ldquo;{n.tujuan_lainnya}&rdquo;
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
