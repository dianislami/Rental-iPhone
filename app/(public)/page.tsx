"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { IphoneVisual } from "@/components/public/IphoneVisual";
import { Footer } from "@/components/public/Footer";
import {
  BatteryIcon,
  CheckCircleIcon,
  ClipboardListIcon,
  GoogleMapsIcon,
  MapPinIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  WalletIcon,
} from "@/components/ui/Icons";
import {
  Branch,
  IphoneUnit,
  PriceVariant,
  enrichBranchWithUnits,
  enrichIphoneUnit,
  formatRupiah,
  sortUnitsByMostBooked,
} from "@/lib/public-data";
import { useCatalogRealtime } from "@/lib/use-catalog-realtime";

export default function HomePage() {
  const [featuredUnits, setFeaturedUnits] = useState<IphoneUnit[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTestimonialIdx, setActiveTestimonialIdx] = useState<number>(1);
  const testimonialTouchStartX = useRef<number | null>(null);

  const loadHomeData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const [iphonesRes, variantsRes, branchesRes] = await Promise.all([
        fetch("/api/iphones", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/price-variants", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/branches", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
      ]);

      const allVariants: PriceVariant[] = Array.isArray(variantsRes?.data)
        ? variantsRes.data
        : [];
      const rawIphones: IphoneUnit[] = Array.isArray(iphonesRes?.data)
        ? iphonesRes.data
        : [];
      const rawBranches: Branch[] = Array.isArray(branchesRes?.data)
        ? branchesRes.data
        : [];

      const activeIphones = rawIphones
        .filter((u) => u.status !== "nonaktif")
        .map((u) => enrichIphoneUnit(u, allVariants));

      // Urutkan "Unit Paling Diminati" berdasarkan jumlah pemesanan terbanyak
      const mostBooked = sortUnitsByMostBooked(activeIphones);

      setFeaturedUnits(mostBooked.slice(0, 3));
      setBranches(
        rawBranches.map((b) => enrichBranchWithUnits(b, activeIphones))
      );
    } catch (err) {
      console.error("Failed to load home data from database:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadHomeData(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadHomeData]);

  // Supabase Realtime: perbarui unit populer & cabang secara otomatis tanpa refresh
  useCatalogRealtime(
    () => {
      void loadHomeData(true);
    },
    {
      channelName: "public-home-catalog-realtime",
      includeRentals: true,
    }
  );

  const whyChooseItems = [
    {
      title: "Unit iPhone Original",
      desc: "Kami menyediakan berbagai pilihan iPhone original dengan kondisi dan fungsi yang baik.",
      linkText: "Lihat katalog iPhone →",
      icon: <ShieldCheckIcon className="h-5 w-5" />,
    },
    {
      title: "Battery Health Terjaga",
      desc: "Setiap unit memiliki informasi Battery Health sehingga kamu bisa memilih iPhone sesuai kebutuhan.",
      linkText: "Lihat informasi unit →",
      icon: <BatteryIcon className="h-5 w-5" />,
    },
    {
      title: "Proses Sewa Mudah",
      desc: "Proses penyewaan dibuat sederhana dengan informasi harga dan ketentuan yang jelas sejak awal.",
      linkText: "Lihat cara penyewaan →",
      icon: <ClipboardListIcon className="h-5 w-5" />,
    },
    {
      title: "Tersedia di 4 Cabang",
      desc: "Pilih lokasi penyewaan di sekitarmu, tersedia di Banda Aceh, Bireuen, Lhokseumawe, dan Meulaboh.",
      linkText: "Lihat lokasi cabang →",
      icon: <MapPinIcon className="h-5 w-5" />,
    },
  ];

  const rentalSteps = [
    {
      num: "01",
      title: "Pilih Cabang",
      desc: "Tentukan lokasi cabang pengambilan unit terdekat sesuai kota domisili Anda.",
      icon: <MapPinIcon className="h-4 w-4" />,
    },
    {
      num: "02",
      title: "Pilih Unit & Durasi",
      desc: "Pilih seri iPhone dan varian paket durasi sewa sesuai kebutuhan Anda.",
      icon: <SmartphoneIcon className="h-4 w-4" />,
    },
    {
      num: "03",
      title: "Verifikasi Data",
      desc: "Konfirmasi ketersediaan via Live Chat atau WhatsApp admin.",
      icon: <ClipboardListIcon className="h-4 w-4" />,
    },
    {
      num: "04",
      title: "Pembayaran Aman",
      desc: "Selesaikan pembayaran via QRIS, transfer, atau bayar langsung saat serah terima.",
      icon: <WalletIcon className="h-4 w-4" />,
    },
    {
      num: "05",
      title: "Ambil & Gunakan",
      desc: "Cek fisik unit bersama staf kami dan iPhone siap mengabadikan momen Anda.",
      icon: <CheckCircleIcon className="h-4 w-4" />,
    },
  ];

  const testimonials = [
    {
      quote:
        "Sewa iPhone buat liburan akhir pekan. Hasil foto dan video jernih luar biasa, kondisi baterai sangat awet dan proses ambil di cabang cuma 10 menit!",
      name: "Nadia Syafira",
      role: "Content Creator",
      initials: "NS",
    },
    {
      quote:
        "Sebagai mahasiswa, syarat sewa pakai KTM sangat membantu saat butuh iPhone untuk tugas produksi film pendek kampus. Tanpa tahan deposit uang tunai sama sekali.",
      name: "Teuku Farhan",
      role: "Mahasiswa",
      initials: "TF",
    },
    {
      quote:
        "Tim dokumentasi kami selalu mengandalkan iRent untuk backup kamera ProRes Log. Unit selalu mulus seperti baru keluar dari box.",
      name: "Rizky Maulana",
      role: "Videografer",
      initials: "RM",
    },
  ];

  return (
    <div className="relative flex flex-col">
      <div className="page-curtain-layer rounded-b-[28px] sm:rounded-b-[36px]">
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden bg-[#F5F5F7] pt-10 pb-16 sm:pt-14 sm:pb-24 border-b border-[#D2D2D7]/50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            {/* Left Copy */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-white border border-[#D2D2D7]/80 px-3.5 py-1.5 shadow-2xs">
                <span className="h-2 w-2 rounded-full bg-[#0071E3]"></span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0071E3]">
                  RENTAL IPHONE RESMI &amp; BERGARANSI
                </span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight text-[#1D1D1F] leading-[1.06]">
                Rent Your Favorite{" "}
                <span className="text-[#0071E3]">iPhone.</span>
              </h1>

              <p className="max-w-lg text-[15px] sm:text-[16px] leading-relaxed text-[#6E6E73]">
                Sewa iPhone untuk berbagai kebutuhan, mulai dari membuat konten, liburan, hingga acara spesial. Setiap unit dilengkapi informasi kondisi dan harga yang jelas, serta tersedia
                {branches.length > 0
                  ? ` di ${branches.length} cabang kami.`
                  : " di seluruh cabang resmi kami."}
              </p>

              {/* CTA Buttons */}
              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  href="/katalog"
                  className="inline-flex items-center justify-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0068D1] px-6 py-3 text-[13px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all duration-200 hover:scale-[1.02]"
                >
                  Jelajahi Katalog
                </Link>
                <a
                  href="#cabang"
                  className="inline-flex items-center justify-center rounded-full bg-white hover:bg-[#E8F2FF] border border-[#D2D2D7]/80 hover:border-[#0071E3]/30 px-6 py-3 text-[13px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] transition-all duration-200"
                >
                  Cek Lokasi Cabang
                </a>
              </div>

              {/* Micro Trust Badges */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-[12px] font-medium text-[#6E6E73]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#E8F2FF] text-[#0071E3]">
                    <ShieldCheckIcon className="h-3.5 w-3.5" />
                  </span>
                  Garansi Unit Original
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#E8F2FF] text-[#0071E3]">
                    <CheckCircleIcon className="h-3.5 w-3.5" />
                  </span>
                  Verifikasi Mudah &amp; Cepat
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#E8F2FF] text-[#0071E3]">
                    <MapPinIcon className="h-3.5 w-3.5" />
                  </span>
                  {branches.length > 0
                    ? `${branches.length} Cabang Resmi`
                    : "Cabang Resmi Terintegrasi"}
                </span>
              </div>
            </div>

            {/* Right Studio Visual Frame */}
            <div className="lg:col-span-6">
              <div className="rounded-[32px] bg-white p-3.5 sm:p-5 shadow-[0_20px_60px_rgba(0,0,0,0.06)] border border-[#D2D2D7]/60">
                <div className="relative rounded-[24px] bg-gradient-to-b from-[#F5F5F7] to-[#EBEBF0] px-6 py-8 sm:py-10 flex items-center justify-center overflow-hidden">
                  <IphoneVisual
                    variant="hero"
                    className="w-full h-[320px] sm:h-[360px]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. MENGAPA MEMILIH IRENT */}
      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl text-left space-y-2.5 mb-12">
            <p className="text-[16px] font-semibold uppercase tracking-widest text-[#0071E3]">
              KEUNGGULAN KAMI
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
              Mengapa Memilih iRent?
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {whyChooseItems.map((item) => (
              <div
                key={item.title}
                className="apple-card flex flex-col justify-between rounded-3xl p-6"
              >
                <div>
                  <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F2FF] text-[#0071E3]">
                    {item.icon}
                  </div>
                  <h3 className="text-[16px] font-bold text-[#1D1D1F] mb-2">
                    {item.title}
                  </h3>
                  <p className="text-[12.5px] leading-relaxed text-[#6E6E73]">
                    {item.desc}
                  </p>
                </div>
                <div className="mt-5 pt-3 border-t border-[#F5F5F7]">
                  <Link
                    href="/tentang-kami"
                    className="text-[12px] font-semibold text-[#0071E3] hover:underline"
                  >
                    {item.linkText}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. UNIT PALING DIMINATI*/}
      <section className="bg-[#F5F5F7] py-16 sm:py-24 border-y border-[#D2D2D7]/50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-[16px] font-semibold uppercase tracking-widest text-[#0071E3] mb-1.5">
                PRODUK UNGGULAN
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
                Unit Paling Diminati
              </h2>
            </div>
            <Link
              href="/katalog"
              className="inline-flex items-center gap-1.5 text-[13px] text-[#0071E3] hover:text-[#0077ED] transition-colors"
            >
              Lihat Semua Produk
              <span>→</span>
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-[28px] bg-white p-5 border border-[#D2D2D7]/50 animate-pulse space-y-4"
                >
                  <div className="h-5 w-1/2 rounded bg-[#F5F5F7]" />
                  <div className="h-44 rounded-2xl bg-[#F5F5F7]" />
                  <div className="h-5 w-2/3 rounded bg-[#F5F5F7]" />
                  <div className="h-4 w-full rounded bg-[#F5F5F7]" />
                  <div className="h-10 w-full rounded-full bg-[#E8F2FF]" />
                </div>
              ))}
            </div>
          ) : featuredUnits.length === 0 ? (
            <div className="apple-card rounded-3xl bg-white p-10 text-center">
              <p className="text-[15px] font-bold text-[#1D1D1F]">
                Belum ada unit iPhone di database
              </p>
              <p className="mt-1 text-[13px] text-[#6E6E73]">
                Data unit akan otomatis tampil di sini setelah ditambahkan ke
                tabel <code className="text-[#0071E3]">iphones</code> di
                Supabase.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {featuredUnits.map((unit) => {
                const hasDiscount = Boolean(
                  unit.has_active_promo ||
                    (unit.discount_percent && unit.discount_percent > 0)
                );
                const displayBadge =
                  unit.highlight_badge ||
                  (unit.discount_percent && unit.discount_percent > 0
                    ? `DISKON ${unit.discount_percent}%`
                    : null);

                return (
                  <Link
                    key={unit.id}
                    href={`/katalog/${unit.id}`}
                    className={`group flex flex-col justify-between rounded-[28px] p-5 cursor-pointer hover:-translate-y-0.5 ${
                      hasDiscount ? "apple-card-promo" : "apple-card bg-white"
                    }`}
                  >
                    <div>
                      {/* Card Top Bar */}
                      <div className="flex items-center justify-between gap-2 mb-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider border ${
                              unit.status === "perawatan"
                                ? "bg-amber-50 text-amber-700 border-amber-200/80"
                                : unit.status === "nonaktif"
                                ? "bg-red-50 text-red-700 border-red-200/80"
                                : displayBadge
                                ? "bg-[#0071E3] text-white border-transparent shadow-xs shadow-[#0071E3]/25"
                                : "bg-[#E8F2FF] text-[#0071E3] border-transparent"
                            }`}
                          >
                            {(unit.status !== "aktif" || !displayBadge) && (
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  unit.status === "perawatan"
                                    ? "bg-amber-500"
                                    : unit.status === "nonaktif"
                                    ? "bg-red-500"
                                    : "bg-[#0071E3]"
                                }`}
                              />
                            )}
                            {unit.status !== "aktif"
                              ? unit.availability_label || unit.status
                              : displayBadge ||
                                unit.availability_label ||
                                "TERSEDIA"}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-[#86868B]">
                          {unit.branches?.nama_cabang ||
                            unit.branches?.kota ||
                            ""}
                        </span>
                      </div>

                      {/* Image Container with Corner-Overlay Color Pill */}
                      <div
                        className={`relative mb-4 flex h-44 items-center justify-center rounded-2xl p-4 overflow-hidden ${
                          hasDiscount
                            ? "bg-white/70 backdrop-blur-xs border border-white/90"
                            : "bg-[#F5F5F7]"
                        }`}
                      >
                        <IphoneVisual
                          model={unit.tipe || unit.nama_unit}
                          colorName={unit.warna}
                          colorHex={unit.color_hex}
                          imageUrl={unit.image_url}
                          variant="card"
                          className="h-full w-full"
                        />

                        <div className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/85 backdrop-blur-md px-3 py-1 text-[11px] font-medium text-[#1D1D1F] shadow-[0_4px_14px_rgba(0,0,0,0.06)] border border-white/80">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15 shadow-inner"
                            style={{
                              backgroundColor: unit.color_hex || "#9A968E",
                            }}
                          />
                          <span>{unit.warna}</span>
                        </div>
                      </div>

                      {/* Storage & BH Subtitle */}
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E73] mb-1">
                        <span>
                          {unit.storage} • BH {unit.battery_health}
                        </span>
                      </div>

                      {/* Unit Title */}
                      <h3 className="text-[19px] font-bold tracking-tight text-[#1D1D1F] group-hover:text-[#0071E3] transition-colors">
                        {unit.nama_unit}
                      </h3>
                      {unit.deskripsi && (
                        <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-[#6E6E73]">
                          {unit.deskripsi}
                        </p>
                      )}
                    </div>

                    {/* Price & Action */}
                    <div
                      className={`mt-5 pt-4 border-t ${
                        hasDiscount
                          ? "border-[#0071E3]/12"
                          : "border-[#F5F5F7]"
                      }`}
                    >
                      {unit.original_price_per_day &&
                      unit.price_per_day &&
                      unit.original_price_per_day > unit.price_per_day ? (
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="text-[12px] font-medium line-through decoration-[#86868B]/80 decoration-[1.5px] text-[#86868B]">
                            {formatRupiah(unit.original_price_per_day)}
                          </span>
                          {unit.discount_percent && (
                            <span className="rounded-full bg-[#E8F2FF] px-2 py-0.5 text-[10px] font-bold text-[#0071E3]">
                              -{unit.discount_percent}%
                            </span>
                          )}
                        </div>
                      ) : null}
                      <div className="mb-3.5 flex items-baseline gap-1.5">
                        {unit.price_per_day ? (
                          <>
                            <span
                              className={`text-[22px] font-bold tracking-tight ${
                                hasDiscount
                                  ? "text-[#0071E3]"
                                  : "text-[#1D1D1F]"
                              }`}
                            >
                              {formatRupiah(unit.price_per_day)}
                            </span>
                            <span className="text-[12px] text-[#86868B]">
                              / {unit.display_variant_name || "hari"}
                            </span>
                          </>
                        ) : (
                          <span className="text-[14px] font-semibold text-[#0071E3]">
                            Lihat Varian Harga
                          </span>
                        )}
                      </div>
                      <span className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0071E3] group-hover:bg-[#0077ED] py-2.5 text-[13px] font-semibold text-white shadow-xs transition-all duration-200">
                        Lihat Detail Unit
                        <span className="transition-transform duration-200 group-hover:translate-x-0.5">
                          →
                        </span>
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Weekly/Monthly Production Banner */}
          <div className="mt-8 rounded-2xl bg-white border border-[#D2D2D7]/70 p-5 sm:px-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-2xs">
            <div>
              <h3 className="text-[14px] font-bold text-[#1D1D1F]">
                Butuh sewa mingguan atau bulanan untuk produksi &amp; proyek film?
              </h3>
              <p className="text-[12.5px] text-[#6E6E73] mt-0.5">
                Dapatkan potongan harga khusus dan akses prioritas unit cadangan di seluruh cabang resmi kami.
              </p>
            </div>
            <Link
              href="/live-chat"
              className="shrink-0 inline-flex items-center justify-center rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-5 py-2.5 text-[12.5px] font-semibold text-[#0071E3] hover:text-white transition-colors"
            >
              Konsultasi Paket Khusus
            </Link>
          </div>
        </div>
      </section>

      {/* 4. CARA SEWA IPHONE DI IRENT */}
      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl text-left space-y-2 mb-12">
            <p className="text-[14px] font-semibold uppercase tracking-widest text-[#0071E3]">
              PROSES MUDAH &amp; PRAKTIS
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
              Cara Sewa iPhone di iRent
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {rentalSteps.map((step) => (
              <div
                key={step.num}
                className="apple-card flex flex-col justify-between rounded-2xl p-5"
              >
                <div>
                  <span className="inline-flex h-6 items-center rounded-md bg-[#E8F2FF] px-2 text-[11px] font-bold text-[#0071E3] mb-3">
                    {step.num}
                  </span>
                  <h3 className="text-[15px] font-bold text-[#1D1D1F] mb-1.5">
                    {step.title}
                  </h3>
                  <p className="text-[12px] leading-relaxed text-[#6E6E73]">
                    {step.desc}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between pt-3 border-t border-[#F5F5F7]">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F2FF] text-[#0071E3]">
                    {step.icon}
                  </span>
                  <span className="text-[11px] font-medium text-[#86868B]">
                    Langkah {step.num}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. CABANG RESMI */}
      <section
        id="cabang"
        className="bg-[#F5F5F7] py-16 sm:py-24 border-y border-[#D2D2D7]/50 scroll-mt-14"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-[14px] font-semibold uppercase tracking-widest text-[#0071E3] mb-1.5">
                LOKASI KAMi
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
                Temukan Cabang iRent Terdekat
              </h2>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="rounded-3xl bg-white p-5 border border-[#D2D2D7]/50 animate-pulse space-y-3"
                >
                  <div className="h-4 w-24 rounded bg-[#F5F5F7]" />
                  <div className="h-5 w-3/4 rounded bg-[#F5F5F7]" />
                  <div className="h-12 w-full rounded bg-[#F5F5F7]" />
                </div>
              ))}
            </div>
          ) : branches.length === 0 ? (
            <div className="apple-card rounded-3xl bg-white p-10 text-center">
              <p className="text-[15px] font-bold text-[#1D1D1F]">
                Belum ada data cabang di database
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {branches.map((branch) => (
                <div
                  key={branch.id}
                  className="apple-card flex flex-col justify-between rounded-3xl p-5 bg-white"
                >
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F2FF] px-2.5 py-0.5 text-[10px] font-semibold text-[#0071E3] mb-3">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3]"></span>
                      {branch.kota.toUpperCase()}
                    </span>
                    <h3 className="text-[16px] font-bold text-[#1D1D1F]">
                      {branch.nama_cabang}
                    </h3>
                    <p className="mt-2 text-[12px] leading-relaxed text-[#6E6E73]">
                      {branch.alamat || `Cabang resmi iRent di ${branch.kota}`}
                    </p>
                  </div>

                  <div className="mt-5 pt-3 border-t border-[#F5F5F7] flex items-center justify-between">
                    <Link
                      href={`/katalog?branch_id=${encodeURIComponent(
                        branch.id
                      )}`}
                      className="text-[12px] font-semibold text-[#0071E3] hover:underline"
                    >
                      Lihat Unit ({branch.unit_count ?? 0}) →
                    </Link>
                    <a
                      href={branch.google_maps_url || "https://maps.google.com"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] px-2.5 py-1 text-[11px] font-semibold text-[#0071E3] hover:bg-[#0071E3] hover:text-white transition-colors"
                    >
                      <GoogleMapsIcon className="h-3.5 w-3.5" />
                      <span>Google Maps ↗</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 6. CERITA PELANGGAN */}
      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl text-left space-y-2 mb-12">
            <p className="text-[16px] font-semibold uppercase tracking-widest text-[#0071E3]">
              ULASAN PELANGGAN
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
              Apa Kata Mereka tentang iRent?
            </h2>
          </div>

          {/* Mobile: Stacked 3D Peek Carousel (Middle Card First, Side Cards Peeking Behind) */}
          <div className="md:hidden" data-no-reveal>
            <div
              className="relative mx-auto h-[305px] w-full max-w-[360px] select-none touch-pan-y"
              onTouchStart={(e) => {
                testimonialTouchStartX.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const startX = testimonialTouchStartX.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                testimonialTouchStartX.current = null;
                if (startX === null || endX === null) return;
                const delta = endX - startX;
                if (Math.abs(delta) < 36) return;
                setActiveTestimonialIdx((prev) =>
                  delta < 0
                    ? (prev + 1) % testimonials.length
                    : (prev - 1 + testimonials.length) % testimonials.length
                );
              }}
            >
              {testimonials.map((t, idx) => {
                let offset = idx - activeTestimonialIdx;
                if (offset > 1) offset -= testimonials.length;
                if (offset < -1) offset += testimonials.length;
                const isCenter = offset === 0;

                const transformStyle = isCenter
                  ? "translate3d(-50%, 0, 0) scale(1)"
                  : offset < 0
                  ? "translate3d(-69%, 10px, 0) scale(0.88)"
                  : "translate3d(-31%, 10px, 0) scale(0.88)";

                return (
                  <div
                    key={t.name}
                    role="button"
                    tabIndex={0}
                    data-no-reveal
                    onClick={() => {
                      if (!isCenter) setActiveTestimonialIdx(idx);
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && !isCenter) {
                        e.preventDefault();
                        setActiveTestimonialIdx(idx);
                      }
                    }}
                    style={{
                      transform: transformStyle,
                    }}
                    className={`apple-card absolute top-0 left-1/2 w-[78%] min-h-[270px] flex flex-col justify-between rounded-3xl p-5 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isCenter
                        ? "z-20 opacity-100 shadow-[0_18px_46px_rgba(0,113,227,0.13)] border-[#0071E3]/30"
                        : "z-10 opacity-70 cursor-pointer hover:opacity-85"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1 text-[#0071E3] mb-3">
                        {[...Array(5)].map((_, i) => (
                          <svg
                            key={i}
                            className="h-3.5 w-3.5 fill-current"
                            viewBox="0 0 20 20"
                          >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        ))}
                      </div>
                      <p className="text-[13px] leading-relaxed text-[#1D1D1F] font-medium">
                        &ldquo;{t.quote}&rdquo;
                      </p>
                    </div>

                    <div className="mt-5 flex items-center gap-2.5 pt-3.5 border-t border-[#F5F5F7]">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[11px] font-bold text-[#0071E3]">
                        {t.initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-bold text-[#1D1D1F] truncate">
                          {t.name}
                        </p>
                        <p className="text-[10.5px] text-[#86868B] truncate">
                          {t.role}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Smooth Pill Indicators */}
            <div className="mt-3 flex flex-col items-center gap-2">
              <div className="flex items-center justify-center gap-2">
                {testimonials.map((t, idx) => {
                  const active = idx === activeTestimonialIdx;
                  return (
                    <button
                      key={t.name}
                      type="button"
                      aria-label={`Lihat ulasan ${t.name}`}
                      onClick={() => setActiveTestimonialIdx(idx)}
                      className={`h-2 rounded-full transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                        active
                          ? "w-7 bg-[#0071E3]"
                          : "w-2 bg-[#D2D2D7] hover:bg-[#86868B]"
                      }`}
                    />
                  );
                })}
              </div>
              <p className="text-[11px] text-[#86868B]">
                Geser atau ketuk kartu di samping
              </p>
            </div>
          </div>

          {/* Desktop: 3-Column Grid */}
          <div className="hidden md:grid gap-6 md:grid-cols-3">
            {testimonials.map((t) => (
              <div
                key={t.name}
                className="apple-card flex flex-col justify-between rounded-3xl p-6"
              >
                <div>
                  <div className="flex items-center gap-1 text-[#0071E3] mb-4">
                    {[...Array(5)].map((_, i) => (
                      <svg
                        key={i}
                        className="h-4 w-4 fill-current"
                        viewBox="0 0 20 20"
                      >
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                    ))}
                  </div>
                  <p className="text-[13.5px] leading-relaxed text-[#1D1D1F] font-medium">
                    &ldquo;{t.quote}&rdquo;
                  </p>
                </div>

                <div className="mt-6 flex items-center gap-3 pt-4 border-t border-[#F5F5F7]">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F2FF] text-[12px] font-bold text-[#0071E3]">
                    {t.initials}
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-[#1D1D1F]">
                      {t.name}
                    </p>
                    <p className="text-[11px] text-[#86868B]">{t.role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. BOTTOM CTA CARD */}
      <section className="bg-[#F5F5F7] py-14 sm:py-20 border-t border-[#D2D2D7]/50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-[32px] bg-white border border-[#D2D2D7]/70 p-8 sm:p-12 shadow-[0_10px_40px_rgba(0,0,0,0.04)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="max-w-xl space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#0071E3]">
                ADA PERTANYAAN?
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F]">
                Temukan iPhone yang Kamu Butuhkan
              </h2>
              <p className="text-[13.5px] leading-relaxed text-[#6E6E73]">
                Masih bingung memilih unit atau ingin mengetahui informasi penyewaan? Hubungi kami melalui Live Chat atau WhatsApp, kami siap membantu.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/live-chat"
                className="inline-flex items-center gap-2.5 rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-6 py-3.5 text-[13px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all duration-300 hover:scale-[1.02]"
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                Mulai Live Chat Sekarang
              </Link>
            </div>
          </div>
        </div>
      </section>
      </div>

      <Footer />
    </div>
  );
}
