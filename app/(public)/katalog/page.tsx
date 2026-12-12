"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { IphoneVisual } from "@/components/public/IphoneVisual";
import { Footer } from "@/components/public/Footer";
import { CameraIcon } from "@/components/ui/Icons";
import {
  Branch,
  CatalogUnitGroup,
  IphoneUnit,
  PriceVariant,
  enrichBranchWithUnits,
  enrichIphoneUnit,
  formatRupiah,
  groupCatalogUnits,
  sortCatalogGroupsByPopularAndPromo,
} from "@/lib/public-data";
import { useCatalogRealtime } from "@/lib/use-catalog-realtime";

function CatalogContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const initialKota = searchParams.get("kota") || "Semua";
  const initialBranchId =
    searchParams.get("branch") || searchParams.get("branch_id") || "";
  const initialModel = searchParams.get("model") || "Semua Model";

  const [units, setUnits] = useState<IphoneUnit[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [prevParamsKey, setPrevParamsKey] = useState<string>(searchParamsKey);
  const [selectedKota, setSelectedKota] = useState<string>(initialKota);
  const [selectedBranchId, setSelectedBranchId] =
    useState<string>(initialBranchId);
  const [selectedFilter, setSelectedFilter] = useState<string>(initialModel);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<string>("popular");
  const [sortDropdownOpen, setSortDropdownOpen] = useState<boolean>(false);
  const sortDropdownRef = useRef<HTMLDivElement>(null);

  // Sinkronisasi filter cabang ke URL query params agar tetap tersimpan saat halaman di-refresh
  const applyBranchSelection = useCallback(
    (nextKota: string, nextBranchId: string) => {
      setSelectedKota(nextKota);
      setSelectedBranchId(nextBranchId);

      const params = new URLSearchParams(searchParams.toString());
      params.delete("branch_id");
      if (nextKota === "Semua" && !nextBranchId) {
        params.delete("kota");
        params.delete("branch");
      } else {
        if (nextKota && nextKota !== "Semua") {
          params.set("kota", nextKota);
        } else {
          params.delete("kota");
        }
        if (nextBranchId) {
          params.set("branch", nextBranchId);
        } else {
          params.delete("branch");
        }
      }
      const nextQuery = params.toString();
      const nextUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
      router.replace(nextUrl, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  // Sinkronisasi filter jika query parameter URL berubah (tanpa setState di useEffect)
  if (prevParamsKey !== searchParamsKey) {
    setPrevParamsKey(searchParamsKey);
    const kotaParam = searchParams.get("kota");
    const branchParam =
      searchParams.get("branch") ?? searchParams.get("branch_id");
    const modelParam = searchParams.get("model");
    setSelectedKota(kotaParam || "Semua");
    setSelectedBranchId(branchParam || "");
    if (modelParam) setSelectedFilter(modelParam);
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        sortDropdownRef.current &&
        !sortDropdownRef.current.contains(e.target as Node)
      ) {
        setSortDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const loadCatalog = useCallback(async (silent = false) => {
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

      const rawIphones: IphoneUnit[] = Array.isArray(iphonesRes?.data)
        ? iphonesRes.data
        : [];
      const allVariants: PriceVariant[] = Array.isArray(variantsRes?.data)
        ? variantsRes.data
        : [];
      const rawBranches: Branch[] = Array.isArray(branchesRes?.data)
        ? branchesRes.data
        : [];

      const activeIphones = rawIphones.filter((u) => u.status !== "nonaktif");
      const enrichedUnits = activeIphones.map((u) =>
        enrichIphoneUnit(u, allVariants)
      );
      const enrichedBranches = rawBranches.map((b) =>
        enrichBranchWithUnits(b, activeIphones)
      );

      setUnits(enrichedUnits);
      setBranches(enrichedBranches);
    } catch (err) {
      console.error("Failed to fetch catalog from database:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalog(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCatalog]);

  // Supabase Realtime: pembaruan unit, varian harga/diskon, cabang, dan transaksi langsung tampil tanpa refresh
  useCatalogRealtime(
    () => {
      void loadCatalog(true);
    },
    {
      channelName: "public-katalog-realtime",
      includeRentals: true,
    }
  );

  const sortOptions = [
    { value: "popular", label: "Urutkan: Terlaris & Promo" },
    { value: "price_asc", label: "Harga: Terendah" },
    { value: "price_desc", label: "Harga: Tertinggi" },
    { value: "battery", label: "Battery Health Tertinggi" },
  ];

  const filterTabs = [
    { id: "Tersedia Hari Ini", label: "Tersedia Hari Ini" },
    { id: "Promo Diskon", label: "Promo Diskon" },
  ];

  const filteredGroups = useMemo<CatalogUnitGroup[]>(() => {
    const filtered = units.filter((unit) => {
      // Branch ID filter
      if (selectedBranchId) {
        if (unit.branch_id !== selectedBranchId) return false;
      }

      // Branch / Kota filter
      if (selectedKota !== "Semua") {
        const unitKota =
          unit.branches?.kota ||
          branches.find((b) => b.id === unit.branch_id)?.kota ||
          "";
        const unitCabang =
          unit.branches?.nama_cabang ||
          branches.find((b) => b.id === unit.branch_id)?.nama_cabang ||
          "";
        if (
          unitKota.toLowerCase() !== selectedKota.toLowerCase() &&
          unitCabang.toLowerCase() !== selectedKota.toLowerCase()
        ) {
          return false;
        }
      }

      // Category filter
      if (
        selectedFilter === "Tersedia Hari Ini" ||
        selectedFilter === "Siap Hari Ini"
      ) {
        if (unit.status !== "aktif") return false;
      } else if (selectedFilter === "Promo Diskon") {
        const hasPromo =
          Boolean(unit.has_active_promo) ||
          (unit.discount_percent && unit.discount_percent > 0) ||
          (unit.highlight_badge &&
            (unit.highlight_badge.toLowerCase().includes("diskon") ||
              unit.highlight_badge.toLowerCase().includes("promo")));
        if (!hasPromo) return false;
      } else if (selectedFilter !== "Semua Model") {
        const baseSeries = selectedFilter
          .replace(/\s*Series$/i, "")
          .toLowerCase();
        const unitTarget = `${unit.tipe} ${unit.nama_unit}`.toLowerCase();
        if (!unitTarget.includes(baseSeries)) {
          return false;
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const haystack = `${unit.nama_unit} ${unit.tipe} ${unit.storage} ${
          unit.warna
        } ${unit.deskripsi || ""} ${unit.branches?.nama_cabang || ""} ${
          unit.branches?.kota || ""
        }`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const grouped = groupCatalogUnits(filtered);

    if (sortBy === "popular") {
      return sortCatalogGroupsByPopularAndPromo(grouped);
    }

    return [...grouped].sort((a, b) => {
      const ua = a.primaryUnit;
      const ub = b.primaryUnit;
      if (sortBy === "price_asc") {
        return (
          (ua.price_per_day ?? Number.MAX_SAFE_INTEGER) -
          (ub.price_per_day ?? Number.MAX_SAFE_INTEGER)
        );
      }
      if (sortBy === "price_desc") {
        return (ub.price_per_day || 0) - (ua.price_per_day || 0);
      }
      if (sortBy === "battery") {
        const maxBhA = Math.max(
          ...a.units.map(
            (u) => parseInt((u.battery_health || "").replace(/\D/g, ""), 10) || 0
          )
        );
        const maxBhB = Math.max(
          ...b.units.map(
            (u) => parseInt((u.battery_health || "").replace(/\D/g, ""), 10) || 0
          )
        );
        return maxBhB - maxBhA;
      }
      return (ua.display_order || 0) - (ub.display_order || 0);
    });
  }, [
    units,
    branches,
    selectedBranchId,
    selectedKota,
    selectedFilter,
    searchQuery,
    sortBy,
  ]);

  return (
    <div className="relative flex flex-col">
      <div className="page-curtain-layer rounded-b-[28px] sm:rounded-b-[36px]">
      {/* TOP HEADER & SEARCH SECTION */}
      <section className="bg-white pt-8 pb-12 border-b border-[#D2D2D7]/50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {/* Branch Hub Selector Pill Bar (Single-row compact on mobile) */}
          <div className="flex justify-center mb-8 sm:mb-10">
            <div className="inline-flex flex-nowrap items-center gap-1 sm:gap-1.5 max-w-full overflow-x-auto no-scrollbar rounded-full bg-[#F5F5F7] p-1 sm:p-1.5 border border-[#D2D2D7]/60">
              <button
                type="button"
                onClick={() => applyBranchSelection("Semua", "")}
                className={`shrink-0 whitespace-nowrap inline-flex items-center rounded-full px-2.5 py-1 sm:px-4 sm:py-1.5 text-[10.5px] sm:text-[12px] font-semibold transition-all duration-300 cursor-pointer ${
                  selectedKota === "Semua" && !selectedBranchId
                    ? "bg-[#0071E3] text-white shadow-xs"
                    : "text-[#6E6E73] hover:text-[#1D1D1F]"
                }`}
              >
                <span className="sm:hidden">Semua</span>
                <span className="hidden sm:inline">Semua Cabang</span>
              </button>

              {branches.map((branch) => {
                const active =
                  selectedBranchId === branch.id ||
                  (!selectedBranchId &&
                    selectedKota.toLowerCase() === branch.kota.toLowerCase());
                return (
                  <button
                    key={branch.id}
                    type="button"
                    onClick={() => {
                      if (active) {
                        applyBranchSelection("Semua", "");
                      } else {
                        applyBranchSelection(branch.kota, branch.id);
                      }
                    }}
                    className={`shrink-0 whitespace-nowrap inline-flex items-center rounded-full px-2.5 py-1 sm:px-4 sm:py-1.5 text-[10.5px] sm:text-[12px] font-semibold transition-all duration-300 cursor-pointer ${
                      active
                        ? "bg-[#0071E3] text-white shadow-xs"
                        : "text-[#6E6E73] hover:text-[#1D1D1F]"
                    }`}
                  >
                    {branch.kota || branch.nama_cabang}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title & Subtitle */}
          <div className="mx-auto max-w-2xl text-center space-y-3 mb-10">
            <span className="inline-flex items-center rounded-full bg-[#E8F2FF] px-3.5 py-1 text-[10.5px] font-bold uppercase tracking-widest text-[#0071E3]">
              KATALOG IPHONE
            </span>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#1D1D1F]">
              Temukan iPhone Pilihanmu.
            </h1>
            <p className="text-[14.5px] text-[#6E6E73]">
              Lihat berbagai pilihan iPhone yang tersedia dan pilih unit sesuai kebutuhan serta jadwal penyewaanmu.
            </p>
          </div>

          {/* Search & Filter Container */}
          <div className="rounded-3xl bg-[#F5F5F7] p-4 sm:p-5 border border-[#D2D2D7]/60 space-y-3.5">
            <div className="flex flex-col sm:flex-row gap-3">
              {/* Search Bar */}
              <div className="relative flex-1">
                <svg
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#86868B]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari model iPhone, kapasitas, warna..."
                  className="w-full rounded-2xl bg-white pl-11 pr-4 py-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none focus:ring-2 focus:ring-[#0071E3]/15 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-[#86868B] hover:text-[#1D1D1F]"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Custom Styled Sort Dropdown */}
              <div ref={sortDropdownRef} className="relative sm:w-64">
                <button
                  type="button"
                  onClick={() => setSortDropdownOpen((prev) => !prev)}
                  aria-label="Urutkan katalog"
                  className={`flex w-full items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 text-[13px] font-medium text-[#1D1D1F] border transition-all cursor-pointer ${
                    sortDropdownOpen
                      ? "border-[#0071E3] ring-2 ring-[#0071E3]/15"
                      : "border-[#D2D2D7]/70 hover:border-[#0071E3]/50"
                  }`}
                >
                  <span className="truncate">
                    {sortOptions.find((o) => o.value === sortBy)?.label ||
                      "Urutkan: Terpopuler"}
                  </span>
                  <svg
                    className={`h-4 w-4 shrink-0 text-[#86868B] transition-transform duration-200 ${
                      sortDropdownOpen ? "rotate-180 text-[#0071E3]" : ""
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                {sortDropdownOpen && (
                  <div className="absolute right-0 z-30 mt-2 w-full rounded-2xl bg-white/95 backdrop-blur-xl p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.12)] border border-[#D2D2D7]/80 space-y-1">
                    {sortOptions.map((option) => {
                      const isSelected = sortBy === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setSortBy(option.value);
                            setSortDropdownOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#E8F2FF] font-semibold text-[#0071E3]"
                              : "text-[#1D1D1F] hover:bg-[#F5F5F7]"
                          }`}
                        >
                          <span>{option.label}</span>
                          {isSelected && (
                            <span className="text-[12px] font-bold text-[#0071E3]">
                              ✓
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {filterTabs.map((tab) => {
                const active = selectedFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      setSelectedFilter(active ? "Semua Model" : tab.id)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-semibold transition-all duration-200 cursor-pointer ${
                      active
                        ? "bg-[#0071E3] text-white shadow-xs"
                        : "bg-white text-[#1D1D1F] hover:bg-[#E8F2FF] hover:text-[#0071E3] border border-[#D2D2D7]/60"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* CATALOG GRID & BANNERS */}
      <section className="bg-[#F5F5F7] py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="overflow-hidden rounded-[22px] sm:rounded-[28px] bg-white border border-[#D2D2D7]/50 animate-pulse flex flex-col"
                >
                  <div className="h-44 sm:h-[260px] lg:h-[280px] w-full bg-[#F5F5F7]" />
                  <div className="p-3 sm:p-5 space-y-2.5 sm:space-y-3">
                    <div className="h-3 sm:h-3.5 w-1/2 rounded bg-[#F5F5F7]" />
                    <div className="h-4 sm:h-5 w-2/3 rounded bg-[#F5F5F7]" />
                    <div className="h-3.5 sm:h-4 w-full rounded bg-[#F5F5F7]" />
                    <div className="pt-2.5 sm:pt-3 border-t border-[#F5F5F7] space-y-2.5 sm:space-y-3">
                      <div className="h-5 sm:h-6 w-1/2 rounded bg-[#F5F5F7]" />
                      <div className="h-8 sm:h-10 w-full rounded-full bg-[#E8F2FF]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="apple-card rounded-3xl bg-white p-12 text-center">
              <p className="text-lg font-bold text-[#1D1D1F]">
                {units.length === 0
                  ? "Belum ada unit iPhone di database"
                  : "Unit tidak ditemukan"}
              </p>
              <p className="mt-1 text-sm text-[#6E6E73]">
                {units.length === 0
                  ? "Data katalog unit iPhone akan otomatis tampil begitu ditambahkan ke tabel iphones di database."
                  : "Coba ubah kata kunci pencarian atau pilih filter cabang lainnya."}
              </p>
              {units.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    applyBranchSelection("Semua", "");
                    setSelectedFilter("Semua Model");
                    setSearchQuery("");
                  }}
                  className="mt-5 inline-flex items-center rounded-full bg-[#0071E3] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0077ED]"
                >
                  Reset Filter Katalog
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
              {filteredGroups.map((group) => {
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
                    className={`group flex flex-col overflow-hidden rounded-[22px] sm:rounded-[28px] p-0 cursor-pointer hover:-translate-y-0.5 ${
                      hasDiscount ? "apple-card-promo" : "apple-card bg-white"
                    }`}
                  >
                    {/* Full-Bleed Tall Product Image Area (Zero Padding) + Top Overlay Badges */}
                    <div
                      className={`relative flex h-44 sm:h-[260px] lg:h-[280px] w-full items-center justify-center overflow-hidden p-0 ${
                        unit.image_url
                          ? "catalog-photo-stage"
                          : hasDiscount
                          ? "bg-white/70"
                          : "bg-[#F5F5F7]"
                      }`}
                    >
                      {/* Top-Left Status/Promo & Top-Right Branch Overlay Badges */}
                      <div className="pointer-events-none absolute top-2 sm:top-3 inset-x-2 sm:inset-x-3 z-10 flex items-center justify-between gap-1.5 sm:gap-2">
                        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                          <span
                            className={`inline-flex items-center rounded-full px-2 sm:px-3 py-0.5 sm:py-1 text-[8.5px] sm:text-[10.5px] font-semibold tracking-wide truncate ${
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
                            <span className="catalog-badge-branch inline-flex items-center rounded-full px-1.5 sm:px-2.5 py-0.5 sm:py-1 text-[8px] sm:text-[10px] font-semibold shrink-0">
                              {group.totalStock} Unit
                            </span>
                          )}
                        </div>

                        {branchLabel && (
                          <span className="catalog-badge-branch inline-flex items-center rounded-full px-2 sm:px-2.5 py-0.5 sm:py-1 text-[8px] sm:text-[10.5px] font-medium max-w-[44%] truncate">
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

                    {/* Bottom Card Info, Price & CTA */}
                    <div className="flex flex-1 flex-col justify-between p-3 sm:p-5">
                      <div>
                        {/* Storage, Battery Health & Multi-Color Swatches */}
                        {group.totalStock > 1 ? (
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[9.5px] sm:text-[11.5px] font-medium text-[#6E6E73] mb-1 sm:mb-1.5">
                            <span className="inline-flex items-center gap-1">
                              {group.uniqueColors.slice(0, 5).map((c) => (
                                <span
                                  key={c.unitId}
                                  title={c.warna}
                                  className="h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full border border-black/20 shadow-inner"
                                  style={{ backgroundColor: c.colorHex }}
                                />
                              ))}
                            </span>
                            <span className="truncate">
                              {group.uniqueStorages.join(" / ")} •{" "}
                              {group.totalStock} Unit
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-[9.5px] sm:text-[11.5px] font-medium text-[#6E6E73] mb-0.5 sm:mb-1">
                            <span className="truncate">
                              {unit.storage} • BH {unit.battery_health}
                              {unit.warna ? ` • ${unit.warna}` : ""}
                            </span>
                          </div>
                        )}

                        {/* Unit Title */}
                        <h2 className="text-[14.5px] sm:text-[20px] font-bold tracking-tight text-[#1D1D1F] group-hover:text-[#0071E3] transition-colors leading-snug truncate">
                          {unit.nama_unit}
                        </h2>

                        {unit.deskripsi && (
                          <p className="mt-1 sm:mt-1.5 line-clamp-2 text-[10.5px] sm:text-[12.5px] leading-relaxed text-[#6E6E73]">
                            {unit.deskripsi}
                          </p>
                        )}
                      </div>

                      {/* Bottom Price & Full-Width Detail CTA */}
                      <div
                        className={`mt-3 sm:mt-5 pt-2.5 sm:pt-4 border-t ${
                          hasDiscount
                            ? "border-[#0071E3]/15"
                            : "border-[#F5F5F7]"
                        }`}
                      >
                        {unit.original_price_per_day &&
                        unit.price_per_day &&
                        unit.original_price_per_day > unit.price_per_day ? (
                          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mb-0.5">
                            <span className="text-[9.5px] sm:text-[12px] font-medium line-through decoration-[#86868B]/80 decoration-[1.5px] text-[#86868B]">
                              {formatRupiah(unit.original_price_per_day)}
                            </span>
                            {unit.discount_percent && (
                              <span className="rounded-full bg-[#E8F2FF] px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[10px] font-bold text-[#0071E3]">
                                -{unit.discount_percent}%
                              </span>
                            )}
                          </div>
                        ) : null}

                        <div className="mb-2.5 sm:mb-3.5 flex flex-wrap items-baseline gap-x-1 gap-y-0">
                          <span
                            className={`text-[15px] sm:text-[22px] font-bold tracking-tight ${
                              hasDiscount ? "text-[#0071E3]" : "text-[#1D1D1F]"
                            }`}
                          >
                            {unit.price_per_day
                              ? formatRupiah(unit.price_per_day)
                              : "Hubungi Kami"}
                          </span>
                          {unit.price_per_day && (
                            <span className="text-[9.5px] sm:text-[12px] text-[#86868B]">
                              / {unit.display_variant_name || "hari"}
                            </span>
                          )}
                        </div>

                        <span className="flex w-full items-center justify-center gap-1.5 sm:gap-2 rounded-full bg-[#0071E3] group-hover:bg-[#0077ED] py-2 sm:py-2.5 text-[11px] sm:text-[13px] font-semibold text-white shadow-xs transition-all duration-200">
                          <span className="sm:hidden">Detail Unit</span>
                          <span className="hidden sm:inline">
                            Lihat Detail Unit
                          </span>
                          <span className="transition-transform duration-200 group-hover:translate-x-0.5">
                            →
                          </span>
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* BUSINESS & PRODUCTION LEASE CARD */}
          <div className="mt-12 rounded-[28px] apple-deep-blue-banner p-7 sm:p-9 text-white shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3] shadow-sm">
                <CameraIcon className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[10.5px] font-bold uppercase tracking-widest text-sky-300">
                  UNTUK BISNIS &amp; PRODUKSI
                </p>
                <h3 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Butuh sewa jangka panjang (&gt;14 hari)?
                </h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-white/80">
                  Cocok untuk kebutuhan shooting, produksi konten, dokumentasi wedding, liputan acara, maupun kegiatan kantor.
                  Durasi penyewaan dan harga dapat didiskusikan bersama tim kami sesuai kebutuhan.
                </p>
              </div>
            </div>

            <Link
              href="/tentang-kami#proteksi"
              className="shrink-0 inline-flex items-center justify-center rounded-full bg-white hover:bg-[#E8F2FF] px-5 py-3 text-[12.5px] font-semibold text-[#0071E3] transition-colors"
            >
              Konsultasikan Paket Khusus
            </Link>
          </div>
        </div>
      </section>
      </div>

      <Footer />
    </div>
  );
}

export default function KatalogPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F5F7] py-16 text-center text-sm text-[#6E6E73]">
          Memuat katalog unit Sewa iPhone...
        </div>
      }
    >
      <CatalogContent />
    </Suspense>
  );
}
