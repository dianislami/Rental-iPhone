"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { IphoneVisual } from "@/components/public/IphoneVisual";
import { AdminDropdown } from "@/components/ui/AdminDropdown";
import {
  ConfirmActionModal,
  NotificationPopup,
} from "@/components/ui/ConfirmModal";
import {
  BarChartIcon,
  BatteryIcon,
  CalendarIcon,
  CameraIcon,
  DownloadIcon,
  EditIcon,
  EyeIcon,
  EyeOffIcon,
  LogOutIcon,
  MailIcon,
  MapPinIcon,
  PlusIcon,
  ReceiptIcon,
  RefreshCwIcon,
  SmartphoneIcon,
  StarIcon,
  StoreIcon,
  TargetIcon,
  TrashIcon,
  TrendingUpIcon,
  UserIcon,
  WalletIcon,
  WhatsAppIcon,
} from "@/components/ui/Icons";
import { AdminSurveyStatsView } from "@/components/admin/AdminSurveyStatsView";
import { AdminMonthlyStatsSection } from "@/components/admin/AdminMonthlyStatsSection";
import { ProofGalleryModal } from "@/components/admin/ProofUploadField";
import {
  AutoReplyBubble,
  WaCtaCard,
} from "@/components/chat/ChatRichBlocks";
import {
  buildWaCtaMessage,
  getAutoReply,
  parseWaCtaMessage,
} from "@/lib/chat-autoreply";
import {
  formatChatDateDivider,
  formatChatDateKey,
  formatChatDateTime,
  playChatNotificationSound,
} from "@/lib/chat-sound";
import {
  broadcastContactPhoneUpdate,
  toWaNumber,
  useContactPhone,
} from "@/lib/use-contact-phone";
import { useLockedChatViewport } from "@/lib/use-mobile-chat-viewport";
import { exportCashflowToExcel } from "@/lib/excel-export";
import {
  formatRupiah,
  getBranchDisplayName,
  groupCatalogUnits,
  isBranchArchived,
  validateWhatsAppNumber,
} from "@/lib/public-data";
import {
  AdminChatConversation,
  AdminChatMessage,
  AdminProfile,
  Branch,
  CustomerSurveyRecord,
  extractRentalFine,
  getRentalCancellationBreakdown,
  getRentalRecognizedIncome,
  normalizeProofAttachments,
  ProofAttachment,
  ProofBucket,
  ExpenseRecord,
  formatShortDateId,
  getInitials,
  IphoneUnit,
  RentalTransaction,
} from "@/lib/admin-types";

// ======================================================
// TAB 3: KATALOG PERANGKAT (Reference Image 7)
// ======================================================
interface AdminKatalogTabProps {
  branches: Branch[];
  iphones: IphoneUnit[];
  onRefresh: () => void;
  onSelectUnit: (unit: IphoneUnit) => void;
}

export function AdminKatalogTab({
  branches,
  iphones,
  onRefresh,
  onSelectUnit,
}: AdminKatalogTabProps) {
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [selectedFilter, setSelectedFilter] = useState<string>("Semua Model");
  const [search, setSearch] = useState<string>("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const filterTabs = ["Tersedia Hari Ini", "Promo Diskon"];

  const filteredUnits = useMemo(() => {
    return iphones.filter((u) => {
      if (u.status === "nonaktif") return false;
      if (selectedBranchId !== "all" && u.branch_id !== selectedBranchId) {
        return false;
      }
      if (selectedFilter === "Tersedia Hari Ini") {
        if (u.status !== "aktif") return false;
      } else if (selectedFilter === "Promo Diskon") {
        const hasPromo =
          (u.discount_percent && u.discount_percent > 0) ||
          (u.highlight_badge &&
            (u.highlight_badge.toLowerCase().includes("diskon") ||
              u.highlight_badge.toLowerCase().includes("promo")));
        if (!hasPromo) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${u.nama_unit} ${u.tipe} ${u.storage} ${u.warna}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [iphones, selectedBranchId, selectedFilter, search]);

  const groupedGridUnits = useMemo(
    () => groupCatalogUnits(filteredUnits),
    [filteredUnits]
  );

  return (
    <div className="space-y-6">
      {/* Top Preview Mode Notice Banner (Selalu sebaris di HP maupun Desktop) */}
      <div className="rounded-2xl bg-white border border-[#D2D2D7]/70 px-3 sm:px-4 py-2.5 sm:py-3 flex flex-nowrap items-center justify-between gap-2.5 sm:gap-3 shadow-2xs">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <span className="shrink-0 flex h-7 w-7 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
            <EyeIcon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 truncate sm:whitespace-normal text-[11px] sm:text-[12px] leading-snug">
            <span className="font-bold text-[#1D1D1F]">
              Mode Pratinjau Publik (Read-Only)
            </span>
            <span className="hidden sm:inline mx-2 text-[#D2D2D7]">•</span>
            <span className="hidden sm:inline text-[#6E6E73]">
              Tampilan ini identik 100% dengan yang dilihat oleh calon penyewa
              di website utama
            </span>
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            title="Sinkronkan ulang"
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] text-[#0071E3] hover:text-white transition-colors cursor-pointer"
          >
            <RefreshCwIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Title & Branch Hub Pills (Single-row compact on mobile) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <h1 className="text-xl sm:text-3xl font-bold text-[#1D1D1F]">
          Katalog Perangkat
        </h1>

        <div className="inline-flex flex-nowrap items-center gap-1 sm:gap-1.5 max-w-full overflow-x-auto no-scrollbar rounded-full bg-white p-1 sm:p-1.5 border border-[#D2D2D7]/60 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setSelectedBranchId("all")}
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 sm:px-4 sm:py-1.5 text-[10.5px] sm:text-[12px] font-semibold transition-all cursor-pointer ${
              selectedBranchId === "all"
                ? "bg-[#0071E3] text-white shadow-2xs"
                : "text-[#6E6E73] hover:text-[#1D1D1F]"
            }`}
          >
            <span className="sm:hidden">Semua</span>
            <span className="hidden sm:inline">Semua Cabang</span>
          </button>

          {branches
            .filter((b) => !isBranchArchived(b))
            .map((b) => {
            const active = selectedBranchId === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  setSelectedBranchId(active ? "all" : b.id)
                }
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 sm:px-4 sm:py-1.5 text-[10.5px] sm:text-[12px] font-semibold transition-all cursor-pointer ${
                  active
                    ? "bg-[#0071E3] text-white shadow-2xs"
                    : "text-[#6E6E73] hover:text-[#1D1D1F]"
                }`}
              >
                {b.kota || getBranchDisplayName(b)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Filter Container (Matches Public Catalog: Tersedia Hari Ini & Promo Diskon) */}
      <div className="rounded-3xl bg-white p-4 border border-[#D2D2D7]/60 space-y-3 shadow-2xs">
        <div className="relative">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#86868B]"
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
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari model iPhone, kapasitas, warna..."
            className="w-full rounded-2xl bg-[#F5F5F7] pl-10 pr-4 py-2.5 text-[12.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {filterTabs.map((tab) => {
              const active = selectedFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() =>
                    setSelectedFilter(active ? "Semua Model" : tab)
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 sm:px-4 py-1.5 text-[11.5px] sm:text-[12px] font-semibold transition-all cursor-pointer ${
                    active
                      ? "bg-[#0071E3] text-white shadow-xs"
                      : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF] hover:text-[#0071E3]"
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* Grid / List View Switcher */}
          <div
            role="group"
            aria-label="Tampilan katalog"
            className="inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] p-1 border border-[#D2D2D7]/60"
          >
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-pressed={viewMode === "grid"}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-all cursor-pointer ${
                viewMode === "grid"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "text-[#6E6E73] hover:text-[#1D1D1F]"
              }`}
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-pressed={viewMode === "list"}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-all cursor-pointer ${
                viewMode === "list"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "text-[#6E6E73] hover:text-[#1D1D1F]"
              }`}
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <circle cx="4" cy="6" r="1" fill="currentColor" />
                <circle cx="4" cy="12" r="1" fill="currentColor" />
                <circle cx="4" cy="18" r="1" fill="currentColor" />
              </svg>
              <span>List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Device Cards: 2-Column Mobile Grid (3-Col Desktop) OR Compact List View */}
      {filteredUnits.length === 0 ? (
        <div className="apple-card rounded-3xl bg-white p-12 text-center">
          <p className="text-[15px] font-bold text-[#1D1D1F]">
            Tidak ada perangkat yang cocok dengan filter
          </p>
        </div>
      ) : viewMode === "list" ? (
        <div className="space-y-2.5 sm:space-y-3">
          {filteredUnits.map((unit) => (
            <div
              key={unit.id}
              onClick={() => onSelectUnit(unit)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectUnit(unit);
                }
              }}
              className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3 sm:p-4 flex items-center gap-3 sm:gap-4 cursor-pointer"
            >
              <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl bg-[#F5F5F7] p-2">
                <IphoneVisual
                  model={unit.tipe || unit.nama_unit}
                  colorName={unit.warna}
                  colorHex={unit.color_hex}
                  imageUrl={unit.image_url}
                  variant="card"
                  className="h-full w-full"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-[13.5px] sm:text-[16px] font-bold text-[#1D1D1F] truncate">
                    {unit.nama_unit}
                  </h3>
                  {unit.highlight_badge && (
                    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider bg-[#0071E3] text-white">
                      {unit.highlight_badge}
                    </span>
                  )}
                </div>

                <p className="text-[11px] sm:text-[12px] text-[#86868B] truncate">
                  {unit.storage} • {unit.warna} • {unit.branches?.kota || "Aceh"}
                </p>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10px] font-semibold text-[#1D1D1F]">
                    <BatteryIcon className="h-3 w-3 text-[#0071E3]" />
                    <span>{unit.battery_health}</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                      unit.status === "perawatan"
                        ? "bg-amber-50 text-amber-700 border-amber-200/80"
                        : unit.status === "nonaktif"
                        ? "bg-red-50 text-red-700 border-red-200/80"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200/70"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        unit.status === "perawatan"
                          ? "bg-amber-500"
                          : unit.status === "nonaktif"
                          ? "bg-red-500"
                          : "bg-emerald-500"
                      }`}
                    />
                    {unit.status === "aktif"
                      ? "Unit Siap"
                      : unit.status === "perawatan"
                      ? "Perawatan"
                      : "Nonaktif"}
                  </span>
                </div>
              </div>

              <div className="shrink-0 flex flex-col sm:flex-row sm:items-center items-end gap-2 sm:gap-4">
                <div className="text-right">
                  {unit.original_price_per_day &&
                    unit.price_per_day &&
                    unit.original_price_per_day > unit.price_per_day && (
                      <div className="flex items-center justify-end gap-1 mb-0.5">
                        <span className="text-[10px] sm:text-[11px] font-medium line-through decoration-[#86868B]/80 text-[#86868B]">
                          {formatRupiah(unit.original_price_per_day)}
                        </span>
                        {unit.discount_percent && (
                          <span className="rounded-full bg-[#E8F2FF] px-1.5 py-0.5 text-[9px] font-bold text-[#0071E3]">
                            -{unit.discount_percent}%
                          </span>
                        )}
                      </div>
                    )}
                  <p className="text-[13.5px] sm:text-[16px] font-bold text-[#1D1D1F] whitespace-nowrap">
                    {unit.price_per_day
                      ? formatRupiah(unit.price_per_day)
                      : "Belum Diatur"}
                  </p>
                  {unit.price_per_day && (
                    <p className="text-[10px] text-[#86868B]">
                      / {unit.display_variant_name || "hari"}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectUnit(unit);
                  }}
                  className="hidden sm:inline-flex rounded-full bg-[#F5F5F7] hover:bg-[#0071E3] px-4 py-2 text-[12px] font-semibold text-[#1D1D1F] hover:text-white transition-colors cursor-pointer"
                >
                  Detail →
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
          {groupedGridUnits.map((group) => {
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
              <div
                key={group.groupKey}
                onClick={() => onSelectUnit(unit)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectUnit(unit);
                  }
                }}
                className={`group flex flex-col overflow-hidden rounded-2xl sm:rounded-[28px] p-0 cursor-pointer hover:-translate-y-0.5 ${
                  hasDiscount ? "apple-card-promo" : "apple-card bg-white"
                }`}
              >
                {/* Full-Bleed Tall Product Image Area (Zero Padding) + Top Overlay Badges */}
                <div
                  className={`relative flex h-44 sm:h-[255px] w-full items-center justify-center overflow-hidden p-0 ${
                    unit.image_url
                      ? "catalog-photo-stage"
                      : hasDiscount
                      ? "bg-white/70"
                      : "bg-[#F5F5F7]"
                  }`}
                >
                  <div className="pointer-events-none absolute top-2 sm:top-3 inset-x-2 sm:inset-x-3 z-10 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 min-w-0">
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
                          ? unit.status === "perawatan"
                            ? "Perawatan"
                            : "Nonaktif"
                          : displayBadge || "Tersedia"}
                      </span>

                      {group.totalStock > 1 && (
                        <span className="catalog-badge-branch inline-flex items-center rounded-full px-1.5 sm:px-2.5 py-0.5 sm:py-1 text-[8px] sm:text-[10px] font-semibold shrink-0">
                          {group.totalStock} Unit
                        </span>
                      )}
                    </div>

                    {branchLabel && (
                      <span className="catalog-badge-branch inline-flex items-center rounded-full px-2 sm:px-2.5 py-0.5 sm:py-1 text-[8px] sm:text-[10px] font-medium max-w-[44%] truncate">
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
                <div className="flex flex-1 flex-col justify-between p-3 sm:p-5">
                  <div>
                    {group.totalStock > 1 ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] sm:text-[11px] font-medium text-[#6E6E73] mb-1">
                        <span className="inline-flex items-center gap-1">
                          {group.uniqueColors.slice(0, 5).map((c) => (
                            <span
                              key={c.unitId}
                              title={c.warna}
                              className="h-2.5 w-2.5 rounded-full border border-black/20"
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
                      <p className="text-[9.5px] sm:text-[11px] font-medium text-[#6E6E73] truncate mb-0.5 sm:mb-1">
                        {unit.storage} • BH {unit.battery_health}
                        {unit.warna ? ` • ${unit.warna}` : ""}
                      </p>
                    )}
                    <h3 className="text-[14px] sm:text-[19px] font-bold tracking-tight text-[#1D1D1F] group-hover:text-[#0071E3] transition-colors truncate">
                      {unit.nama_unit}
                    </h3>
                    {unit.deskripsi && (
                      <p className="mt-1 line-clamp-2 text-[10.5px] sm:text-[12.5px] leading-relaxed text-[#6E6E73]">
                        {unit.deskripsi}
                      </p>
                    )}
                  </div>

                  {/* Price & Action */}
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
                      <div className="flex flex-wrap items-center gap-1 mb-0.5">
                        <span className="text-[9.5px] sm:text-[11.5px] font-medium line-through decoration-[#86868B]/80 text-[#86868B]">
                          {formatRupiah(unit.original_price_per_day)}
                        </span>
                        {unit.discount_percent && (
                          <span className="rounded-full bg-[#E8F2FF] px-1.5 py-0.5 text-[8.5px] sm:text-[10px] font-bold text-[#0071E3]">
                            -{unit.discount_percent}%
                          </span>
                        )}
                      </div>
                    ) : null}
                    <div className="mb-2.5 sm:mb-3.5 flex flex-wrap items-baseline gap-1">
                      <span
                        className={`text-[14px] sm:text-[21px] font-bold tracking-tight truncate ${
                          hasDiscount ? "text-[#0071E3]" : "text-[#1D1D1F]"
                        }`}
                      >
                        {unit.price_per_day
                          ? formatRupiah(unit.price_per_day)
                          : "Belum Diatur"}
                      </span>
                      {unit.price_per_day && (
                        <span className="text-[9.5px] sm:text-[11.5px] text-[#86868B]">
                          / {unit.display_variant_name || "hari"}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectUnit(unit);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#0071E3] hover:bg-[#0077ED] py-2 sm:py-2.5 text-[11px] sm:text-[13px] font-semibold text-white transition-all cursor-pointer"
                    >
                      <span>Lihat Detail Unit</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ======================================================
// TAB 5: ARUS KAS & LAPORAN KEUANGAN (Reference Image 8)
// ======================================================
interface AdminKeuanganTabProps {
  branches: Branch[];
  rentals: RentalTransaction[];
  expenses: ExpenseRecord[];
  onAddExpense: () => void;
  onEditExpense: (expense: ExpenseRecord) => void;
  onDeleteExpense: (expenseId: string) => void;
}

interface CashflowEntry {
  id: string;
  dateStr: string;
  timestamp: number;
  branchId: string;
  branchName: string;
  title: string;
  subtitle: string;
  type: "income" | "expense";
  amount: number;
  rawExpense?: ExpenseRecord;
  proofs: ProofAttachment[];
  proofBucket: ProofBucket;
}

export function AdminKeuanganTab({
  branches,
  rentals,
  expenses,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}: AdminKeuanganTabProps) {
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [filterType, setFilterType] = useState<"all" | "income" | "expense">(
    "all"
  );
  const [page, setPage] = useState<number>(1);
  const [pageSizeOption, setPageSizeOption] = useState<string>("10");
  const [viewingProofs, setViewingProofs] = useState<{
    title: string;
    subtitle: string;
    bucket: ProofBucket;
    proofs: ProofAttachment[];
  } | null>(null);

  // Build unified cashflow entries
  const {
    entriesWithBalance,
    totalIncome,
    totalExpense,
    incomeCount,
    expenseCount,
  } = useMemo(() => {
    const list: CashflowEntry[] = [];

    // 1. Income from rentals (including optional fines & 25% retained cancellation fee)
    rentals.forEach((r) => {
      const incomeVal = getRentalRecognizedIncome(r);
      if (incomeVal <= 0) return;

      const dStr = (r.tanggal_pengambilan || r.created_at.slice(0, 10)).slice(
        0,
        10
      );
      if (selectedBranchId !== "all" && r.branch_id !== selectedBranchId)
        return;
      if (dateFrom && dStr < dateFrom) return;
      if (dateTo && dStr > dateTo) return;

      const bKota =
        r.branches?.kota ||
        branches.find((b) => b.id === r.branch_id)?.kota ||
        "Aceh";
      const { fineAmount } = extractRentalFine(r);
      const isCancelled = r.status_sewa === "dibatalkan";
      const cancelInfo = isCancelled
        ? getRentalCancellationBreakdown(r)
        : null;

      list.push({
        id: `inc-${r.id}`,
        dateStr: dStr,
        timestamp: new Date(r.created_at || `${dStr}T12:00:00`).getTime(),
        branchId: r.branch_id,
        branchName: bKota,
        title: isCancelled
          ? `Potongan Batal 25% - ${r.iphones?.nama_unit || "Unit iPhone"} ${
              r.iphones?.storage || ""
            }`.trim()
          : `Sewa ${r.iphones?.nama_unit || "Unit iPhone"} ${
              r.iphones?.storage || ""
            }`.trim(),
        subtitle: isCancelled
          ? `Penyewa: ${r.customers?.nama || "-"} • Dibatalkan (Refund ${formatRupiah(
              cancelInfo?.refundAmount || 0
            )})${fineAmount > 0 ? ` • +Denda ${formatRupiah(fineAmount)}` : ""}`
          : `Penyewa: ${r.customers?.nama || "-"} • ${
              r.price_variants?.nama_varian || "Harian"
            }${fineAmount > 0 ? ` • +Denda ${formatRupiah(fineAmount)}` : ""}`,
        type: "income",
        amount: incomeVal,
        proofs: normalizeProofAttachments(r.bukti_pembayaran, "rental-proofs"),
        proofBucket: "rental-proofs",
      });
    });

    // 2. Expenses from expenses table
    expenses.forEach((e) => {
      const dStr = (e.tanggal || e.created_at.slice(0, 10)).slice(0, 10);
      if (selectedBranchId !== "all" && e.branch_id !== selectedBranchId)
        return;
      if (dateFrom && dStr < dateFrom) return;
      if (dateTo && dStr > dateTo) return;

      const bKota =
        e.branches?.kota ||
        branches.find((b) => b.id === e.branch_id)?.kota ||
        "Aceh";

      list.push({
        id: `exp-${e.id}`,
        dateStr: dStr,
        timestamp: new Date(e.created_at || `${dStr}T12:00:00`).getTime(),
        branchId: e.branch_id,
        branchName: bKota,
        title: e.keterangan || "Pengeluaran Operasional Cabang",
        subtitle: `PIC • ${bKota}`,
        type: "expense",
        amount: Number(e.nominal) || 0,
        rawExpense: e,
        proofs: normalizeProofAttachments(
          e.bukti_pengeluaran,
          "expense-proofs"
        ),
        proofBucket: "expense-proofs",
      });
    });

    // Sort oldest to newest first to compute running balance (Saldo Akumulasi)
    list.sort((a, b) => a.timestamp - b.timestamp);

    let runningBalance = 0;
    let incSum = 0;
    let expSum = 0;
    let incCnt = 0;
    let expCnt = 0;

    const withBal = list.map((item) => {
      if (item.type === "income") {
        runningBalance += item.amount;
        incSum += item.amount;
        incCnt += 1;
      } else {
        runningBalance -= item.amount;
        expSum += item.amount;
        expCnt += 1;
      }
      return {
        ...item,
        runningBalance,
      };
    });

    // Reverse so newest is on top
    withBal.reverse();

    return {
      entriesWithBalance: withBal,
      totalIncome: incSum,
      totalExpense: expSum,
      incomeCount: incCnt,
      expenseCount: expCnt,
    };
  }, [rentals, expenses, branches, selectedBranchId, dateFrom, dateTo]);

  const filteredEntries = useMemo(() => {
    if (filterType === "all") return entriesWithBalance;
    return entriesWithBalance.filter((e) => e.type === filterType);
  }, [entriesWithBalance, filterType]);

  const numericPageSize =
    pageSizeOption === "all"
      ? Math.max(1, filteredEntries.length)
      : Number(pageSizeOption) || 10;
  const totalPages =
    pageSizeOption === "all"
      ? 1
      : Math.max(1, Math.ceil(filteredEntries.length / numericPageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedEntries =
    pageSizeOption === "all"
      ? filteredEntries
      : filteredEntries.slice(
          (safePage - 1) * numericPageSize,
          safePage * numericPageSize
        );

  const displayedIncome = filterType === "expense" ? 0 : totalIncome;
  const displayedExpense = filterType === "income" ? 0 : totalExpense;
  const displayedIncomeCount = filterType === "expense" ? 0 : incomeCount;
  const displayedExpenseCount = filterType === "income" ? 0 : expenseCount;
  const netCashflow = displayedIncome - displayedExpense;
  const expenseRatio =
    displayedIncome > 0
      ? ((displayedExpense / displayedIncome) * 100).toFixed(1)
      : "0.0";

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedBranchId !== "all") {
      const br = branches.find((b) => b.id === selectedBranchId);
      parts.push(br ? getBranchDisplayName(br) : "Cabang Terpilih");
    } else {
      parts.push("Semua Cabang");
    }
    if (dateFrom && dateTo) {
      parts.push(`${formatShortDateId(dateFrom)} – ${formatShortDateId(dateTo)}`);
    } else if (dateFrom) {
      parts.push(`Mulai ${formatShortDateId(dateFrom)}`);
    } else if (dateTo) {
      parts.push(`Sampai ${formatShortDateId(dateTo)}`);
    }
    if (filterType === "income") parts.push("Pemasukan Saja");
    if (filterType === "expense") parts.push("Pengeluaran Saja");
    return parts.join(" • ");
  }, [branches, selectedBranchId, dateFrom, dateTo, filterType]);

  async function handleExportExcel() {
    const selectedBranchObj =
      selectedBranchId === "all"
        ? null
        : branches.find((b) => b.id === selectedBranchId) || null;
    const branchLabel = selectedBranchObj
      ? getBranchDisplayName(selectedBranchObj)
      : "Semua Cabang";
    const typeSuffix =
      filterType === "income"
        ? " - Pemasukan"
        : filterType === "expense"
        ? " - Pengeluaran"
        : "";

    await exportCashflowToExcel({
      entries: filteredEntries,
      filterLabel: `${branchLabel}${typeSuffix}`,
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
            Arus Kas &amp; Laporan Keuangan
          </h1>
        </div>

        <button
          type="button"
          onClick={onAddExpense}
          className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-5 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          <span>Input Pengeluaran</span>
        </button>
      </div>

      {/* Global Top Filter & Export Bar (Memengaruhi seluruh ringkasan card, statistik, & buku kas) */}
      <div className="apple-card rounded-3xl bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <AdminDropdown
              variant="pill"
              value={selectedBranchId}
              icon={<StoreIcon className="h-3.5 w-3.5" />}
              onChange={(val) => {
                setSelectedBranchId(val);
                setPage(1);
              }}
              options={[
                { value: "all", label: "Semua Cabang" },
                ...branches.map((b) => ({
                  value: b.id,
                  label: `${getBranchDisplayName(b)}${
                    isBranchArchived(b) ? " (Arsip)" : ""
                  }`,
                })),
              ]}
            />

            {/* Rentang Tanggal Filter */}
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full bg-[#F5F5F7] border border-[#D2D2D7]/70 px-3.5 py-1.5 text-[12px]">
              <CalendarIcon className="h-3.5 w-3.5 text-[#0071E3] shrink-0" />
              <span className="text-[11px] font-semibold text-[#6E6E73]">
                Dari
              </span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                aria-label="Tanggal Mulai"
                className="bg-transparent text-[12px] font-semibold text-[#1D1D1F] focus:outline-none cursor-pointer"
              />
              <span className="text-[#86868B]">–</span>
              <span className="text-[11px] font-semibold text-[#6E6E73]">
                Sampai
              </span>
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                aria-label="Tanggal Akhir"
                className="bg-transparent text-[12px] font-semibold text-[#1D1D1F] focus:outline-none cursor-pointer"
              />
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom("");
                    setDateTo("");
                    setPage(1);
                  }}
                  className="ml-1 rounded-full bg-white hover:bg-[#E8F2FF] px-2 py-0.5 text-[10.5px] font-bold text-[#0071E3] transition-colors cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Type Sub-Tabs */}
            <div className="inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] p-1">
              {(
                [
                  { id: "all", label: "Semua" },
                  { id: "income", label: "Pemasukan Saja" },
                  { id: "expense", label: "Pengeluaran Saja" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setFilterType(t.id);
                    setPage(1);
                  }}
                  className={`rounded-full px-3.5 py-1 text-[11.5px] font-semibold transition-all cursor-pointer ${
                    filterType === t.id
                      ? "bg-white text-[#0071E3] shadow-2xs"
                      : "text-[#6E6E73] hover:text-[#1D1D1F]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] px-4 py-2 text-[12px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] transition-colors cursor-pointer"
            >
              <DownloadIcon className="h-4 w-4 text-[#0071E3]" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F5F5F7] text-[11.5px] text-[#6E6E73]">
          <span>
            Filter Aktif:{" "}
            <strong className="text-[#1D1D1F]">{activeFilterSummary}</strong>
          </span>
          {(selectedBranchId !== "all" ||
            dateFrom ||
            dateTo ||
            filterType !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSelectedBranchId("all");
                setDateFrom("");
                setDateTo("");
                setFilterType("all");
                setPage(1);
              }}
              className="text-[11px] font-semibold text-[#0071E3] hover:underline cursor-pointer"
            >
              Reset Semua Filter
            </button>
          )}
        </div>
      </div>

      {/* 3 Financial Summary Cards (Mengikuti filter aktif di atas halaman) */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {/* Card 1: Pemasukan */}
        <div className="apple-card rounded-3xl bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[14px] font-bold uppercase tracking-widest text-[#0071E3]">
                  TOTAL PEMASUKAN
                </p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                <TrendingUpIcon className="h-4.5 w-4.5" />
              </span>
            </div>

            <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-[#0071E3]">
              +{formatRupiah(displayedIncome)}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-[#F5F5F7] flex items-center justify-between text-[11.5px]">
            <span className="text-[#6E6E73]">Total Transaksi Masuk</span>
            <span className="rounded-full bg-[#E8F2FF] px-2.5 py-0.5 font-bold text-[#0071E3]">
              {displayedIncomeCount} Transaksi
            </span>
          </div>
        </div>

        {/* Card 2: Pengeluaran */}
        <div className="apple-card rounded-3xl bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[14px] font-bold uppercase tracking-widest text-red-600">
                  TOTAL PENGELUARAN
                </p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                <ReceiptIcon className="h-4.5 w-4.5" />
              </span>
            </div>

            <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-red-600">
              -{formatRupiah(displayedExpense)}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-[#F5F5F7] flex items-center justify-between text-[11.5px]">
            <span className="text-[#6E6E73]">Catatan Beban Keluar</span>
            <span className="rounded-full bg-red-50 px-2.5 py-0.5 font-bold text-red-600">
              {displayedExpenseCount} Catatan
            </span>
          </div>
        </div>

        {/* Card 3: Saldo Bersih */}
        <div className="rounded-3xl apple-deep-blue-banner p-6 text-white flex flex-col justify-between shadow-md">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[14px] font-bold uppercase tracking-widest text-sky-300">
                  SALDO BERSIH (NET CASHFLOW)
                </p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                <WalletIcon className="h-4.5 w-4.5" />
              </span>
            </div>

            <p className="mt-2.5 text-2xl sm:text-3xl font-bold text-white">
              {formatRupiah(netCashflow)}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-[11.5px]">
            <span className="text-white/80">Rasio Efisiensi Beban</span>
            <span className="font-bold text-sky-300">{expenseRatio}%</span>
          </div>
        </div>
      </div>

      {/* Statistik & Tren Pendapatan Bulanan (Sinkron dengan filter cabang atas; tetap tampil di Dashboard juga) */}
      <AdminMonthlyStatsSection
        branches={branches}
        rentals={rentals}
        expenses={expenses}
        externalBranchId={selectedBranchId}
      />

      {/* Ledger Table */}
      <div className="apple-card rounded-3xl bg-white">
        {/* Table Header */}
        <div className="p-5 border-b border-[#F5F5F7] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="inline-flex items-center gap-2 text-[15px] font-bold text-[#1D1D1F]">
              <WalletIcon className="h-4.5 w-4.5 text-[#0071E3]" />
              <span>Buku Kas &amp; Riwayat Arus Kas</span>
            </h3>
            <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#6E6E73]">
              {paginatedEntries.length} Ditampilkan dari{" "}
              {filteredEntries.length}
            </span>
          </div>

          <AdminDropdown
            variant="pill"
            align="right"
            value={pageSizeOption}
            onChange={(val) => {
              setPageSizeOption(val);
              setPage(1);
            }}
            options={[
              { value: "10", label: "Tampilkan: 10 Data" },
              { value: "20", label: "Tampilkan: 20 Data" },
              { value: "50", label: "Tampilkan: 50 Data" },
              { value: "all", label: "Tampilkan: Semua" },
            ]}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#F5F5F7] text-[10.5px] font-bold uppercase tracking-wider text-[#86868B]">
                <th className="py-4 px-5">Tanggal &amp; Waktu</th>
                <th className="py-4 px-4">Cabang Outlet</th>
                <th className="py-4 px-4">Deskripsi Transaksi</th>
                <th className="py-4 px-4 text-right">Pemasukan (Income)</th>
                <th className="py-4 px-4 text-right">Pengeluaran (Expense)</th>
                <th className="py-4 px-5 text-right">Saldo Akumulasi</th>
                <th className="py-4 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F5F7] text-[12.5px]">
              {paginatedEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-12 text-center text-[#86868B]"
                  >
                    Belum ada catatan arus kas pada filter ini.
                  </td>
                </tr>
              ) : (
                paginatedEntries.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[#F5F5F7]/50 transition-colors"
                  >
                    <td className="py-4 px-5 whitespace-nowrap">
                      <p className="font-semibold text-[#1D1D1F]">
                        {formatShortDateId(item.dateStr)}
                      </p>
                      <p className="text-[11px] text-[#86868B]">
                        {item.type === "income" ? "Sistem Sewa" : "Jurnal Kas"}
                      </p>
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3 py-1 text-[11px] font-semibold text-[#1D1D1F]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3]" />
                        {item.branchName}
                      </span>
                    </td>

                    <td className="py-4 px-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-[#1D1D1F]">{item.title}</p>
                        {item.proofs.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setViewingProofs({
                                title:
                                  item.type === "expense"
                                    ? `Bukti Pengeluaran — ${item.title}`
                                    : `Bukti Pembayaran — ${item.title}`,
                                subtitle: `${formatShortDateId(
                                  item.dateStr
                                )} • ${item.branchName} • ${formatRupiah(
                                  item.amount
                                )}`,
                                bucket: item.proofBucket,
                                proofs: item.proofs,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-2 py-0.5 text-[10px] font-bold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                          >
                            <CameraIcon className="h-3 w-3" />
                            <span>{item.proofs.length} Bukti</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[#86868B] mt-0.5">
                        {item.subtitle}
                      </p>
                    </td>

                    <td className="py-4 px-4 text-right font-bold text-[#0071E3] whitespace-nowrap">
                      {item.type === "income"
                        ? `+${formatRupiah(item.amount)}`
                        : "—"}
                    </td>

                    <td className="py-4 px-4 text-right font-bold text-red-600 whitespace-nowrap">
                      {item.type === "expense"
                        ? `-${formatRupiah(item.amount)}`
                        : "—"}
                    </td>

                    <td className="py-4 px-5 text-right font-semibold text-[#1D1D1F] whitespace-nowrap">
                      {formatRupiah(item.runningBalance)}
                    </td>

                    <td className="py-4 px-4 text-right whitespace-nowrap">
                      {item.rawExpense ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditExpense(item.rawExpense!)}
                            title="Edit Pengeluaran"
                            className="inline-flex items-center justify-center rounded-lg bg-[#E8F2FF] hover:bg-[#0071E3] p-1.5 text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                          >
                            <EditIcon className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteExpense(item.rawExpense!.id)}
                            title="Hapus Pengeluaran"
                            className="inline-flex items-center justify-center rounded-lg bg-[#E8F2FF] hover:bg-red-500 p-1.5 text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#86868B]">Auto</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-5 py-4 border-t border-[#F5F5F7] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#6E6E73]">
          <span>
            Menampilkan{" "}
            <strong className="text-[#1D1D1F]">
              {paginatedEntries.length}
            </strong>{" "}
            dari{" "}
            <strong className="text-[#1D1D1F]">{filteredEntries.length}</strong>{" "}
            catatan transaksi
          </span>

          {pageSizeOption !== "all" && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg bg-[#F5F5F7] px-3 py-1 text-[11.5px] font-semibold text-[#1D1D1F] disabled:opacity-40 cursor-pointer"
              >
                ‹
              </button>
              <span className="rounded-lg bg-[#0071E3] px-3 py-1 text-[11.5px] font-bold text-white">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg bg-[#F5F5F7] px-3 py-1 text-[11.5px] font-semibold text-[#1D1D1F] disabled:opacity-40 cursor-pointer"
              >
                ›
              </button>
            </div>
          )}
        </div>
      </div>

      <ProofGalleryModal
        open={Boolean(viewingProofs)}
        title={viewingProofs?.title || "Bukti Transaksi"}
        subtitle={viewingProofs?.subtitle}
        bucket={viewingProofs?.bucket || "expense-proofs"}
        proofs={viewingProofs?.proofs || []}
        onClose={() => setViewingProofs(null)}
      />
    </div>
  );
}

// ======================================================
// TAB 6: LIVE CHAT & SURVEI PENGUNJUNG (Database Chat & Surveys)
// ======================================================
interface AdminLiveChatTabProps {
  adminPhone?: string | null;
  onCreateRentalFromChat?: (conversationId: string) => void;
  onUnreadCountChange?: (count: number) => void;
}

const CATALOG_TAG_REGEX =
  /^\[KATALOG_PRODUK\]([\s\S]*?)\[\/KATALOG_PRODUK\]\n?([\s\S]*)$/;

export function AdminLiveChatTab({
  adminPhone,
  onUnreadCountChange,
}: AdminLiveChatTabProps) {
  const { waNumber: fallbackWaNumber } = useContactPhone();
  const activeWaPhone =
    adminPhone && adminPhone.trim()
      ? toWaNumber(adminPhone)
      : fallbackWaNumber;
  const [showStatsPage, setShowStatsPage] = useState(false);
  const [mobileInboxOpen, setMobileInboxOpen] = useState(false);
  const [conversations, setConversations] = useState<AdminChatConversation[]>(
    []
  );
  const [surveys, setSurveys] = useState<CustomerSurveyRecord[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AdminChatMessage[]>([]);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "closed">(
    "all"
  );
  const [confirmToggleConv, setConfirmToggleConv] =
    useState<AdminChatConversation | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [visitorIsTyping, setVisitorIsTyping] = useState(false);
  const [unreadConvIds, setUnreadConvIds] = useState<Set<string>>(new Set());
  const [incomingNotif, setIncomingNotif] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const seenVisitorMsgIdsRef = useRef<Set<string>>(new Set());
  const initialMsgSyncedRef = useRef<boolean>(false);
  const typingChannelRef = useRef<ReturnType<
    ReturnType<typeof createClient>["channel"]
  > | null>(null);
  const adminTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const visitorTypingClearRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const loadConversationsAndSurveys = useCallback(async () => {
    try {
      const [convRes, surveyRes] = await Promise.all([
        fetch("/api/chat-conversations", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/customer-surveys", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
      ]);

      if (convRes?.success && Array.isArray(convRes.data)) {
        const sortedConvs: AdminChatConversation[] = [...convRes.data].sort(
          (a, b) =>
            new Date(b.updated_at || b.created_at).getTime() -
            new Date(a.updated_at || a.created_at).getTime()
        );
        setConversations(sortedConvs);
        if (!selectedConvId && sortedConvs.length > 0) {
          setSelectedConvId(sortedConvs[0].id);
        }
      }
      if (surveyRes?.success && Array.isArray(surveyRes.data)) {
        setSurveys(surveyRes.data);
      }

      // Check unread visitor messages across all conversations
      const supabase = createClient();
      const { data: unreadRows } = await supabase
        .from("chat_messages")
        .select("id, conversation_id")
        .eq("sender_type", "visitor")
        .eq("is_read", false);

      if (Array.isArray(unreadRows)) {
        const nextUnreadSet = new Set<string>();
        unreadRows.forEach((row) => {
          if (row.conversation_id && row.conversation_id !== selectedConvId) {
            nextUnreadSet.add(row.conversation_id);
          }
        });
        setUnreadConvIds(nextUnreadSet);
        onUnreadCountChange?.(nextUnreadSet.size);
      }
    } catch {
      // Ignore network errors
    }
  }, [selectedConvId, onUnreadCountChange]);

  const loadConversationMessages = useCallback(
    async (convId: string) => {
      try {
        const res = await fetch(`/api/chat-conversations/${convId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && Array.isArray(json.data?.messages)) {
          const sortedMsgs: AdminChatMessage[] = [...json.data.messages].sort(
            (a, b) =>
              new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime()
          );

          // Sound + visual notification when a new visitor message arrives
          const visitorMsgs = sortedMsgs.filter(
            (m) => m.sender_type === "visitor"
          );
          if (!initialMsgSyncedRef.current) {
            visitorMsgs.forEach((m) => seenVisitorMsgIdsRef.current.add(m.id));
            initialMsgSyncedRef.current = true;
          } else {
            const newlyArrived = visitorMsgs.filter(
              (m) => !seenVisitorMsgIdsRef.current.has(m.id)
            );
            if (newlyArrived.length > 0) {
              newlyArrived.forEach((m) =>
                seenVisitorMsgIdsRef.current.add(m.id)
              );
              playChatNotificationSound();
              setVisitorIsTyping(false);
              setIncomingNotif("Pesan baru masuk dari pengunjung Live Chat");
              setTimeout(() => {
                setIncomingNotif((prev) =>
                  prev === "Pesan baru masuk dari pengunjung Live Chat"
                    ? null
                    : prev
                );
              }, 3500);
            }
          }

          setMessages(sortedMsgs);

          // Mark unread visitor messages as read
          const unreadVisitorMsgs = sortedMsgs.filter(
            (m) => m.sender_type === "visitor" && !m.is_read
          );
          if (unreadVisitorMsgs.length > 0) {
            await Promise.all(
              unreadVisitorMsgs.map((um) =>
                fetch(`/api/chat-messages/${um.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ is_read: true }),
                }).catch(() => {})
              )
            );
            setUnreadConvIds((prev) => {
              const next = new Set(prev);
              next.delete(convId);
              onUnreadCountChange?.(next.size);
              return next;
            });
          }
        }
      } catch {
        // Ignore
      }
    },
    [onUnreadCountChange]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadConversationsAndSurveys();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConversationsAndSurveys]);

  // Reset initial sync marker when switching conversation so switching doesn't replay chime
  useEffect(() => {
    initialMsgSyncedRef.current = false;
  }, [selectedConvId]);

  // Broadcast admin typing state to visitor
  const emitAdminTyping = useCallback((isTyping: boolean) => {
    if (!typingChannelRef.current) return;
    typingChannelRef.current
      .send({
        type: "broadcast",
        event: "typing",
        payload: { role: "admin", isTyping },
      })
      .catch(() => {});
  }, []);

  function handleAdminReplyChange(val: string) {
    setReplyText(val);
    emitAdminTyping(val.trim().length > 0);
    if (adminTypingTimeoutRef.current) {
      clearTimeout(adminTypingTimeoutRef.current);
    }
    if (val.trim().length > 0) {
      adminTypingTimeoutRef.current = setTimeout(() => {
        emitAdminTyping(false);
      }, 2200);
    }
  }

  useEffect(() => {
    if (!selectedConvId) return;
    const initTimer = setTimeout(() => {
      void loadConversationMessages(selectedConvId);
    }, 0);

    const supabase = createClient();
    const channel = supabase
      .channel(`admin-chat-${selectedConvId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `conversation_id=eq.${selectedConvId}`,
        },
        () => {
          loadConversationMessages(selectedConvId);
          loadConversationsAndSurveys();
        }
      )
      .subscribe();

    const typingChannel = supabase
      .channel(`typing-room-${selectedConvId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload?.role === "visitor") {
          const active = Boolean(payload?.isTyping);
          setVisitorIsTyping(active);
          if (visitorTypingClearRef.current) {
            clearTimeout(visitorTypingClearRef.current);
          }
          if (active) {
            visitorTypingClearRef.current = setTimeout(() => {
              setVisitorIsTyping(false);
            }, 3200);
          }
        }
      })
      .subscribe();

    typingChannelRef.current = typingChannel;

    const interval = setInterval(() => {
      loadConversationMessages(selectedConvId);
      loadConversationsAndSurveys();
    }, 4500);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      if (adminTypingTimeoutRef.current) {
        clearTimeout(adminTypingTimeoutRef.current);
      }
      if (visitorTypingClearRef.current) {
        clearTimeout(visitorTypingClearRef.current);
      }
      typingChannelRef.current = null;
      supabase.removeChannel(channel);
      supabase.removeChannel(typingChannel);
    };
  }, [selectedConvId, loadConversationMessages, loadConversationsAndSurveys]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, visitorIsTyping]);

  const selectedConv = conversations.find((c) => c.id === selectedConvId);
  const selectedSurvey = surveys.find(
    (s) => s.conversation_id === selectedConvId
  );

  const filteredConversations = conversations.filter((c) =>
    statusFilter === "all" ? true : c.status === statusFilter
  );

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedConvId || !replyText.trim() || sending) return;

    emitAdminTyping(false);
    setSending(true);
    const text = replyText.trim();
    setReplyText("");

    try {
      const res = await fetch("/api/chat-messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: selectedConvId,
          message: text,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setMessages((prev) =>
          [...prev, json.data].sort(
            (a, b) =>
              new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime()
          )
        );
        loadConversationsAndSurveys();
      } else {
        setReplyText(text);
      }
    } catch {
      setReplyText(text);
    } finally {
      setSending(false);
    }
  }

  async function handleSendWaCta() {
    if (!selectedConvId || sending) return;

    emitAdminTyping(false);
    setSending(true);

    // Cari konteks produk terbaru dari chat pengunjung jika ada
    let latestCatalog: Record<string, string> | null = null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      const match = m.message.match(CATALOG_TAG_REGEX);
      if (match) {
        try {
          latestCatalog = JSON.parse(match[1]);
          break;
        } catch {
          // ignore
        }
      }
    }

    const prefillText = latestCatalog?.unit
      ? `Halo Admin Sewa iPhone, saya ingin melanjutkan pemesanan ${latestCatalog.unit}${
          latestCatalog.durasi ? ` (Paket ${latestCatalog.durasi})` : ""
        }${latestCatalog.cabang ? ` - ${latestCatalog.cabang}` : ""} dari Live Chat.`
      : "Halo Admin Sewa iPhone, saya ingin melanjutkan pemesanan sewa iPhone dari Live Chat.";

    const customNote = replyText.trim();
    const waPayloadMessage = buildWaCtaMessage(
      {
        phone: activeWaPhone,
        text: prefillText,
        label: "Lanjutkan Pemesanan via WhatsApp",
      },
      customNote || undefined
    );

    if (customNote) {
      setReplyText("");
    }

    try {
      const res = await fetch("/api/chat-messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: selectedConvId,
          message: waPayloadMessage,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setMessages((prev) =>
          [...prev, json.data].sort(
            (a, b) =>
              new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime()
          )
        );
        setIncomingNotif("Tombol WhatsApp berhasil dikirim ke pengunjung.");
        setTimeout(() => {
          setIncomingNotif((prev) =>
            prev === "Tombol WhatsApp berhasil dikirim ke pengunjung."
              ? null
              : prev
          );
        }, 3000);
        loadConversationsAndSurveys();
      } else if (customNote) {
        setReplyText(customNote);
      }
    } catch {
      if (customNote) setReplyText(customNote);
    } finally {
      setSending(false);
    }
  }

  async function handleToggleConversationStatus(conv: AdminChatConversation) {
    if (conv.status === "open") {
      setConfirmToggleConv(conv);
      return;
    }
    await runToggleConversationStatus(conv);
  }

  async function runToggleConversationStatus(conv: AdminChatConversation) {
    const nextStatus = conv.status === "open" ? "closed" : "open";
    setTogglingStatus(true);
    try {
      const res = await fetch(`/api/chat-conversations/${conv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        loadConversationsAndSurveys();
      }
    } catch {
      // Ignore
    } finally {
      setTogglingStatus(false);
      setConfirmToggleConv(null);
    }
  }

  async function executeToggleConversationStatus() {
    if (!confirmToggleConv) return;
    await runToggleConversationStatus(confirmToggleConv);
  }

  const handleAdminChatViewportResize = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, []);

  const adminMobileViewportStyle = useLockedChatViewport(!showStatsPage, 64, {
    mobileOnlyMaxWidth: 1023,
    onViewportResize: handleAdminChatViewportResize,
  });

  if (showStatsPage) {
    return (
      <AdminSurveyStatsView
        surveys={surveys}
        onBack={() => setShowStatsPage(false)}
      />
    );
  }

  const conversationListContent = (
    <>
      <div className="shrink-0 flex items-center justify-between gap-2 pb-2.5 border-b border-[#F5F5F7]">
        <span className="text-[12.5px] font-bold text-[#1D1D1F]">
          Daftar Percakapan ({filteredConversations.length})
        </span>
        <div className="flex items-center gap-1 rounded-full bg-[#F5F5F7] p-0.5">
          {(["all", "open", "closed"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold capitalize cursor-pointer ${
                statusFilter === st
                  ? "bg-[#0071E3] text-white"
                  : "text-[#6E6E73]"
              }`}
            >
              {st === "all" ? "Semua" : st}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 space-y-2 overflow-y-auto custom-scrollbar pr-1">
        {filteredConversations.length === 0 ? (
          <p className="py-10 text-center text-[12.5px] text-[#86868B]">
            Belum ada percakapan masuk.
          </p>
        ) : (
          filteredConversations.map((c) => {
            const sv = surveys.find((s) => s.conversation_id === c.id);
            const active = selectedConvId === c.id;
            const hasUnread = unreadConvIds.has(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedConvId(c.id);
                  setVisitorIsTyping(false);
                  setMobileInboxOpen(false);
                }}
                className={`w-full text-left rounded-2xl p-3.5 transition-all border cursor-pointer ${
                  active
                    ? "border-[#0071E3] bg-[#E8F2FF]/50 shadow-2xs"
                    : "border-transparent bg-[#F5F5F7]/70 hover:bg-[#F5F5F7]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-bold text-[#1D1D1F] truncate">
                    {hasUnread && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#0071E3] shadow-xs" />
                    )}
                    <span className="truncate">
                      {sv
                        ? `${sv.pekerjaan} (${sv.domisili})`
                        : `Visitor #${c.id.slice(0, 6)}`}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase ${
                      c.status === "open"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-gray-200 text-gray-600"
                    }`}
                  >
                    {c.status === "open" && (
                      <span className="relative flex h-1.5 w-1.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#34D399] opacity-75" />
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#10B981]" />
                      </span>
                    )}
                    {c.status}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#6E6E73] truncate">
                  {sv
                    ? `${sv.tujuan_penyewaan} • Usia ${sv.rentang_usia}`
                    : "Belum mengisi survei"}
                </p>
                <p className="mt-1 text-[10px] text-[#86868B]">
                  ID: #{c.id.slice(0, 8)} •{" "}
                  {formatChatDateTime(c.updated_at || c.created_at)}
                </p>
              </button>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div
      style={adminMobileViewportStyle}
      className="fixed inset-x-0 top-16 bottom-0 z-20 bg-[#F5F5F7] p-2 sm:p-3 overscroll-none lg:static lg:z-auto lg:bg-transparent lg:p-0 lg:h-[calc(100dvh-7.5rem)] lg:min-h-[520px] flex flex-col gap-2 lg:gap-4 overflow-hidden"
    >
      <NotificationPopup
        message={incomingNotif}
        type="info"
        onClose={() => setIncomingNotif(null)}
      />

      {/* Compact Top Header (Ultra-compact on mobile so chatroom fills the screen) */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* Mobile Visitor List Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileInboxOpen(true)}
            className="lg:hidden relative inline-flex items-center gap-1.5 rounded-full bg-white border border-[#D2D2D7]/80 px-3 py-1.5 text-[12px] font-semibold text-[#1D1D1F] shadow-2xs cursor-pointer"
          >
            <UserIcon className="h-3.5 w-3.5 text-[#0071E3]" />
            <span>Pengunjung ({filteredConversations.length})</span>
            {unreadConvIds.size > 0 && (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0071E3] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#0071E3]" />
              </span>
            )}
          </button>

          <h1 className="hidden lg:block text-2xl font-bold text-[#1D1D1F] truncate">
            Live Chat
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200/70 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 shrink-0">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#34D399] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]" />
            </span>
            <span>Realtime Aktif</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowStatsPage(true)}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-3 sm:px-4 py-1.5 sm:py-2 text-[11.5px] sm:text-[12px] font-semibold text-white shadow-xs shadow-[#0071E3]/25 transition-all cursor-pointer"
          >
            <BarChartIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              Statistik &amp; Insight Survei ({surveys.length})
            </span>
            <span className="sm:hidden">Survei ({surveys.length})</span>
          </button>

          <button
            type="button"
            onClick={loadConversationsAndSurveys}
            title="Muat Ulang"
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11.5px] sm:text-[12px] font-semibold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
          >
            <RefreshCwIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Muat Ulang</span>
          </button>
        </div>
      </div>

      {/* Smooth Mobile Slide-Over Drawer for Visitor Selection (Always mounted for fluid transitions) */}
      <div
        aria-hidden={!mobileInboxOpen}
        className={`fixed inset-0 z-50 lg:hidden flex transition-opacity duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileInboxOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <button
          type="button"
          tabIndex={mobileInboxOpen ? 0 : -1}
          aria-label="Tutup daftar pengunjung"
          onClick={() => setMobileInboxOpen(false)}
          className={`fixed inset-0 bg-black/45 backdrop-blur-xs transition-opacity duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileInboxOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <div
          className={`relative z-10 w-[86vw] max-w-sm h-full bg-white p-4 flex flex-col gap-3 shadow-2xl border-r border-[#D2D2D7]/70 transition-transform duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
            mobileInboxOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="shrink-0 flex items-center justify-between pb-1">
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-bold text-[#1D1D1F]">
                Pilih Pengunjung
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Live
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileInboxOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] text-[#6E6E73] hover:text-[#0071E3] text-xs font-bold transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>
          {conversationListContent}
        </div>
      </div>

      {/* Workspace: Full-Screen Focused Chatroom on Mobile, Equal-Height 2-Column on Desktop */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 lg:gap-5">
        {/* Desktop Left Inbox List (4 cols — Exact Same Height as Right Panel) */}
        <div className="hidden lg:flex lg:col-span-4 h-full min-h-0 apple-card rounded-3xl bg-white p-4 flex-col gap-3 overflow-hidden">
          {conversationListContent}
        </div>

        {/* Right Chat Window (Full screen on Mobile, 8 cols on Desktop) */}
        <div className="flex-1 lg:col-span-8 h-full min-h-0 flex flex-col">
          {!selectedConv ? (
            <div className="h-full apple-card rounded-3xl bg-white p-8 sm:p-12 flex flex-col items-center justify-center text-center gap-4 text-[13px] text-[#86868B]">
              <p>
                Pilih salah satu percakapan untuk membuka pesan dan hasil survei
                pengunjung.
              </p>
              <button
                type="button"
                onClick={() => setMobileInboxOpen(true)}
                className="lg:hidden inline-flex items-center gap-2 rounded-full bg-[#0071E3] px-5 py-2.5 text-[12.5px] font-semibold text-white shadow-xs cursor-pointer"
              >
                <UserIcon className="h-4 w-4" />
                <span>Buka Daftar Pengunjung ({filteredConversations.length})</span>
              </button>
            </div>
          ) : (
            <div className="h-full min-h-0 apple-card flex flex-col rounded-2xl sm:rounded-3xl bg-white overflow-hidden">
              {/* Compact Sticky Chat & Survey Summary Header */}
              <div className="shrink-0 px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-[#F5F5F7] bg-white space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[11.5px] sm:text-[12px] font-bold text-[#0071E3]">
                      {selectedSurvey
                        ? getInitials(selectedSurvey.pekerjaan)
                        : "V"}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] sm:text-[13.5px] font-bold text-[#1D1D1F] truncate">
                        {selectedSurvey
                          ? `${selectedSurvey.pekerjaan} • ${selectedSurvey.domisili}`
                          : `Visitor #${selectedConv.id.slice(0, 8)}`}
                      </p>
                      <div className="flex items-center gap-2 text-[10.5px] sm:text-[11px] text-[#6E6E73]">
                        {selectedConv.status === "open" ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#34D399] opacity-75" />
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10B981]" />
                            </span>
                            <span>
                              {visitorIsTyping
                                ? "Sedang mengetik..."
                                : "Sesi Aktif"}
                            </span>
                          </span>
                        ) : (
                          <span>Sesi Ditutup</span>
                        )}
                        {selectedSurvey && (
                          <span className="hidden sm:inline">
                            • {selectedSurvey.jenis_kelamin},{" "}
                            {selectedSurvey.rentang_usia}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleToggleConversationStatus(selectedConv)
                    }
                    className="shrink-0 rounded-full bg-[#F5F5F7] hover:bg-red-50 px-3 sm:px-3.5 py-1.5 text-[10.5px] sm:text-[11px] font-semibold text-[#6E6E73] hover:text-red-600 transition-colors cursor-pointer"
                  >
                    {selectedConv.status === "open"
                      ? "Tutup Sesi"
                      : "Buka Kembali"}
                  </button>
                </div>

                {selectedSurvey && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap text-[10.5px]">
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-2.5 py-0.5 font-semibold text-[#1D1D1F]">
                      <MapPinIcon className="h-3 w-3 text-[#0071E3]" />
                      {selectedSurvey.domisili}
                    </span>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-2.5 py-0.5 font-semibold text-[#1D1D1F]">
                      <StarIcon className="h-3 w-3 text-[#0071E3]" />
                      {selectedSurvey.pengalaman_sewa}
                    </span>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] px-2.5 py-0.5 font-semibold text-[#0071E3]">
                      <TargetIcon className="h-3 w-3 text-[#0071E3]" />
                      {selectedSurvey.tujuan_penyewaan}
                    </span>
                    {selectedSurvey.tujuan_lainnya && (
                      <span className="shrink-0 rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[#6E6E73] truncate max-w-xs">
                        &ldquo;{selectedSurvey.tujuan_lainnya}&rdquo;
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Scrollable Messages Stream */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-3.5 sm:p-5 space-y-3.5">
                {messages.length === 0 ? (
                  <p className="py-16 text-center text-[12.5px] text-[#86868B]">
                    Belum ada pesan pada percakapan ini.
                  </p>
                ) : (
                  messages.map((m, idx) => {
                    const isAdmin = m.sender_type === "admin";
                    const { cta: waCta, text: afterCtaText } = parseWaCtaMessage(
                      m.message
                    );
                    const match = waCta ? null : m.message.match(CATALOG_TAG_REGEX);
                    let catalog: Record<string, string> | null = null;
                    let text = waCta ? afterCtaText : m.message;
                    if (match) {
                      try {
                        catalog = JSON.parse(match[1]);
                        text = (match[2] || "").trim();
                      } catch {
                        // fallback raw
                      }
                    }

                    const autoReply = !isAdmin ? getAutoReply(m.message) : null;

                    const msgDateKey = formatChatDateKey(m.created_at);
                    const prevDateKey =
                      idx > 0
                        ? formatChatDateKey(messages[idx - 1].created_at)
                        : "";
                    const showDateDivider =
                      msgDateKey && msgDateKey !== prevDateKey;

                    return (
                      <React.Fragment key={m.id}>
                        {showDateDivider && (
                          <div className="flex justify-center py-1">
                            <span className="rounded-full bg-[#F5F5F7] border border-[#D2D2D7]/60 px-3 py-0.5 text-[10.5px] font-semibold text-[#6E6E73]">
                              {formatChatDateDivider(m.created_at)}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex flex-col ${
                            isAdmin ? "items-end" : "items-start"
                          }`}
                        >
                          <div
                            className={`max-w-[80%] rounded-2xl px-4 py-3 text-[13px] ${
                              isAdmin
                                ? "rounded-br-xs bg-[#0071E3] text-white"
                                : "rounded-bl-xs bg-[#F5F5F7] text-[#1D1D1F]"
                            }`}
                          >
                            {waCta && (
                              <div className="mb-2">
                                <WaCtaCard cta={waCta} variant="admin" />
                              </div>
                            )}
                            {catalog && (
                              <div className="mb-2 rounded-xl bg-white p-3 text-[#1D1D1F] border border-[#D2D2D7]/60">
                                <p className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase text-[#0071E3] mb-1">
                                  <SmartphoneIcon className="h-3.5 w-3.5" />
                                  <span>KATALOG PRODUK DARI PENGUNJUNG</span>
                                </p>
                                <p className="text-[13px] font-bold">
                                  {catalog.unit}
                                </p>
                                <p className="text-[11px] text-[#6E6E73]">
                                  {catalog.storage} • {catalog.warna} • Paket{" "}
                                  {catalog.durasi} ({catalog.harga})
                                </p>
                                {(catalog.cabang || catalog.jadwal) && (
                                  <p className="inline-flex flex-wrap items-center gap-2 text-[10.5px] text-[#0071E3] mt-1 font-medium">
                                    <span className="inline-flex items-center gap-1">
                                      <MapPinIcon className="h-3 w-3" />
                                      {catalog.cabang}
                                    </span>
                                    <span>•</span>
                                    <span className="inline-flex items-center gap-1">
                                      <CalendarIcon className="h-3 w-3" />
                                      {catalog.jadwal}
                                    </span>
                                  </p>
                                )}
                              </div>
                            )}
                            {text && (
                              <p className="whitespace-pre-wrap">{text}</p>
                            )}
                          </div>
                          <span className="mt-1 px-1 text-[10px] text-[#86868B]">
                            {isAdmin ? "Admin" : "Pengunjung"} •{" "}
                            {formatChatDateTime(m.created_at)}
                          </span>
                        </div>

                        {/* Tampilkan pratinjau jawaban otomatis agar Admin tahu apa yang sudah dijawab asisten */}
                        {autoReply && (
                          <AutoReplyBubble
                            reply={autoReply}
                            variant="admin"
                            timeLabel={formatChatDateTime(m.created_at)}
                          />
                        )}
                      </React.Fragment>
                    );
                  })
                )}

                {/* Animated Visitor Typing Bubble */}
                {visitorIsTyping && (
                  <div className="flex items-start gap-2">
                    <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-xs bg-[#F5F5F7] border border-[#D2D2D7]/50 px-4 py-3">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce [animation-delay:-0.3s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce [animation-delay:-0.15s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce" />
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Reply Input + One-Click Send WhatsApp CTA Button */}
              <form
                onSubmit={handleSendReply}
                className="shrink-0 px-3 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:p-3.5 bg-[#F5F5F7] border-t border-[#D2D2D7]/60 flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={handleSendWaCta}
                  disabled={sending}
                  title="Kirim kartu tombol WhatsApp langsung ke pengunjung agar bisa redirect ke WA Admin"
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#25D366] hover:bg-[#1EBE5A] disabled:opacity-40 px-3.5 py-2.5 text-[12px] font-semibold text-white shadow-2xs transition-colors cursor-pointer"
                >
                  <WhatsAppIcon className="h-4 w-4 shrink-0 fill-white" />
                  <span className="hidden sm:inline">Kirim Tombol WA</span>
                </button>
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => handleAdminReplyChange(e.target.value)}
                  onFocus={() => {
                    setTimeout(() => {
                      messagesEndRef.current?.scrollIntoView({
                        behavior: "smooth",
                      });
                    }, 180);
                  }}
                  placeholder="Ketik balasan Admin (atau tekan Kirim Tombol WA)..."
                  className="flex-1 min-w-0 rounded-full bg-white px-4 py-2.5 text-[16px] sm:text-[13px] text-[#1D1D1F] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sending}
                  className="shrink-0 rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-40 px-5 py-2.5 text-[12.5px] font-semibold text-white cursor-pointer"
                >
                  Kirim
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(confirmToggleConv)}
        variant={confirmToggleConv?.status === "open" ? "danger" : "primary"}
        title={
          confirmToggleConv?.status === "open"
            ? "Konfirmasi Tutup Sesi Percakapan"
            : "Konfirmasi Buka Kembali Percakapan"
        }
        description={
          confirmToggleConv?.status === "open"
            ? "Apakah Anda yakin ingin menutup sesi percakapan Live Chat pengunjung ini?"
            : "Apakah Anda yakin ingin membuka kembali sesi percakapan Live Chat ini?"
        }
        confirmText={
          confirmToggleConv?.status === "open"
            ? "Ya, Tutup Sesi"
            : "Ya, Buka Kembali"
        }
        loading={togglingStatus}
        onConfirm={executeToggleConversationStatus}
        onCancel={() => setConfirmToggleConv(null)}
      />
    </div>
  );
}

// ======================================================
// TAB 7: PROFIL ADMIN (Reference Image 10)
// ======================================================
interface AdminProfilTabProps {
  admin: AdminProfile;
  branchesCount: number;
  onProfileUpdated: (updated: AdminProfile) => void;
  onLogout: () => void;
}

export function AdminProfilTab({
  admin,
  onProfileUpdated,
  onLogout,
}: AdminProfilTabProps) {
  const [editingProfile, setEditingProfile] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const [fullName, setFullName] = useState(admin.full_name || "");
  const [phone, setPhone] = useState(admin.phone || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmPasswordOpen, setConfirmPasswordOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) {
      setFeedback("⚠️ Nama lengkap admin wajib diisi.");
      return;
    }
    if (phone.trim()) {
      const waCheck = validateWhatsAppNumber(phone);
      if (!waCheck.valid) {
        setFeedback(`⚠️ ${waCheck.error || "Format nomor WhatsApp tidak valid."}`);
        return;
      }
    }
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
        })
        .eq("id", admin.id);

      if (error) {
        setFeedback(`⚠️ Gagal memperbarui profil: ${error.message}`);
      } else {
        onProfileUpdated({
          ...admin,
          full_name: fullName.trim(),
          phone: phone.trim() || null,
        });
        if (phone.trim()) {
          broadcastContactPhoneUpdate(phone.trim());
        }
        setEditingProfile(false);
        setFeedback(
          "✓ Profil admin & nomor narahubung website berhasil diperbarui."
        );
      }
    } catch {
      setFeedback("⚠️ Terjadi kesalahan saat menyimpan profil.");
    } finally {
      setSaving(false);
    }
  }

  function handleSavePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      setFeedback("⚠️ Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback("⚠️ Konfirmasi kata sandi tidak cocok dengan sandi baru.");
      return;
    }
    setConfirmPasswordOpen(true);
  }

  async function executeSavePassword() {
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        setFeedback(`⚠️ Gagal mengubah sandi: ${error.message}`);
      } else {
        setNewPassword("");
        setConfirmPassword("");
        setShowNewPass(false);
        setShowConfirmPass(false);
        setChangingPassword(false);
        setFeedback("✓ Kata sandi berhasil diperbarui.");
      }
    } catch {
      setFeedback("⚠️ Terjadi kesalahan saat mengubah kata sandi.");
    } finally {
      setSaving(false);
      setConfirmPasswordOpen(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl py-6 space-y-6">
      <NotificationPopup
        message={feedback}
        onClose={() => setFeedback(null)}
      />

      {/* Top Profile Identity Card */}
      <div className="apple-card rounded-[32px] bg-white p-8 sm:p-8 text-center space-y-4">
        <div className="relative mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-[#0071E3] to-[#00346B] text-2xl font-bold text-white shadow-lg">
          {getInitials(admin.full_name || admin.email)}
        </div>

        <div>
          <h1 className="text-2xl font-bold text-[#1D1D1F]">
            {admin.full_name || "Administrator Sewa iPhone"}
          </h1>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              setEditingProfile((p) => !p);
              setChangingPassword(false);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-6 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all"
          >
            <EditIcon className="h-3.5 w-3.5" />
            <span>Edit Profile</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setChangingPassword((p) => !p);
              setEditingProfile(false);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] px-6 py-2.5 text-[12.5px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] transition-colors"
          >
            <RefreshCwIcon className="h-3.5 w-3.5" />
            <span>Ubah Sandi</span>
          </button>
        </div>

        {/* Inline Edit Profile Form */}
        {editingProfile && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-6 pt-6 border-t border-[#F5F5F7] text-left space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Nama Lengkap Admin <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl bg-[#F5F5F7] px-3.5 py-2.5 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Nomor Telepon / WhatsApp{" "}
                  <span className="font-normal text-[#86868B]">(Opsional)</span>
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) =>
                    setPhone(e.target.value.replace(/[^0-9+\-\s()]/g, ""))
                  }
                  placeholder="+62 811-6890-8888"
                  className="w-full rounded-xl bg-[#F5F5F7] px-3.5 py-2.5 text-[13px]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="rounded-full bg-[#F5F5F7] px-4 py-2 text-[12px] font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[#0071E3] text-white px-5 py-2 text-[12px] font-semibold"
              >
                {saving ? "Menyimpan..." : "Simpan Profil"}
              </button>
            </div>
          </form>
        )}

        {/* Inline Change Password Form (2 Side-by-Side Fields + Eye Toggle) */}
        {changingPassword && (
          <form
            onSubmit={handleSavePassword}
            className="mt-6 pt-6 border-t border-[#F5F5F7] text-left space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Kata Sandi Baru (Min. 6 Karakter){" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showNewPass ? "text" : "password"}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Masukkan kata sandi baru..."
                    className="w-full rounded-xl bg-[#F5F5F7] pl-3.5 pr-10 py-2.5 text-[13px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass((p) => !p)}
                    aria-label={
                      showNewPass ? "Sembunyikan sandi" : "Lihat sandi"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-[#6E6E73] hover:text-[#0071E3] transition-colors cursor-pointer"
                  >
                    {showNewPass ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Konfirmasi Kata Sandi Baru{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPass ? "text" : "password"}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru..."
                    className={`w-full rounded-xl bg-[#F5F5F7] pl-3.5 pr-10 py-2.5 text-[13px] text-[#1D1D1F] border focus:bg-white focus:outline-none transition-all ${
                      confirmPassword && confirmPassword !== newPassword
                        ? "border-red-500"
                        : "border-transparent focus:border-[#0071E3]"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass((p) => !p)}
                    aria-label={
                      showConfirmPass
                        ? "Sembunyikan konfirmasi sandi"
                        : "Lihat konfirmasi sandi"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-[#6E6E73] hover:text-[#0071E3] transition-colors cursor-pointer"
                  >
                    {showConfirmPass ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {confirmPassword && confirmPassword !== newPassword && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    Konfirmasi sandi belum cocok.
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setChangingPassword(false);
                  setNewPassword("");
                  setConfirmPassword("");
                }}
                className="rounded-full bg-[#F5F5F7] px-4 py-2 text-[12px] font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white px-5 py-2 text-[12px] font-semibold cursor-pointer"
              >
                {saving ? "Memperbarui..." : "Perbarui Sandi"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Contact & Account Details Card */}
      <div className="apple-card rounded-[32px] bg-white p-6 sm:p-8 space-y-4">
        <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-widest text-[#86868B] pb-2 border-b border-[#F5F5F7]">
          <span>INFORMASI KONTAK &amp; AKUN</span>
        </div>

        <div className="divide-y divide-[#F5F5F7]">
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
                <MailIcon className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[11px] text-[#86868B]">Alamat Email Resmi</p>
                <p className="text-[13.5px] font-bold text-[#1D1D1F]">
                  {admin.email}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#E8F2FF] px-3 py-1 text-[10.5px] font-bold text-[#0071E3]">
              Terverifikasi
            </span>
          </div>

          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
                <SmartphoneIcon className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[11px] text-[#86868B]">
                  Nomor Telepon &amp; WhatsApp
                </p>
                <p className="text-[13.5px] font-bold text-[#1D1D1F]">
                  {admin.phone || "+62 811-6890-8888"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Logout Button */}
      <div className="text-center">
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-full bg-white hover:bg-red-50 border border-[#D2D2D7]/70 hover:border-red-200 px-6 py-2.5 text-[13px] font-semibold text-[#1D1D1F] hover:text-red-600 transition-colors shadow-2xs cursor-pointer"
        >
          <LogOutIcon className="h-4 w-4" />
          <span>Keluar Sesi (Logout)</span>
        </button>
      </div>

      <ConfirmActionModal
        open={confirmPasswordOpen}
        title="Konfirmasi Ubah Kata Sandi"
        description="Apakah Anda yakin ingin memperbarui kata sandi akun Administrator ini?"
        confirmText="Ya, Perbarui Sandi"
        loading={saving}
        onConfirm={executeSavePassword}
        onCancel={() => setConfirmPasswordOpen(false)}
      />
    </div>
  );
}
