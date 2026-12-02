"use client";

import React, { useMemo } from "react";
import { CustomerSurveyRecord } from "@/lib/admin-types";
import {
  BarChartIcon,
  BriefcaseIcon,
  MapPinIcon,
  StarIcon,
  TargetIcon,
  UserIcon,
} from "@/components/ui/Icons";

interface AdminSurveyStatsViewProps {
  surveys: CustomerSurveyRecord[];
  onBack: () => void;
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
  const stats = useMemo(() => {
    const usia = buildDistribution(surveys, (s) => s.rentang_usia);
    const gender = buildDistribution(surveys, (s) => s.jenis_kelamin);
    const pekerjaan = buildDistribution(surveys, (s) => s.pekerjaan);
    const domisili = buildDistribution(surveys, (s) => s.domisili);
    const pengalaman = buildDistribution(surveys, (s) => s.pengalaman_sewa);
    const tujuan = buildDistribution(surveys, (s) => s.tujuan_penyewaan);

    const firstTimeCount = surveys.filter((s) =>
      (s.pengalaman_sewa || "").toLowerCase().includes("belum")
    ).length;
    const firstTimePct =
      surveys.length > 0 ? Math.round((firstTimeCount / surveys.length) * 100) : 0;

    const notes = surveys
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
  }, [surveys]);

  const charts: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    data: StatBucket[];
  }> = [
    {
      title: "Tujuan Penyewaan Utama",
      subtitle: "Alasan utama pengunjung menyewa iPhone di iRent",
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
      subtitle: "Segmen profesi yang paling aktif menghubungi concierge",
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
          <p className="mt-1 text-[12.5px] text-[#86868B]">
            Analisis profil, domisili, dan kebutuhan calon penyewa dari form survei pra-chat
          </p>
        </div>

        <span className="self-start sm:self-center inline-flex items-center gap-2 rounded-full bg-[#E8F2FF] px-4 py-2 text-[12px] font-bold text-[#0071E3]">
          <BarChartIcon className="h-4 w-4" />
          <span>{surveys.length} Total Responden</span>
        </span>
      </div>

      {surveys.length === 0 ? (
        <div className="apple-card rounded-3xl bg-white p-12 text-center space-y-2">
          <p className="text-[15px] font-bold text-[#1D1D1F]">
            Belum Ada Data Survei Pengunjung
          </p>
          <p className="text-[12.5px] text-[#86868B]">
            Statistik dan insight akan otomatis terbentuk setelah pengunjung mengisi survei sebelum memulai Live Chat.
          </p>
        </div>
      ) : (
        <>
          {/* 4 KPI Highlight Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="apple-card rounded-3xl bg-white p-5">
              <div className="flex items-center justify-between text-[12px] font-bold uppercase text-[#0071E3]">
                <span>TOTAL RESPONDEN</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <BarChartIcon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold text-[#1D1D1F]">
                {surveys.length}
              </p>
              <p className="mt-1 text-[11px] text-[#86868B]">
                {stats.firstTimePct}% penyewa pertama kali
              </p>
            </div>

            <div className="apple-card rounded-3xl bg-white p-5">
              <div className="flex items-center justify-between text-[12px] font-bold uppercase text-[#0071E3]">
                <span>DOMISILI TERBANYAK</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <MapPinIcon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-xl font-bold text-[#1D1D1F] truncate">
                {stats.topDomisili?.label || "-"}
              </p>
              <p className="mt-1 text-[11px] text-[#0071E3] font-semibold">
                {stats.topDomisili
                  ? `${stats.topDomisili.count} responden (${stats.topDomisili.pct}%)`
                  : "-"}
              </p>
            </div>

            <div className="apple-card rounded-3xl bg-white p-5">
              <div className="flex items-center justify-between text-[12px] font-bold uppercase text-[#0071E3]">
                <span>SEGMEN UTAMA</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <BriefcaseIcon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-xl font-bold text-[#1D1D1F] truncate">
                {stats.topPekerjaan?.label || "-"}
              </p>
              <p className="mt-1 text-[11px] text-[#0071E3] font-semibold">
                {stats.topPekerjaan
                  ? `${stats.topPekerjaan.count} responden (${stats.topPekerjaan.pct}%)`
                  : "-"}
              </p>
            </div>

            <div className="apple-card rounded-3xl bg-white p-5">
              <div className="flex items-center justify-between text-[12px] font-bold uppercase text-[#0071E3]">
                <span>TUJUAN TERPOPULER</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                  <TargetIcon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-xl font-bold text-[#1D1D1F] truncate">
                {stats.topTujuan?.label || "-"}
              </p>
              <p className="mt-1 text-[11px] text-[#0071E3] font-semibold">
                {stats.topTujuan
                  ? `${stats.topTujuan.count} responden (${stats.topTujuan.pct}%)`
                  : "-"}
              </p>
            </div>
          </div>

          {/* Executive Insight Banner */}
          <div className="rounded-3xl apple-deep-blue-banner p-6 text-white shadow-md space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-sky-300">
              RINGKASAN INSIGHT OTOMATIS
            </p>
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
              antaranya merupakan penyewa pertama kali yang sangat potensial
              dikonversi melalui promo paket harian &amp; panduan cepat di Live
              Chat.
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
