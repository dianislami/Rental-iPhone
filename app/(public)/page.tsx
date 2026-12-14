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
  CatalogUnitGroup,
  IphoneUnit,
  PriceVariant,
  enrichBranchWithUnits,
  enrichIphoneUnit,
  formatRupiah,
  getBranchGoogleMapsUrl,
  groupCatalogUnits,
  sortCatalogGroupsByMostBooked,
} from "@/lib/public-data";
import { useCatalogRealtime } from "@/lib/use-catalog-realtime";

export default function HomePage() {
  const [featuredGroups, setFeaturedGroups] = useState<CatalogUnitGroup[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  /* Disembunyikan sementara (Ulasan Pelanggan)
  const [activeTestimonialIdx, setActiveTestimonialIdx] = useState<number>(1);
  const [testimonialDragX, setTestimonialDragX] = useState<number>(0);
  const [testimonialSlideDir, setTestimonialSlideDir] = useState<1 | -1>(1);
  const testimonialTouchStartX = useRef<number | null>(null);
  const testimonialTouchStartY = useRef<number | null>(null);
  const testimonialIsHorizontalDrag = useRef<boolean>(false);
  */

  const [reachedFeaturedEnd, setReachedFeaturedEnd] = useState<boolean>(false);
  const featuredScrollRef = useRef<HTMLDivElement | null>(null);
  const featuredEndCardRef = useRef<HTMLAnchorElement | null>(null);

  const checkFeaturedEndVisibility = useCallback(() => {
    const container = featuredScrollRef.current;
    const endCard = featuredEndCardRef.current;
    if (!container || !endCard) return;
    // Hanya berlaku saat horizontal scrollable (mode HP)
    if (container.scrollWidth <= container.clientWidth + 4) {
      setReachedFeaturedEnd(false);
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const endRect = endCard.getBoundingClientRect();
    const visibleWidth =
      Math.min(containerRect.right, endRect.right) -
      Math.max(containerRect.left, endRect.left);
    const isEndVisible = visibleWidth >= Math.min(endRect.width * 0.35, 64);
    setReachedFeaturedEnd(isEndVisible);
  }, []);

  useEffect(() => {
    const container = featuredScrollRef.current;
    const endCard = featuredEndCardRef.current;
    if (!container || !endCard) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (container.scrollWidth <= container.clientWidth + 4) {
          setReachedFeaturedEnd(false);
          return;
        }
        setReachedFeaturedEnd(
          entry.isIntersecting && entry.intersectionRatio >= 0.3
        );
      },
      {
        root: container,
        threshold: [0, 0.3, 0.55],
      }
    );

    observer.observe(endCard);
    window.addEventListener("resize", checkFeaturedEndVisibility);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", checkFeaturedEndVisibility);
    };
  }, [featuredGroups.length, loading, checkFeaturedEndVisibility]);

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

      // Kelompokkan unit sejenis lalu urutkan "Unit Paling Diminati" berdasarkan total pemesanan terbanyak
      const groupedUnits = groupCatalogUnits(activeIphones);
      const mostBookedGroups = sortCatalogGroupsByMostBooked(groupedUnits);

      setFeaturedGroups(mostBookedGroups.slice(0, 3));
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
      href: "/katalog",
      icon: <ShieldCheckIcon className="h-5 w-5" />,
    },
    {
      title: "Battery Health Terjaga",
      desc: "Setiap unit memiliki informasi Battery Health sehingga kamu bisa memilih iPhone sesuai kebutuhan.",
      linkText: "Lihat informasi unit →",
      href: "/katalog",
      icon: <BatteryIcon className="h-5 w-5" />,
    },
    {
      title: "Proses Sewa Mudah",
      desc: "Proses penyewaan dibuat sederhana dengan informasi harga dan ketentuan yang jelas sejak awal.",
      linkText: "Lihat cara penyewaan →",
      href: "/#cara-sewa",
      icon: <ClipboardListIcon className="h-5 w-5" />,
    },
    {
      title: "Tersedia di 4 Cabang",
      desc: "Pilih lokasi penyewaan di sekitarmu, tersedia di Banda Aceh, Bireuen, Lhokseumawe, dan Meulaboh.",
      linkText: "Lihat lokasi cabang →",
      href: "/#cabang",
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

  /* Disembunyikan sementara (Ulasan Pelanggan)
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
        "Tim dokumentasi kami selalu mengandalkan Sewa iPhone untuk backup kamera ProRes Log. Unit selalu mulus seperti baru keluar dari box.",
      name: "Rizky Maulana",
      role: "Videografer",
      initials: "RM",
    },
  ];
  */

  return (
    <div className="relative flex flex-col">
      <div className="page-curtain-layer rounded-b-[28px] sm:rounded-b-[36px]">
      {/* 1. HERO SECTION — APPLE PRO METALLIC TITANIUM STAGE */}
      <section className="hero-apple-stage relative overflow-hidden pt-10 sm:pt-14 lg:pt-16 pb-0">
        {/* Animated Studio Aurora Glow (Masked cleanly before hero bottom so zero color bleeds into floor fade) */}
        <div
          aria-hidden="true"
          className="hero-apple-glow-mask pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div className="hero-apple-aurora absolute -inset-x-16 -top-12 bottom-6" />
        </div>

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {/* Top Eyebrow + Giant Brushed Steel & Glass "iPhone" Wordmark (Behind Phones) */}
          <div className="relative z-10 flex flex-col items-center text-center select-none">
            <p className="hero-eyebrow text-[14px] sm:text-[19px] lg:text-[23px] font-normal tracking-[0.028em] leading-none mb-1.5 sm:mb-2">
              Rent Your Favorite
            </p>

            {/* Accessible H1 for SEO while rendering metallic brushed-steel & glass SVG wordmark */}
            <h1 className="sr-only">Rent Your Favorite iPhone</h1>

            <div
              aria-hidden="true"
              className="w-full max-w-[360px] sm:max-w-[660px] lg:max-w-[940px] mx-auto"
            >
              <svg
                viewBox="0 0 940 250"
                className="hero-wordmark-svg w-full h-auto overflow-visible"
                role="presentation"
              >
                <defs>
                  {/* Ultra-Smooth 12-Stop Anodized Metallic Sapphire Blue + Glass Fill (Adapts Light & Dark Mode) */}
                  <linearGradient
                    id="iphoneProMetalFill"
                    x1="28%"
                    y1="0%"
                    x2="72%"
                    y2="100%"
                  >
                    <stop offset="0%" style={{ stopColor: "var(--hero-m0)" }} />
                    <stop offset="10%" style={{ stopColor: "var(--hero-m1)" }} />
                    <stop offset="20%" style={{ stopColor: "var(--hero-m2)" }} />
                    <stop offset="30%" style={{ stopColor: "var(--hero-m3)" }} />
                    <stop offset="39%" style={{ stopColor: "var(--hero-m4)" }} />
                    <stop offset="46%" style={{ stopColor: "var(--hero-m5)" }} />
                    <stop offset="53%" style={{ stopColor: "var(--hero-m6)" }} />
                    <stop offset="62%" style={{ stopColor: "var(--hero-m7)" }} />
                    <stop offset="72%" style={{ stopColor: "var(--hero-m8)" }} />
                    <stop offset="82%" style={{ stopColor: "var(--hero-m9)" }} />
                    <stop offset="91%" style={{ stopColor: "var(--hero-m10)" }} />
                    <stop offset="100%" style={{ stopColor: "var(--hero-m11)" }} />
                  </linearGradient>

                  {/* Silky Diagonal Liquid-Glass Specular Glint Overlay */}
                  <linearGradient
                    id="iphoneProGlassSheen"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="86%"
                  >
                    <stop offset="0%" stopColor="rgba(195, 228, 255, 0.16)" />
                    <stop offset="22%" stopColor="rgba(140, 200, 255, 0.05)" />
                    <stop offset="42%" stopColor="rgba(225, 242, 255, 0.24)" />
                    <stop offset="56%" stopColor="rgba(130, 194, 255, 0.08)" />
                    <stop offset="76%" stopColor="rgba(96, 174, 255, 0.12)" />
                    <stop offset="100%" stopColor="rgba(40, 118, 224, 0.0)" />
                  </linearGradient>

                  {/* Smooth Anodized Blue-Chrome Bevel Rim Stroke */}
                  <linearGradient
                    id="iphoneProMetalRim"
                    x1="0%"
                    y1="0%"
                    x2="0%"
                    y2="100%"
                  >
                    <stop offset="0%" style={{ stopColor: "var(--hero-rim0)" }} />
                    <stop offset="25%" style={{ stopColor: "var(--hero-rim1)" }} />
                    <stop offset="50%" style={{ stopColor: "var(--hero-rim2)" }} />
                    <stop offset="75%" style={{ stopColor: "var(--hero-rim3)" }} />
                    <stop offset="100%" style={{ stopColor: "var(--hero-rim4)" }} />
                  </linearGradient>
                </defs>

                {/* Base Machined Brushed Steel Layer */}
                <text
                  x="470"
                  y="214"
                  textAnchor="middle"
                  fill="url(#iphoneProMetalFill)"
                  stroke="url(#iphoneProMetalRim)"
                  strokeWidth="1.9"
                  paintOrder="stroke fill"
                  style={{
                    fontFamily:
                      '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif',
                    fontSize: "272px",
                    fontWeight: 700,
                    letterSpacing: "-0.028em",
                  }}
                >
                  iPhone
                </text>

                {/* Overlaid Frosted Glass Specular Glare Pass */}
                <text
                  x="470"
                  y="214"
                  textAnchor="middle"
                  fill="url(#iphoneProGlassSheen)"
                  style={{
                    fontFamily:
                      '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif',
                    fontSize: "272px",
                    fontWeight: 700,
                    letterSpacing: "-0.028em",
                  }}
                >
                  iPhone
                </text>
              </svg>
            </div>
          </div>

          {/* Foreground Layer: Left Copy + Center Uncropped Flush-Bottom Phones + Right Pill CTAs */}
          <div className="relative z-20 -mt-[9.5%] sm:-mt-[8.5%] lg:-mt-[8%] grid grid-cols-1 lg:grid-cols-[1fr_minmax(440px,590px)_1fr] items-end gap-4 xl:gap-8">
            {/* Desktop Left Copy */}
            <div className="hidden lg:block pb-24 xl:pb-28">
              <p className="hero-desc max-w-[248px] text-[13px] xl:text-[13.5px] leading-[1.68] font-normal">
                Sewa iPhone untuk berbagai kebutuhan, mulai dari media kreatif, dokumentasi, konten, liburan, hingga berbagai acara spesial.
              </p>
            </div>

            {/* Center 4-iPhone Hero Image (100% Uncropped, Flush to Bottom of Hero Div) */}
            <div className="relative flex justify-center items-end w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/ip_hero.png"
                alt="Koleksi Sewa iPhone — Blue Titanium, Deep Purple, Space Black, dan Silver"
                className="hero-phone-img block w-full max-w-[460px] sm:max-w-[560px] lg:max-w-none h-auto object-contain select-none pointer-events-none"
              />
            </div>

            {/* Desktop Right Pill + Circular Arrow CTA Stack */}
            <div className="hidden lg:flex flex-col items-end gap-3 pb-24 xl:pb-28">
              <Link
                href="/katalog"
                className="group inline-flex items-center gap-2 focus:outline-none"
              >
                <span className="hero-cta-primary inline-flex min-w-[168px] items-center justify-center rounded-full px-5 py-2.5 text-[12.5px] font-semibold transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02]">
                  Jelajahi Katalog
                </span>
                <span className="hero-cta-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105">
                  <svg
                    className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.1}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M7 17L17 7M17 7H8M17 7v9"
                    />
                  </svg>
                </span>
              </Link>

              <a
                href="#cabang"
                className="group inline-flex items-center gap-2 focus:outline-none"
              >
                <span className="hero-cta-secondary inline-flex min-w-[168px] items-center justify-center rounded-full px-5 py-2.5 text-[12.5px] font-semibold transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02]">
                  Cek Lokasi Cabang
                </span>
                <span className="hero-cta-secondary flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105">
                  <svg
                    className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.1}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M7 17L17 7M17 7H8M17 7v9"
                    />
                  </svg>
                </span>
              </a>
            </div>
          </div>
        </div>

        {/* Seamless Bottom Studio Shadow Fade (Eased 100% -> 0% scrim, extends -1px bottom so zero subpixel edge shows) */}
        <div
          aria-hidden="true"
          className="hero-apple-floor-fade pointer-events-none absolute inset-x-0 -bottom-px z-20 h-48 sm:h-52 lg:h-32"
        />

        {/* Mobile & Tablet Overlaid Copy + Compact CTA Bar (Over bottom studio fade, keeping image flush bottom) */}
        <div className="lg:hidden absolute inset-x-0 bottom-4 sm:bottom-6 z-30 px-4">
          <p className="hero-desc mx-auto max-w-[330px] sm:max-w-[440px] text-center text-[11px] sm:text-[12.5px] leading-snug mb-3">
            Sewa iPhone original untuk konten, liburan, hingga acara spesial di{" "}
            {branches.length > 0 ? `${branches.length} cabang resmi` : "4 cabang resmi"}{" "}
            dengan info kondisi &amp; harga yang jelas.
          </p>
          <div className="flex items-center justify-center gap-2 sm:gap-3">
            <Link
              href="/katalog"
              className="hero-cta-primary inline-flex items-center justify-center gap-1.5 rounded-full px-4 sm:px-5 py-2 sm:py-2.5 text-[11.5px] sm:text-[12.5px] font-semibold transition-all duration-300 active:scale-95"
            >
              <span>Jelajahi Katalog</span>
              <svg
                className="h-3.5 w-3.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 17L17 7M17 7H8M17 7v9"
                />
              </svg>
            </Link>
            <a
              href="#cabang"
              className="hero-cta-secondary inline-flex items-center justify-center gap-1.5 rounded-full px-4 sm:px-5 py-2 sm:py-2.5 text-[11.5px] sm:text-[12.5px] font-semibold transition-all duration-300 active:scale-95"
            >
              <span>Lokasi Cabang</span>
              <svg
                className="h-3.5 w-3.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 17L17 7M17 7H8M17 7v9"
                />
              </svg>
            </a>
          </div>
        </div>
      </section>

      {/* 2. MENGAPA MEMILIH SEWA IPHONE */}
      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl text-left space-y-2.5 mb-12">
            <p className="text-[16px] font-semibold uppercase tracking-widest text-[#0071E3]">
              KEUNGGULAN KAMI
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
              Mengapa Memilih Sewa iPhone?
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
                    href={item.href}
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
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-8 sm:mb-10">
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
              aria-hidden={reachedFeaturedEnd}
              className={`inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0071E3] hover:text-[#0077ED] transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                reachedFeaturedEnd
                  ? "opacity-0 -translate-y-1 pointer-events-none md:opacity-100 md:translate-y-0 md:pointer-events-auto"
                  : "opacity-100 translate-y-0"
              }`}
            >
              Lihat Katalog
              <span>→</span>
            </Link>
          </div>

          {loading ? (
            <div className="flex md:grid md:grid-cols-3 gap-3.5 md:gap-6 overflow-x-auto md:overflow-visible no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 pb-2">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="w-[76vw] max-w-[295px] shrink-0 md:w-auto md:max-w-none overflow-hidden rounded-[26px] md:rounded-[28px] bg-white border border-[#D2D2D7]/50 animate-pulse"
                >
                  <div className="h-[240px] sm:h-[270px] w-full bg-[#F5F5F7]" />
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="h-3.5 w-1/2 rounded bg-[#F5F5F7]" />
                    <div className="h-5 w-2/3 rounded bg-[#F5F5F7]" />
                    <div className="h-4 w-full rounded bg-[#F5F5F7]" />
                    <div className="pt-3 h-10 w-full rounded-full bg-[#E8F2FF]" />
                  </div>
                </div>
              ))}
            </div>
          ) : featuredGroups.length === 0 ? (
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
            <div
              ref={featuredScrollRef}
              onScroll={checkFeaturedEndVisibility}
              data-no-reveal
              className="flex md:grid md:grid-cols-3 gap-3.5 md:gap-6 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 pb-2 scroll-px-4"
            >
              {featuredGroups.map((group) => {
                const unit = group.primaryUnit;
                const hasDiscount = Boolean(
                  unit.has_active_promo ||
                    (unit.discount_percent && unit.discount_percent > 0)
                );
                const displayBadge =
                  unit.highlight_badge ||
                  (unit.discount_percent && unit.discount_percent > 0
                    ? `DISKON ${unit.discount_percent}%`
                    : null);
                const branchLabel =
                  unit.branches?.nama_cabang || unit.branches?.kota || "";

                return (
                  <Link
                    key={group.groupKey}
                    href={`/katalog/${unit.id}`}
                    data-no-reveal
                    className={`group flex flex-col overflow-hidden rounded-[26px] md:rounded-[28px] p-0 cursor-pointer hover:-translate-y-0.5 w-[76vw] max-w-[295px] shrink-0 snap-start md:w-auto md:max-w-none ${
                      hasDiscount ? "apple-card-promo" : "apple-card bg-white"
                    }`}
                  >
                    {/* Full-Bleed Tall Product Image Area (Zero Padding) + Top Overlay Badges */}
                    <div
                      className={`relative flex h-[240px] sm:h-[270px] w-full items-center justify-center overflow-hidden p-0 ${
                        unit.image_url
                          ? "catalog-photo-stage"
                          : hasDiscount
                          ? "bg-white/70"
                          : "bg-[#F5F5F7]"
                      }`}
                    >
                      {/* Floating Top-Left Status/Promo & Top-Right Branch Badges */}
                      <div className="pointer-events-none absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-1 text-[10.5px] font-semibold tracking-wide ${
                              unit.status === "perawatan"
                                ? "catalog-badge-amber"
                                : unit.status === "nonaktif"
                                ? "catalog-badge-red"
                                : displayBadge
                                ? "catalog-badge-promo-blue uppercase"
                                : "catalog-badge-status-blue"
                            }`}
                          >
                            {unit.status !== "aktif"
                              ? unit.availability_label || unit.status
                              : displayBadge ||
                                unit.availability_label ||
                                "Tersedia"}
                          </span>

                          {group.totalStock > 1 && (
                            <span className="catalog-badge-branch inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold shrink-0">
                              {group.totalStock} Unit
                            </span>
                          )}
                        </div>

                        {branchLabel && (
                          <span className="catalog-badge-branch inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-medium max-w-[46%] truncate">
                            {branchLabel}
                          </span>
                        )}
                      </div>

                      <IphoneVisual
                        model={unit.tipe || unit.nama_unit}
                        colorName={unit.warna}
                        colorHex={unit.color_hex}
                        imageUrl={unit.image_url}
                        variant="card"
                        className="h-full w-full"
                      />
                    </div>

                    {/* Bottom Details & Price Area */}
                    <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                      <div>
                        {/* Storage, BH & Multi-Color Swatches */}
                        {group.totalStock > 1 ? (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#6E6E73] mb-1.5">
                            <span className="inline-flex items-center gap-1">
                              {group.uniqueColors.slice(0, 5).map((c) => (
                                <span
                                  key={c.unitId}
                                  title={c.warna}
                                  className="h-2.5 w-2.5 rounded-full border border-black/20 shadow-inner"
                                  style={{ backgroundColor: c.colorHex }}
                                />
                              ))}
                            </span>
                            <span className="truncate">
                              {group.uniqueStorages.join(" / ")} •{" "}
                              {group.totalStock} Pilihan Unit
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6E6E73] mb-1">
                            <span className="truncate">
                              {unit.storage} • BH {unit.battery_health}
                              {unit.warna ? ` • ${unit.warna}` : ""}
                            </span>
                          </div>
                        )}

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
                            ? "border-[#0071E3]/15"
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
                    </div>
                  </Link>
                );
              })}

              {/* Mobile-only Far-Right "Lihat Semua Produk" Arrow Card */}
              <Link
                ref={featuredEndCardRef}
                href="/katalog"
                data-no-reveal
                className="md:hidden group flex w-[56vw] max-w-[150px] shrink-0 snap-end flex-col items-center justify-center gap-3.5 rounded-[26px] p-6 text-center cursor-pointer active:scale-[0.98]"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3] group-hover:bg-[#0071E3] group-hover:text-white shadow-xs transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                  <svg
                    className="h-6 w-6 transition-transform duration-300 group-hover:translate-x-0.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3"
                    />
                  </svg>
                </span>
                <div className="space-y-1">
                  <p className="text-[14.5px] font-bold tracking-tight text-[#0071E3] transition-colors">
                    Lihat Katalog
                  </p>  
                </div>
              </Link>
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

      {/* 4. CARA SEWA DI SEWA IPHONE */}
      <section id="cara-sewa" className="bg-white py-16 sm:py-24 scroll-mt-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl text-left space-y-2 mb-12">
            <p className="text-[14px] font-semibold uppercase tracking-widest text-[#0071E3]">
              PROSES MUDAH &amp; PRAKTIS
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
              Cara Sewa di Sewa iPhone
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
                Temukan Cabang Sewa iPhone Terdekat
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
                      {branch.alamat || `Cabang resmi Sewa iPhone di ${branch.kota}`}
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
                      href={getBranchGoogleMapsUrl(branch)}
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

      {/* 6. CERITA PELANGGAN — Disembunyikan sementara
      <section className="bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl text-left space-y-2 mb-12">
            <p className="text-[16px] font-semibold uppercase tracking-widest text-[#0071E3]">
              ULASAN PELANGGAN
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
              Apa Kata Mereka tentang Sewa iPhone?
            </h2>
          </div>

          // Mobile: Interactive 3D Coverflow Carousel (Cards Physically Slide Left/Right)
          <div className="md:hidden" data-no-reveal>
            <div
              className="relative mx-auto h-[305px] w-full max-w-[390px] select-none touch-pan-y overflow-visible"
              style={{ perspective: "1000px" }}
              onTouchStart={(e) => {
                const touch = e.touches[0];
                if (!touch) return;
                testimonialTouchStartX.current = touch.clientX;
                testimonialTouchStartY.current = touch.clientY;
                testimonialIsHorizontalDrag.current = false;
                setTestimonialDragX(0);
              }}
              onTouchMove={(e) => {
                const startX = testimonialTouchStartX.current;
                const startY = testimonialTouchStartY.current;
                const touch = e.touches[0];
                if (startX === null || startY === null || !touch) return;
                const dx = touch.clientX - startX;
                const dy = touch.clientY - startY;
                if (
                  !testimonialIsHorizontalDrag.current &&
                  Math.abs(dx) > 8 &&
                  Math.abs(dx) > Math.abs(dy)
                ) {
                  testimonialIsHorizontalDrag.current = true;
                }
                if (testimonialIsHorizontalDrag.current) {
                  // Batasi jarak drag agar tetap terasa elastis
                  const clamped = Math.max(-120, Math.min(120, dx));
                  setTestimonialDragX(clamped);
                }
              }}
              onTouchEnd={(e) => {
                const startX = testimonialTouchStartX.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                testimonialTouchStartX.current = null;
                testimonialTouchStartY.current = null;
                testimonialIsHorizontalDrag.current = false;
                setTestimonialDragX(0);
                if (startX === null || endX === null) return;
                const delta = endX - startX;
                if (Math.abs(delta) < 34) return;
                if (delta < 0) {
                  setTestimonialSlideDir(1);
                  setActiveTestimonialIdx(
                    (prev) => (prev + 1) % testimonials.length
                  );
                } else {
                  setTestimonialSlideDir(-1);
                  setActiveTestimonialIdx(
                    (prev) =>
                      (prev - 1 + testimonials.length) % testimonials.length
                  );
                }
              }}
              onTouchCancel={() => {
                testimonialTouchStartX.current = null;
                testimonialTouchStartY.current = null;
                testimonialIsHorizontalDrag.current = false;
                setTestimonialDragX(0);
              }}
            >
              {testimonials.map((t, idx) => {
                let offset = idx - activeTestimonialIdx;
                if (offset > 1) offset -= testimonials.length;
                if (offset < -1) offset += testimonials.length;
                const isCenter = offset === 0;
                const isDragging = testimonialDragX !== 0;

                // Rasio drag (-1 s/d 1) agar seluruh kartu fisik ikut bergeser mengikuti jari
                const dragRatio = testimonialDragX / 210;
                const baseShiftPct = isCenter
                  ? -50
                  : offset < 0
                  ? -77
                  : -23;
                const dragShiftPx = isCenter
                  ? testimonialDragX * 0.78
                  : testimonialDragX * 0.42;
                const scaleVal = isCenter
                  ? Math.max(0.86, 1 - Math.abs(dragRatio) * 0.14)
                  : Math.min(0.95, 0.85 + Math.abs(dragRatio) * 0.08);
                const translateY = isCenter ? 0 : 12;
                const rotateY = isCenter
                  ? dragRatio * -7
                  : offset < 0
                  ? 9
                  : -9;

                // Z-index bertingkat agar kartu yang berputar lewat belakang selalu mulus tanpa menimpa kartu depan
                const cardZIndex = isCenter
                  ? 30
                  : (testimonialSlideDir === 1 && offset === -1) ||
                    (testimonialSlideDir === -1 && offset === 1)
                  ? 20
                  : 10;

                return (
                  <div
                    key={t.name}
                    role="button"
                    tabIndex={0}
                    data-no-reveal
                    onClick={() => {
                      if (!isCenter) {
                        setTestimonialSlideDir(offset > 0 ? 1 : -1);
                        setActiveTestimonialIdx(idx);
                      }
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && !isCenter) {
                        e.preventDefault();
                        setTestimonialSlideDir(offset > 0 ? 1 : -1);
                        setActiveTestimonialIdx(idx);
                      }
                    }}
                    style={{
                      zIndex: cardZIndex,
                      transform: `translate3d(calc(${baseShiftPct}% + ${dragShiftPx}px), ${translateY}px, 0) scale(${scaleVal}) rotateY(${rotateY}deg)`,
                      opacity: isCenter ? 1 : 0.72,
                      transition: isDragging
                        ? "none"
                        : "transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease, box-shadow 420ms ease, border-color 420ms ease",
                      willChange: "transform, opacity",
                    }}
                    className={`apple-card absolute top-0 left-1/2 w-[75%] min-h-[268px] flex flex-col justify-between rounded-3xl p-5 ${
                      isCenter
                        ? "shadow-[0_20px_48px_rgba(0,113,227,0.15)] border-[#0071E3]/35"
                        : "cursor-pointer hover:opacity-85"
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

            // Smooth Carousel Controls & Pill Indicators
            <div className="mt-3 flex flex-col items-center gap-2">
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  aria-label="Ulasan sebelumnya"
                  onClick={() => {
                    setTestimonialSlideDir(-1);
                    setActiveTestimonialIdx(
                      (prev) =>
                        (prev - 1 + testimonials.length) % testimonials.length
                    );
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
                >
                  <svg
                    className="h-3.5 w-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15.75 19.5L8.25 12l7.5-7.5"
                    />
                  </svg>
                </button>

                <div className="flex items-center justify-center gap-2">
                  {testimonials.map((t, idx) => {
                    const active = idx === activeTestimonialIdx;
                    return (
                      <button
                        key={t.name}
                        type="button"
                        aria-label={`Lihat ulasan ${t.name}`}
                        onClick={() => {
                          let diff = idx - activeTestimonialIdx;
                          if (diff > 1) diff -= testimonials.length;
                          if (diff < -1) diff += testimonials.length;
                          setTestimonialSlideDir(diff >= 0 ? 1 : -1);
                          setActiveTestimonialIdx(idx);
                        }}
                        className={`h-2 rounded-full transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                          active
                            ? "w-7 bg-[#0071E3]"
                            : "w-2 bg-[#D2D2D7] hover:bg-[#86868B]"
                        }`}
                      />
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-label="Ulasan berikutnya"
                  onClick={() => {
                    setTestimonialSlideDir(1);
                    setActiveTestimonialIdx(
                      (prev) => (prev + 1) % testimonials.length
                    );
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
                >
                  <svg
                    className="h-3.5 w-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8.25 4.5l7.5 7.5-7.5 7.5"
                    />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          // Desktop: 3-Column Grid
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
      */}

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
