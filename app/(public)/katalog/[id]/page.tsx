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
import { useParams } from "next/navigation";
import { IphoneVisual } from "@/components/public/IphoneVisual";
import { BackButton } from "@/components/public/BackButton";
import { GoogleMapsIcon, WhatsAppIcon } from "@/components/ui/Icons";
import { useContactPhone } from "@/lib/use-contact-phone";
import { useClientTodayKey } from "@/lib/use-client-clock";
import { useCatalogRealtime } from "@/lib/use-catalog-realtime";
import {
  Branch,
  IphoneUnit,
  PriceVariant,
  enrichBranchWithUnits,
  enrichIphoneUnit,
  extractGoogleMapsEmbedFromUrl,
  findSiblingUnits,
  formatRupiah,
  getBranchGoogleMapsUrl,
  getColorHex,
  getEffectivePrice,
  getFallbackGoogleMapsEmbedUrl,
  isPromoValid,
  isShortGoogleMapsUrl,
} from "@/lib/public-data";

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

const DAY_HEADERS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const DAY_NAMES_FULL_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatFullIndonesianDate(key: string, todayKey: string): string {
  if (!key) return "Hari Ini";
  const d = parseDateKey(key);
  const dayName = DAY_NAMES_FULL_ID[d.getDay()];
  const dateNum = d.getDate();
  const monthShort = MONTH_SHORT_ID[d.getMonth()];
  const year = d.getFullYear();

  if (key === todayKey) {
    return `Hari Ini, ${dateNum} ${monthShort} ${year}`;
  }
  return `${dayName}, ${dateNum} ${monthShort} ${year}`;
}

type BookedSlot = {
  id: string;
  tanggal_pengambilan: string;
  jam_pengambilan?: string | null;
  tanggal_pengembalian: string;
  jam_pengembalian?: string | null;
  status_sewa: "terjadwal" | "sedang_disewa";
};

type DayBookingKind = "free" | "partial" | "full";

interface DayBookingInfo {
  kind: DayBookingKind;
  bookedLabel: string;
  freeLabel: string;
}

const OP_START_MIN = 9 * 60; // 09:00 WIB
const OP_END_MIN = 22 * 60; // 22:00 WIB

function parseHmToMinutes(
  timeStr: string | null | undefined,
  fallback: number
): number {
  if (!timeStr) return fallback;
  const match = timeStr.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  const h = Math.min(24, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

function formatMinutesToHm(mins: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(mins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function dateKeyToEpochMin(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y || 2026, (m || 1) - 1, d || 1) / 60000);
}

// Batas minimum durasi kosong agar tanggal ditampilkan kuning (Sebagian Tersedia): 12 jam
const MIN_PARTIAL_AVAIL_MIN = 12 * 60;

function getDateBookingInfo(
  slots: BookedSlot[],
  dateKey: string
): DayBookingInfo {
  if (!dateKey || slots.length === 0) {
    return { kind: "free", bookedLabel: "", freeLabel: "09:00 – 22:00 WIB" };
  }

  const dayZero = dateKeyToEpochMin(dateKey);
  const dayEnd = dayZero + 24 * 60;
  const dayOpStart = dayZero + OP_START_MIN;
  const dayOpEnd = dayZero + OP_END_MIN;

  // Konversi seluruh slot sewa ke timeline absolut (menit UTC) untuk cek jeda >= 12 jam secara akurat
  const absBookedRaw: Array<[number, number]> = [];
  for (const s of slots) {
    if (!s.tanggal_pengambilan || !s.tanggal_pengembalian) continue;
    const sDay = dateKeyToEpochMin(s.tanggal_pengambilan);
    const eDay = dateKeyToEpochMin(s.tanggal_pengembalian);

    if (!s.jam_pengambilan && !s.jam_pengembalian) {
      absBookedRaw.push([sDay, eDay + 24 * 60]);
      continue;
    }

    const startAbs =
      sDay + parseHmToMinutes(s.jam_pengambilan, OP_START_MIN);
    const rawEndAbs =
      eDay + parseHmToMinutes(s.jam_pengembalian, OP_END_MIN);
    const endAbs = rawEndAbs > startAbs ? rawEndAbs : startAbs + 60;
    absBookedRaw.push([startAbs, endAbs]);
  }

  if (absBookedRaw.length === 0) {
    return { kind: "free", bookedLabel: "", freeLabel: "09:00 – 22:00 WIB" };
  }

  // Gabungkan interval terbooking yang saling beririsan / berdempetan
  absBookedRaw.sort((a, b) => a[0] - b[0]);
  const mergedAbsBooked: Array<[number, number]> = [];
  for (const [s, e] of absBookedRaw) {
    const last = mergedAbsBooked[mergedAbsBooked.length - 1];
    if (last && s <= last[1]) {
      last[1] = Math.max(last[1], e);
    } else {
      mergedAbsBooked.push([s, e]);
    }
  }

  // Ambil interval yang menyentuh hari target [dayZero, dayEnd]
  const dayBooked: Array<[number, number]> = [];
  for (const [s, e] of mergedAbsBooked) {
    if (e <= dayZero || s >= dayEnd) continue;
    dayBooked.push([Math.max(dayZero, s) - dayZero, Math.min(dayEnd, e) - dayZero]);
  }

  if (dayBooked.length === 0) {
    return { kind: "free", bookedLabel: "", freeLabel: "09:00 – 22:00 WIB" };
  }

  // Bangun celah kosong absolut di antara booking yang bersinggungan dengan jam operasional hari ini
  const validFreeWindows: Array<[number, number]> = [];
  let prevEnd = -Infinity;
  for (let i = 0; i <= mergedAbsBooked.length; i++) {
    const gapStart = prevEnd;
    const gapEnd = i < mergedAbsBooked.length ? mergedAbsBooked[i][0] : Infinity;

    if (gapEnd > dayOpStart && gapStart < dayOpEnd) {
      const pickupStartAbs = Math.max(dayOpStart, gapStart);
      const continuousFreeMin = gapEnd - pickupStartAbs;
      // Harus sempat diambil sebelum jam tutup (22:00) DAN kosong minimal 12 jam berturut-turut
      if (pickupStartAbs < dayOpEnd && continuousFreeMin >= MIN_PARTIAL_AVAIL_MIN) {
        validFreeWindows.push([pickupStartAbs, gapEnd]);
      }
    }

    if (i < mergedAbsBooked.length) {
      prevEnd = mergedAbsBooked[i][1];
    }
  }

  // Format label jam terbooking pada hari target
  const bookedParts = dayBooked
    .filter(([, e]) => e > OP_START_MIN)
    .filter(([s]) => s < OP_END_MIN)
    .map(([s, e]) => {
      if (s <= 0 && e >= 24 * 60) return "Seharian penuh";
      if (s <= OP_START_MIN && e < OP_END_MIN) {
        return `s/d ${formatMinutesToHm(e)}`;
      }
      if (s > OP_START_MIN && e >= OP_END_MIN) {
        return `mulai ${formatMinutesToHm(s)}`;
      }
      return `${formatMinutesToHm(s)} – ${formatMinutesToHm(e)}`;
    });

  const bookedLabel =
    bookedParts.length > 0 ? `${bookedParts.join(", ")} WIB` : "Seharian penuh";

  // Jika sisa waktu kosong kurang dari 12 jam, tetap anggap Penuh (Merah)
  if (validFreeWindows.length === 0) {
    return {
      kind: "full",
      bookedLabel,
      freeLabel: "",
    };
  }

  const freeParts = validFreeWindows.map(([pickupStartAbs, gapEndAbs]) => {
    const startRel = pickupStartAbs - dayZero;
    if (gapEndAbs <= dayOpEnd) {
      const endRel = gapEndAbs - dayZero;
      return `${formatMinutesToHm(startRel)} – ${formatMinutesToHm(endRel)}`;
    }
    return `mulai ${formatMinutesToHm(startRel)}`;
  });

  return {
    kind: "partial",
    bookedLabel,
    freeLabel: `${freeParts.join(" & ")} WIB`,
  };
}

function DetailUnitContent() {
  const params = useParams<{ id: string }>();
  const unitId = params?.id || "";
  const { waLink } = useContactPhone();

  const [groupUnits, setGroupUnits] = useState<IphoneUnit[]>([]);
  const [selectedUnitIdx, setSelectedUnitIdx] = useState<number>(0);
  const [branch, setBranch] = useState<Branch | null>(null);
  const [bookedSlotsByUnitId, setBookedSlotsByUnitId] = useState<
    Record<string, BookedSlot[]>
  >({});
  const [loading, setLoading] = useState<boolean>(true);

  const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
  const [showMobileDesc, setShowMobileDesc] = useState<boolean>(false);
  const [bookedDateHint, setBookedDateHint] = useState<string | null>(null);
  const [tappedTooltipDateKey, setTappedTooltipDateKey] = useState<
    string | null
  >(null);
  const [resolvedShortMapState, setResolvedShortMapState] = useState<{
    sourceUrl: string;
    embedUrl: string;
  } | null>(null);

  // Touch swipe state untuk slider foto produk yang sinkron dengan warna/unit
  const [slideDragX, setSlideDragX] = useState<number>(0);
  const slideTouchStartX = useRef<number | null>(null);
  const slideTouchStartY = useRef<number | null>(null);
  const slideIsHorizontal = useRef<boolean>(false);

  const unit: IphoneUnit | null =
    groupUnits[selectedUnitIdx] || groupUnits[0] || null;
  const bookedSlots = useMemo(
    () => (unit ? bookedSlotsByUnitId[unit.id] || [] : []),
    [unit, bookedSlotsByUnitId]
  );

  // Monthly Calendar States (todayKey dari useSyncExternalStore — aman untuk Next.js 16 & React 19)
  const todayKey = useClientTodayKey();
  const minYear = todayKey ? Number(todayKey.slice(0, 4)) : 2026;
  const minMonth = todayKey ? Number(todayKey.slice(5, 7)) - 1 : 0;

  const [userSelectedDateKey, setUserSelectedDateKey] = useState<string>("");
  const [userViewYm, setUserViewYm] = useState<{
    year: number;
    month: number;
  } | null>(null);

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      try {
        const [detailRes, allIphonesRes, variantsRes, branchesRes] =
          await Promise.all([
            unitId
              ? fetch(`/api/iphones/${unitId}`, { cache: "no-store" }).then(
                  (r) => (r.ok ? r.json() : null)
                )
              : Promise.resolve(null),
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
        const rawIphones: IphoneUnit[] = Array.isArray(allIphonesRes?.data)
          ? allIphonesRes.data
          : [];
        const rawBranches: Branch[] = Array.isArray(branchesRes?.data)
          ? branchesRes.data
          : [];

        const activeIphones = rawIphones.filter((u) => u.status !== "nonaktif");
        const enrichedBranches = rawBranches.map((b) =>
          enrichBranchWithUnits(b, activeIphones)
        );

        const targetRawUnit: IphoneUnit | null =
          detailRes?.success && detailRes.data
            ? detailRes.data
            : activeIphones.find((u) => u.id === unitId) ||
              activeIphones[0] ||
              null;

        if (targetRawUnit) {
          // Cari semua unit saudara (model/nama sama di cabang yang sama, mis. 3 iPhone 13)
          const rawSiblings = findSiblingUnits(
            targetRawUnit,
            activeIphones,
            true
          );
          const effectiveRawGroup =
            rawSiblings.length > 0 ? rawSiblings : [targetRawUnit];

          const enrichedGroupBase = effectiveRawGroup.map((u) =>
            enrichIphoneUnit(u, allVariants)
          );

          // Wariskan varian harga bila ada unit saudara yang belum punya varian sendiri
          const donorWithVariants =
            enrichedGroupBase.find((u) => (u.variants?.length || 0) > 0) ||
            enrichedGroupBase[0];

          const enrichedGroup = enrichedGroupBase.map((u) => {
            if ((u.variants?.length || 0) > 0 || !donorWithVariants) return u;
            return {
              ...u,
              variants: donorWithVariants.variants,
              price_per_day: donorWithVariants.price_per_day,
              original_price_per_day: donorWithVariants.original_price_per_day,
              display_variant_name: donorWithVariants.display_variant_name,
              discount_percent: donorWithVariants.discount_percent,
              has_active_promo: donorWithVariants.has_active_promo,
              highlight_badge: donorWithVariants.highlight_badge,
            };
          });

          setGroupUnits(enrichedGroup);

          if (!silent) {
            const initialIdx = enrichedGroup.findIndex(
              (u) => u.id === targetRawUnit.id
            );
            setSelectedUnitIdx(initialIdx >= 0 ? initialIdx : 0);

            // Select primary variant (e.g. 1 Hari / 24 Jam or first active variant)
            const vars = donorWithVariants?.variants || [];
            const preferredIdx = vars.findIndex(
              (v) =>
                v.nama_varian.toLowerCase().includes("1 hari") ||
                v.nama_varian.toLowerCase().includes("24 jam")
            );
            setSelectedVariantIdx(preferredIdx >= 0 ? preferredIdx : 0);
          } else {
            setSelectedUnitIdx((prev) =>
              prev < enrichedGroup.length ? prev : 0
            );
          }

          // Ambil kalender ketersediaan untuk seluruh unit fisik di grup ini secara paralel
          const availabilityEntries = await Promise.all(
            enrichedGroup.map(async (u) => {
              try {
                const res = await fetch(`/api/iphones/${u.id}/availability`, {
                  cache: "no-store",
                });
                const json = res.ok ? await res.json() : null;
                const slots: BookedSlot[] = Array.isArray(json?.data)
                  ? json.data
                  : [];
                return [u.id, slots] as const;
              } catch {
                return [u.id, [] as BookedSlot[]] as const;
              }
            })
          );
          const nextMap: Record<string, BookedSlot[]> = {};
          for (const [id, slots] of availabilityEntries) {
            nextMap[id] = slots;
          }
          setBookedSlotsByUnitId(nextMap);

          // Match branch from database
          const primary = enrichedGroup[0];
          const matchedBranch =
            enrichedBranches.find((b) => b.id === primary.branch_id) ||
            enrichedBranches.find(
              (b) =>
                b.nama_cabang.toLowerCase() ===
                (primary.branches?.nama_cabang || "").toLowerCase()
            ) ||
            enrichedBranches[0] ||
            null;
          setBranch(matchedBranch);
        } else {
          setGroupUnits([]);
          setBookedSlotsByUnitId({});
        }
      } catch (err) {
        console.error("Failed to fetch unit detail from database:", err);
      } finally {
        setLoading(false);
      }
    },
    [unitId]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDetail(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDetail]);

  const groupUnitIds = useMemo(
    () =>
      groupUnits.length > 0
        ? groupUnits.map((u) => u.id)
        : unitId
        ? [unitId]
        : [],
    [groupUnits, unitId]
  );

  // Supabase Realtime + HTTP Live-Sync fallback: sinkronkan detail unit, harga/diskon, status, dan jadwal ketersediaan seluruh unit sejenis tanpa refresh
  useCatalogRealtime(
    () => {
      void loadDetail(true);
    },
    {
      channelName: `public-unit-detail-${unitId || "default"}`,
      unitIds: groupUnitIds,
      includeRentals: true,
      enabled: Boolean(unitId),
    }
  );

  // Resolve tautan pendek Google Maps (maps.app.goo.gl / goo.gl) agar bisa ditampilkan di iframe peta
  const branchRawMapsUrl = (branch?.google_maps_url || "").trim();
  const branchMapsFallbackQuery = [
    branch?.nama_cabang || unit?.branches?.nama_cabang || "",
    branch?.alamat || "",
    branch?.kota || unit?.branches?.kota || "",
  ]
    .filter(Boolean)
    .join(", ");

  useEffect(() => {
    if (!branchRawMapsUrl || !isShortGoogleMapsUrl(branchRawMapsUrl)) return;
    let active = true;
    const params = new URLSearchParams({
      url: branchRawMapsUrl,
      fallback: branchMapsFallbackQuery,
    });
    fetch(`/api/maps-embed?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active) return;
        if (json?.success && typeof json.embedUrl === "string" && json.embedUrl) {
          setResolvedShortMapState({
            sourceUrl: branchRawMapsUrl,
            embedUrl: json.embedUrl,
          });
        }
      })
      .catch(() => {
        // Tetap gunakan fallback embed alamat cabang
      });
    return () => {
      active = false;
    };
  }, [branchRawMapsUrl, branchMapsFallbackQuery]);

  const branchMapsEmbedUrl = useMemo(() => {
    if (branchRawMapsUrl) {
      const direct = extractGoogleMapsEmbedFromUrl(branchRawMapsUrl);
      if (direct) return direct;
      if (
        resolvedShortMapState &&
        resolvedShortMapState.sourceUrl === branchRawMapsUrl
      ) {
        return resolvedShortMapState.embedUrl;
      }
    }
    return getFallbackGoogleMapsEmbedUrl(branchMapsFallbackQuery);
  }, [branchRawMapsUrl, branchMapsFallbackQuery, resolvedShortMapState]);

  const getBookingInfoForUnit = useCallback(
    (targetUnitId: string, dateKey: string): DayBookingInfo => {
      if (!dateKey || !targetUnitId) {
        return { kind: "free", bookedLabel: "", freeLabel: "09:00 – 22:00 WIB" };
      }
      const slots = bookedSlotsByUnitId[targetUnitId] || [];
      return getDateBookingInfo(slots, dateKey);
    },
    [bookedSlotsByUnitId]
  );

  const isDateBookedForUnit = useCallback(
    (targetUnitId: string, dateKey: string) => {
      return getBookingInfoForUnit(targetUnitId, dateKey).kind === "full";
    },
    [getBookingInfoForUnit]
  );

  const getDateBookingStatus = useCallback(
    (dateKey: string): DayBookingInfo => {
      return getDateBookingInfo(bookedSlots, dateKey);
    },
    [bookedSlots]
  );

  // Tanggal dianggap penuh terbooking (tidak bisa dipilih sama sekali) hanya bila kind === "full"
  const isDateBooked = useCallback(
    (dateKey: string) => {
      if (!dateKey) return false;
      return getDateBookingInfo(bookedSlots, dateKey).kind === "full";
    },
    [bookedSlots]
  );

  // Hitung tanggal tersedia terdekat jika pengguna belum memilih atau tanggal terpilih sedang terbooking
  const nearestAvailableDateKey = useMemo(() => {
    if (!todayKey) return "";
    if (!isDateBooked(todayKey)) return todayKey;
    const cursor = parseDateKey(todayKey);
    for (let i = 1; i < 60; i++) {
      cursor.setDate(cursor.getDate() + 1);
      const candidate = toDateKey(cursor);
      if (!isDateBooked(candidate)) return candidate;
    }
    return todayKey;
  }, [todayKey, isDateBooked]);

  const selectedDateKey =
    userSelectedDateKey && !isDateBooked(userSelectedDateKey)
      ? userSelectedDateKey
      : nearestAvailableDateKey;

  const defaultViewDate = selectedDateKey || todayKey;
  const viewYear = userViewYm
    ? userViewYm.year
    : defaultViewDate
    ? Number(defaultViewDate.slice(0, 4))
    : minYear;
  const viewMonth = userViewYm
    ? userViewYm.month
    : defaultViewDate
    ? Number(defaultViewDate.slice(5, 7)) - 1
    : minMonth;

  const setSelectedDateKey = setUserSelectedDateKey;

  // Build full monthly calendar cells for (viewYear, viewMonth)
  const monthlyCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();

    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const cells: Array<{
      dateKey: string | null;
      dayNumber: number | null;
      isPast: boolean;
      isToday: boolean;
      isBooked: boolean;
      bookingKind: DayBookingKind;
      bookedLabel: string;
      freeLabel: string;
      status: "available" | "reserved";
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({
        dateKey: null,
        dayNumber: null,
        isPast: true,
        isToday: false,
        isBooked: false,
        bookingKind: "free",
        bookedLabel: "",
        freeLabel: "",
        status: "available",
      });
    }

    const isUnitActive = unit ? unit.status === "aktif" : true;

    for (let day = 1; day <= totalDays; day++) {
      const d = new Date(viewYear, viewMonth, day);
      const key = toDateKey(d);
      const isPast = Boolean(todayKey && key < todayKey);
      const isToday = key === todayKey;
      const bookingInfo = getDateBookingStatus(key);
      const isFullBooked = bookingInfo.kind === "full";

      cells.push({
        dateKey: key,
        dayNumber: day,
        isPast,
        isToday,
        isBooked: isFullBooked,
        bookingKind: bookingInfo.kind,
        bookedLabel: bookingInfo.bookedLabel,
        freeLabel: bookingInfo.freeLabel,
        status: isUnitActive && !isFullBooked ? "available" : "reserved",
      });
    }

    return cells;
  }, [viewYear, viewMonth, todayKey, unit, getDateBookingStatus]);

  const selectedDateBookingInfo = useMemo(
    () => (selectedDateKey ? getDateBookingStatus(selectedDateKey) : null),
    [selectedDateKey, getDateBookingStatus]
  );

  const canGoPrevMonth =
    viewYear > minYear || (viewYear === minYear && viewMonth > minMonth);

  function handlePrevMonth() {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setUserViewYm({ year: viewYear - 1, month: 11 });
    } else {
      setUserViewYm({ year: viewYear, month: viewMonth - 1 });
    }
  }

  function handleNextMonth() {
    if (viewMonth === 11) {
      setUserViewYm({ year: viewYear + 1, month: 0 });
    } else {
      setUserViewYm({ year: viewYear, month: viewMonth + 1 });
    }
  }

  function selectQuickOffset(daysFromToday: number) {
    if (!todayKey || (unit && unit.status !== "aktif")) return;
    const base = parseDateKey(todayKey);
    base.setDate(base.getDate() + daysFromToday);
    const key = toDateKey(base);
    if (isDateBooked(key)) return;
    setSelectedDateKey(key);
    setUserViewYm({ year: base.getFullYear(), month: base.getMonth() });
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-6">
            <div className="h-96 rounded-[28px] bg-white animate-pulse" />
            <div className="h-48 rounded-[28px] bg-white animate-pulse" />
          </div>
          <div className="lg:col-span-6 space-y-6">
            <div className="h-32 rounded-[28px] bg-white animate-pulse" />
            <div className="h-56 rounded-[28px] bg-white animate-pulse" />
            <div className="h-72 rounded-[28px] bg-white animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!unit) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] py-20 flex items-center justify-center px-4">
        <div className="apple-card w-full max-w-lg rounded-[32px] bg-white p-8 sm:p-10 text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
            <svg
              className="h-7 w-7"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-[#1D1D1F]">
              Mohon Maaf, Unit iPhone Tidak Tersedia
            </h1>
            <p className="text-[13.5px] leading-relaxed text-[#6E6E73]">
              Halaman unit iPhone yang Anda tuju tidak ditemukan atau saat ini
              sudah tidak tersedia di katalog kami.
            </p>
          </div>
          <Link
            href="/katalog"
            className="inline-flex items-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-6 py-3 text-[13px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all"
          >
            ← Kembali ke Katalog iPhone
          </Link>
        </div>
      </div>
    );
  }

  const variants = unit.variants || [];
  const activeVariant: PriceVariant | null =
    variants[selectedVariantIdx] || variants[0] || null;
  const effectivePrice = activeVariant ? getEffectivePrice(activeVariant) : 0;

  const selectedDateLabel = formatFullIndonesianDate(selectedDateKey, todayKey);

  const branchName =
    branch?.nama_cabang || unit.branches?.nama_cabang || "Cabang Sewa iPhone";
  const branchKota = branch?.kota || unit.branches?.kota || "Aceh";
  const branchAlamat = branch?.alamat || `Hub Resmi Sewa iPhone ${branchKota}`;

  // Pass rich product metadata to /live-chat so it can auto-send a Shopee-style product card
  const unitColorHex = unit.color_hex || getColorHex(unit.warna);
  const queryParams = new URLSearchParams({
    unitId: unit.id,
    unit: unit.nama_unit,
    tipe: unit.tipe,
    storage: unit.storage,
    warna: unit.warna,
    baterai: unit.battery_health,
    durasi: activeVariant?.nama_varian || "Harian",
    harga: effectivePrice ? formatRupiah(effectivePrice) : "Hubungi Kami",
    cabang: `${branchName} (${branchKota})`,
    jadwal: selectedDateLabel,
    ...(unit.image_url ? { image: unit.image_url } : {}),
  });

  const liveChatBookingUrl = `/live-chat?${queryParams.toString()}`;
  const unitDescriptionText =
    unit.deskripsi ||
    `Unit resmi ${unit.nama_unit} kapasitas ${unit.storage} warna ${unit.warna} dengan kondisi baterai ${unit.battery_health}. Siap diambil di ${branchName}, ${branchKota}.`;

  const hasMultipleUnits = groupUnits.length > 1;

  const handleSelectUnitIndex = (nextIdx: number) => {
    if (groupUnits.length === 0) return;
    const bounded =
      ((nextIdx % groupUnits.length) + groupUnits.length) % groupUnits.length;
    setSelectedUnitIdx(bounded);
    setBookedDateHint(null);
  };

  const studioCard = (
    <div className="apple-card overflow-hidden rounded-[28px] bg-white p-0">
      {/* Full-Bleed Swipeable Photo Carousel (Synced 2-Way with Color & Physical Unit Selector) */}
      <div
        className="relative h-80 sm:h-[380px] w-full overflow-hidden p-0 select-none touch-pan-y"
        onTouchStart={(e) => {
          if (!hasMultipleUnits) return;
          const t = e.touches[0];
          if (!t) return;
          slideTouchStartX.current = t.clientX;
          slideTouchStartY.current = t.clientY;
          slideIsHorizontal.current = false;
          setSlideDragX(0);
        }}
        onTouchMove={(e) => {
          if (!hasMultipleUnits) return;
          const sx = slideTouchStartX.current;
          const sy = slideTouchStartY.current;
          const t = e.touches[0];
          if (sx === null || sy === null || !t) return;
          const dx = t.clientX - sx;
          const dy = t.clientY - sy;
          if (
            !slideIsHorizontal.current &&
            Math.abs(dx) > 8 &&
            Math.abs(dx) > Math.abs(dy)
          ) {
            slideIsHorizontal.current = true;
          }
          if (slideIsHorizontal.current) {
            setSlideDragX(Math.max(-140, Math.min(140, dx)));
          }
        }}
        onTouchEnd={(e) => {
          if (!hasMultipleUnits) return;
          const sx = slideTouchStartX.current;
          const ex = e.changedTouches[0]?.clientX ?? null;
          slideTouchStartX.current = null;
          slideTouchStartY.current = null;
          slideIsHorizontal.current = false;
          setSlideDragX(0);
          if (sx === null || ex === null) return;
          const delta = ex - sx;
          if (Math.abs(delta) < 36) return;
          if (delta < 0) {
            handleSelectUnitIndex(selectedUnitIdx + 1);
          } else {
            handleSelectUnitIndex(selectedUnitIdx - 1);
          }
        }}
        onTouchCancel={() => {
          slideTouchStartX.current = null;
          slideTouchStartY.current = null;
          slideIsHorizontal.current = false;
          setSlideDragX(0);
        }}
      >
        {/* Sliding Track */}
        <div
          className="flex h-full w-full"
          style={{
            transform: `translate3d(calc(-${selectedUnitIdx * 100}% + ${slideDragX}px), 0, 0)`,
            transition:
              slideDragX !== 0
                ? "none"
                : "transform 460ms cubic-bezier(0.22, 1, 0.36, 1)",
            willChange: "transform",
          }}
        >
          {groupUnits.map((slideUnit) => {
            const slideHex = slideUnit.color_hex || getColorHex(slideUnit.warna);
            return (
              <div
                key={slideUnit.id}
                className={`relative h-full w-full shrink-0 flex items-center justify-center overflow-hidden p-0 ${
                  slideUnit.image_url
                    ? "catalog-photo-stage"
                    : "bg-gradient-to-b from-[#F5F5F7] to-[#EBEBEF]"
                }`}
              >
                <IphoneVisual
                  model={slideUnit.tipe || slideUnit.nama_unit}
                  colorName={slideUnit.warna}
                  colorHex={slideHex}
                  imageUrl={slideUnit.image_url}
                  variant="detail"
                  className="h-full w-full"
                />
              </div>
            );
          })}
        </div>

        {/* Multi-Unit Top Counter & Prev/Next Arrows */}
        {hasMultipleUnits && (
          <>
            <span className="catalog-badge-branch pointer-events-none absolute top-3.5 left-3.5 z-10 inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold">
              Unit {selectedUnitIdx + 1} / {groupUnits.length}
            </span>

            <button
              type="button"
              aria-label="Foto warna sebelumnya"
              onClick={() => handleSelectUnitIndex(selectedUnitIdx - 1)}
              className="catalog-badge-branch absolute left-3 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 cursor-pointer"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 18l-6-6 6-6"
                />
              </svg>
            </button>

            <button
              type="button"
              aria-label="Foto warna berikutnya"
              onClick={() => handleSelectUnitIndex(selectedUnitIdx + 1)}
              className="catalog-badge-branch absolute right-3 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 cursor-pointer"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 18l6-6-6-6"
                />
              </svg>
            </button>
          </>
        )}

        <div className="catalog-badge-branch absolute bottom-3.5 right-3.5 z-10 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5">
          <span
            className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/50 shadow-inner"
            style={{ backgroundColor: unitColorHex }}
          />
          <span className="text-[12px] font-semibold">{unit.warna}</span>
        </div>
      </div>
    </div>
  );

  const specsSection = (
    <div>
      <div className="flex items-center justify-between mb-3 px-1">
        <h2 className="text-[15px] font-bold text-[#1D1D1F]">
          Spesifikasi Unit
        </h2>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white p-4 border border-[#D2D2D7]/60">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#86868B]">
            TIPE SERI
          </p>
          <p className="mt-1 text-[14px] font-bold text-[#1D1D1F]">
            {unit.tipe}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-[#D2D2D7]/60">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#86868B]">
            PENYIMPANAN
          </p>
          <p className="mt-1 text-[14px] font-bold text-[#1D1D1F]">
            {unit.storage}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-[#D2D2D7]/60">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#86868B]">
            KONDISI BATERAI
          </p>
          <p className="mt-1 text-[14px] font-bold text-[#1D1D1F]">
            {unit.battery_health} Peak
          </p>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-[#D2D2D7]/60">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#86868B]">
            WARNA BODI
          </p>
          <p className="mt-1 text-[14px] font-bold text-[#1D1D1F]">
            {unit.warna}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-[#D2D2D7]/60">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#86868B]">
            STATUS UNIT
          </p>
          <p
            className={`mt-1 text-[14px] font-bold capitalize ${
              unit.status === "perawatan"
                ? "text-amber-700"
                : unit.status === "nonaktif"
                ? "text-red-600"
                : "text-emerald-700"
            }`}
          >
            {unit.status === "aktif"
              ? "Siap Sewa"
              : unit.status === "perawatan"
              ? "Perawatan"
              : "Nonaktif"}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-[#D2D2D7]/60">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#86868B]">
            LOKASI CABANG
          </p>
          <p className="mt-1 text-[14px] font-bold text-[#1D1D1F]">
            {branchKota}
          </p>
        </div>
      </div>
    </div>
  );

  const summaryCard = (
    <div className="apple-card rounded-[28px] bg-white p-6 border-2 border-[#0071E3]/20">
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#F5F5F7]">
        <div>
          <p className="text-[11px] font-medium text-[#86868B]">
            Ringkasan Pemesanan
          </p>
          <h3 className="text-[17px] font-bold text-[#1D1D1F] mt-0.5">
            {unit.nama_unit}
            {activeVariant ? ` (${activeVariant.nama_varian})` : ""}
          </h3>
        </div>
        <div className="text-right">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#0071E3]">
            HARGA TOTAL
          </p>
          {activeVariant &&
            isPromoValid(activeVariant) &&
            Number(activeVariant.harga) > effectivePrice && (
              <div className="flex items-center justify-end gap-1.5 mt-0.5">
                <span className="text-[12px] font-medium line-through decoration-[#86868B]/80 decoration-[1.5px] text-[#86868B]">
                  {formatRupiah(Number(activeVariant.harga))}
                </span>
                <span className="rounded-full bg-[#E8F2FF] px-2 py-0.5 text-[10px] font-bold text-[#0071E3]">
                  -
                  {Math.round(
                    ((Number(activeVariant.harga) - effectivePrice) /
                      Number(activeVariant.harga)) *
                      100
                  )}
                  %
                </span>
              </div>
            )}
          <p
            className={`text-2xl font-bold tracking-tight ${
              activeVariant && isPromoValid(activeVariant)
                ? "text-[#0071E3]"
                : "text-[#1D1D1F]"
            }`}
          >
            {effectivePrice ? formatRupiah(effectivePrice) : "Hubungi Kami"}
          </p>
        </div>
      </div>

      <div className="py-4 space-y-2.5 text-[12.5px]">
        <div className="flex items-center justify-between">
          <span className="text-[#6E6E73]">Unit:</span>
          <span className="font-semibold text-[#1D1D1F]">
            {unit.nama_unit} {unit.storage} - {unit.warna}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#6E6E73]">Cabang Pengambilan:</span>
          <span className="font-semibold text-[#1D1D1F]">{branchName}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#6E6E73]">Jadwal Pengambilan:</span>
          <span className="font-semibold text-[#0071E3]">
            {selectedDateLabel} (09:00 - 22:00 WIB)
          </span>
        </div>
      </div>

      <div className="space-y-2.5 pt-2">
        <Link
          href={liveChatBookingUrl}
          className="flex w-full items-center justify-center gap-2.5 rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0068D1] py-3.5 px-6 text-[13.5px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all duration-200 hover:scale-[1.01]"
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
          Konsultasi via Live Chat
        </Link>

        <a
          href={waLink(
            `Halo Admin Sewa iPhone, saya ingin menyewa ${unit.nama_unit} ${unit.storage} (${unit.warna}) paket ${
              activeVariant?.nama_varian || "Harian"
            } (${
              effectivePrice ? formatRupiah(effectivePrice) : "-"
            }) di ${branchName} untuk jadwal ${selectedDateLabel}.`
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] py-2.5 px-5 text-[12px] font-semibold text-[#0071E3] hover:text-white transition-colors"
        >
          <WhatsAppIcon className="h-4 w-4" />
          <span>Pesan via WhatsApp ↗</span>
        </a>
      </div>
    </div>
  );

  const branchCard = (
    <div className="apple-card rounded-[28px] bg-white p-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-[#0071E3] flex items-center gap-1">
            CABANG PENGAMBILAN
          </p>
          <h3 className="mt-1 text-[17px] font-bold text-[#1D1D1F]">
            {branchName}
          </h3>
          {branchAlamat && (
            <p className="mt-0.5 text-[12px] text-[#6E6E73]">{branchAlamat}</p>
          )}
        </div>

        <span className="shrink-0 rounded-full bg-[#F5F5F7] px-3 py-1 text-[10.5px] font-semibold text-[#6E6E73]">
          {branch?.unit_count ?? 1} Unit di Cabang
        </span>
      </div>

      <div className="relative rounded-2xl h-40 sm:h-40 overflow-hidden border border-[#D2D2D7]/60 bg-[#E8F2FF]/40">
        <iframe
          title={`Peta Lokasi ${branchName}`}
          src={branchMapsEmbedUrl}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
          className="h-full w-full border-0"
        />
        <a
          href={
            branch
              ? getBranchGoogleMapsUrl(branch)
              : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${branchName} ${branchAlamat} ${branchKota}`
                )}`
          }
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-sm px-3.5 py-1.5 text-[11.5px] font-semibold text-[#0071E3] hover:bg-[#E8F2FF] transition-colors shadow-md border border-[#D2D2D7]/60"
        >
          <GoogleMapsIcon className="h-3.5 w-3.5" />
          <span>Buka di Google Maps ↗</span>
        </a>
      </div>
    </div>
  );

  const renderTitleAndDesc = (collapsible: boolean) => (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider border ${
            unit.status === "perawatan"
              ? "bg-amber-50 text-amber-700 border-amber-200/80"
              : unit.status === "nonaktif"
              ? "bg-red-50 text-red-700 border-red-200/80"
              : "bg-emerald-50 text-emerald-700 border-emerald-200/70"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              unit.status === "perawatan"
                ? "bg-amber-500"
                : unit.status === "nonaktif"
                ? "bg-red-500"
                : "bg-emerald-500"
            }`}
          />
          {unit.status === "perawatan"
            ? "PERAWATAN"
            : unit.status === "nonaktif"
            ? "NONAKTIF"
            : "TERSEDIA"}
        </span>

        {unit.highlight_badge && (
          <span className="inline-flex items-center rounded-full bg-[#0071E3] px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider text-white shadow-xs">
            {unit.highlight_badge}
          </span>
        )}
      </div>

      <h1 className="mt-2.5 text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1D1F]">
        {unit.nama_unit}
      </h1>

      {unit.status === "perawatan" && (
        <div className="mt-3 rounded-2xl bg-amber-50 border border-amber-200/80 px-4 py-3 text-[12.5px] text-amber-800 font-medium">
          Unit ini sedang dalam tahap{" "}
          <strong>Perawatan / Pengecekan Teknis</strong> sehingga sementara
          belum dapat dipilih pada kalender ketersediaan. Silakan hubungi tim
          kami untuk rekomendasi unit pengganti yang tersedia.
        </div>
      )}

      {unit.status === "nonaktif" && (
        <div className="mt-3 rounded-2xl bg-red-50 border border-red-200/80 px-4 py-3 text-[12.5px] text-red-700 font-medium">
          Unit ini sedang <strong>Nonaktif</strong> dan tidak tersedia untuk
          penyewaan saat ini.
        </div>
      )}

      {collapsible ? (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowMobileDesc((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0071E3] hover:text-[#0077ED] transition-colors cursor-pointer"
          >
            <span>
              {showMobileDesc ? "Sembunyikan Deskripsi" : "Lihat Deskripsi"}
            </span>
            <svg
              className={`h-3.5 w-3.5 transition-transform duration-300 ${
                showMobileDesc ? "rotate-180" : ""
              }`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          <div
            className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              showMobileDesc
                ? "grid-rows-[1fr] opacity-100 mt-2"
                : "grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              <p className="rounded-2xl bg-white border border-[#D2D2D7]/60 p-4 text-[13.5px] leading-relaxed text-[#6E6E73]">
                {unitDescriptionText}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#6E6E73]">
          {unitDescriptionText}
        </p>
      )}
    </div>
  );

  const pricingSection = (
    <div>
      <h2 className="text-[14px] font-bold text-[#1D1D1F] mb-3">
        Pilih Durasi Sewa
      </h2>

      {variants.length === 0 ? (
        <div className="rounded-2xl bg-white p-5 border border-[#D2D2D7]/70 text-sm text-[#6E6E73]">
          Paket harga untuk unit ini belum ditambahkan oleh Admin. Silakan
          hubungi Admin melalui tombol Live Chat untuk informasi tarif sewa.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
          {variants.map((v, idx) => {
            const isSelected = idx === selectedVariantIdx;
            const promoActive = isPromoValid(v, todayKey || undefined);
            const price = getEffectivePrice(v, todayKey || undefined);
            const discountPct =
              promoActive && Number(v.harga) > price
                ? Math.round(
                    ((Number(v.harga) - price) / Number(v.harga)) * 100
                  )
                : 0;
            const hasExpiredOrUpcomingPromo =
              Boolean(v.harga_promo && Number(v.harga_promo) > 0) &&
              !promoActive;
            const resolvedBadge = hasExpiredOrUpcomingPromo
              ? ""
              : v.badge?.trim() ||
                (discountPct > 0 ? `Diskon ${discountPct}%` : "");

            return (
              <button
                key={v.id || idx}
                type="button"
                onClick={() => setSelectedVariantIdx(idx)}
                className={`relative flex flex-col justify-between text-left rounded-2xl p-3 sm:p-4.5 transition-all duration-200 cursor-pointer ${
                  promoActive ? "apple-promo-gradient" : "bg-white"
                } ${
                  isSelected
                    ? "border-2 border-[#0071E3] shadow-[0_8px_28px_rgba(0,113,227,0.16)]"
                    : promoActive
                    ? "border border-[#0071E3]/28 hover:border-[#0071E3]/55"
                    : "border border-[#D2D2D7]/70 hover:border-[#0071E3]/40"
                }`}
              >
                {resolvedBadge && (
                  <span className="absolute -top-2.5 right-2 sm:right-3 rounded-full bg-[#0071E3] px-2 sm:px-2.5 py-0.5 text-[8.5px] sm:text-[9.5px] font-bold text-white shadow-2xs max-w-[85%] truncate">
                    {resolvedBadge}
                  </span>
                )}

                <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] sm:text-[11px] font-medium text-[#86868B] truncate">
                      {hasExpiredOrUpcomingPromo
                        ? "Harga Sewa"
                        : v.promo_description || "Harga Sewa"}
                    </p>
                    <p className="text-[13.5px] sm:text-[16px] font-bold text-[#1D1D1F] mt-0.5 leading-snug">
                      {v.nama_varian}
                    </p>
                  </div>

                  <span
                    className={`mt-0.5 flex h-4 w-4 sm:h-4.5 sm:w-4.5 shrink-0 items-center justify-center rounded-full border ${
                      isSelected
                        ? "border-[#0071E3] bg-[#0071E3]"
                        : "border-[#D2D2D7] bg-white/80"
                    }`}
                  >
                    {isSelected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    )}
                  </span>
                </div>

                <div className="mt-3 sm:mt-4">
                  {promoActive && Number(v.harga) > price && (
                    <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mb-0.5">
                      <span className="text-[10px] sm:text-[11.5px] font-medium line-through decoration-[#86868B]/80 decoration-[1.5px] text-[#86868B]">
                        {formatRupiah(Number(v.harga))}
                      </span>
                      {discountPct > 0 && (
                        <span className="rounded-full bg-[#E8F2FF] px-1.5 py-0.5 text-[8.5px] sm:text-[9.5px] font-bold text-[#0071E3]">
                          -{discountPct}%
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0">
                    <span
                      className={`text-[14.5px] sm:text-[18px] font-bold leading-tight ${
                        promoActive ? "text-[#0071E3]" : "text-[#1D1D1F]"
                      }`}
                    >
                      {formatRupiah(price)}
                    </span>
                    <span className="text-[9.5px] sm:text-[11px] text-[#86868B]">
                      / {v.nama_varian.toLowerCase()}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const alternativeUnitsForBookedHint =
    bookedDateHint && hasMultipleUnits && unit
      ? groupUnits
          .map((u, idx) => ({ unit: u, idx }))
          .filter(
            ({ unit: u }) =>
              u.id !== unit.id &&
              u.status === "aktif" &&
              !isDateBookedForUnit(u.id, bookedDateHint)
          )
      : [];

  const calendarSection = (
    <div className="apple-card rounded-[28px] bg-white p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-[15px] font-bold text-[#1D1D1F]">
            Kalender Ketersediaan Unit
          </h2>
          {hasMultipleUnits && (
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#6E6E73]">
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/20"
                style={{ backgroundColor: unitColorHex }}
              />
              <span className="font-bold text-[#0071E3]">
                {unit.warna} ({unit.storage} • BH {unit.battery_health})
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#6E6E73]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#0071E3]"></span>
            Tersedia
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-500"></span>
            Sebagian Tersedia
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-red-500"></span>
            Penuh / Disewa
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#D2D2D7]"></span>
            Tidak Tersedia
          </span>
        </div>
      </div>

      {/* Quick Unit Switcher inside Calendar when multiple physical units exist */}
      {hasMultipleUnits && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3.5">
          {groupUnits.map((u, idx) => {
            const active = idx === selectedUnitIdx;
            const uHex = u.color_hex || getColorHex(u.warna);
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => handleSelectUnitIndex(idx)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                  active
                    ? "bg-[#0071E3] text-white shadow-2xs"
                    : "bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3]"
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-white/60"
                  style={{ backgroundColor: uHex }}
                />
                <span>
                  {u.warna} • {u.storage}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5 mb-4 border border-[#D2D2D7]/50">
        <button
          type="button"
          onClick={handlePrevMonth}
          disabled={!canGoPrevMonth}
          aria-label="Bulan Sebelumnya"
          className={`flex h-8 w-8 items-center justify-center rounded-xl transition-all ${
            canGoPrevMonth
              ? "bg-white text-[#1D1D1F] hover:bg-[#0071E3] hover:text-white shadow-2xs"
              : "text-[#86868B]/40 cursor-not-allowed"
          }`}
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>

        <div className="text-center">
          <p className="text-[14px] font-bold tracking-tight text-[#1D1D1F]">
            {MONTH_NAMES_ID[viewMonth]} {viewYear}
          </p>
        </div>

        <button
          type="button"
          onClick={handleNextMonth}
          aria-label="Bulan Berikutnya"
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-[#1D1D1F] hover:bg-[#0071E3] hover:text-white shadow-2xs transition-all"
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {[
          { label: "Hari Ini", offset: 0 },
          { label: "Besok", offset: 1 },
          { label: "3 Hari Lagi", offset: 3 },
          { label: "Minggu Depan", offset: 7 },
        ].map((shortcut) => {
          const targetDate = todayKey ? parseDateKey(todayKey) : null;
          if (targetDate) {
            targetDate.setDate(targetDate.getDate() + shortcut.offset);
          }
          const targetKey = targetDate ? toDateKey(targetDate) : "";
          const isShortcutBooked =
            (unit && unit.status !== "aktif") ||
            (targetKey ? isDateBooked(targetKey) : false);
          const isActive = Boolean(
            !isShortcutBooked && targetKey && selectedDateKey === targetKey
          );

          return (
            <button
              key={shortcut.label}
              type="button"
              disabled={isShortcutBooked}
              onClick={() => selectQuickOffset(shortcut.offset)}
              className={`rounded-full px-3.5 py-1 text-[11.5px] font-semibold transition-all ${
                isShortcutBooked
                  ? "bg-[#F5F5F7] text-[#86868B]/50 line-through cursor-not-allowed"
                  : isActive
                  ? "bg-[#0071E3] text-white shadow-2xs cursor-pointer"
                  : "bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] cursor-pointer"
              }`}
            >
              {shortcut.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-7 gap-1.5 mb-2 text-center">
        {DAY_HEADERS.map((dayName) => (
          <div
            key={dayName}
            className="py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#86868B]"
          >
            {dayName}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {monthlyCells.map((cell, idx) => {
          if (!cell.dateKey || cell.dayNumber === null) {
            return <div key={`empty-${idx}`} className="h-11" />;
          }

          const isSelected =
            cell.status === "available" && cell.dateKey === selectedDateKey;
          const hasFreeSiblingOnDate = Boolean(
            hasMultipleUnits &&
              cell.isBooked &&
              !cell.isPast &&
              cell.dateKey &&
              groupUnits.some(
                (u) =>
                  u.id !== unit.id &&
                  u.status === "aktif" &&
                  !isDateBookedForUnit(u.id, cell.dateKey as string)
              )
          );
          const isDisabled =
            cell.isPast || (cell.status === "reserved" && !hasFreeSiblingOnDate);
          const isPartialDay =
            !cell.isPast &&
            cell.bookingKind === "partial" &&
            unit.status === "aktif";
          const colIdx = idx % 7;
          const isTooltipForcedOpen = tappedTooltipDateKey === cell.dateKey;

          const tooltipConfig = hasFreeSiblingOnDate
            ? {
                dotClass: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]",
                title: `Unit ${unit.warna} penuh disewa`,
                subtitle: "Warna lain tersedia • Klik untuk lihat",
                extraLine: "",
              }
            : cell.isBooked && !cell.isPast
            ? {
                dotClass: "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.75)]",
                title: "Penuh Disewa / Direservasi",
                subtitle: `${cell.dayNumber} ${MONTH_NAMES_ID[viewMonth]} ${viewYear} • Tidak tersedia`,
                extraLine: "",
              }
            : isPartialDay
            ? {
                dotClass: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]",
                title: "Sebagian Tersedia (Sewa Per Jam)",
                subtitle: `Terisi: ${cell.bookedLabel}`,
                extraLine: `Bisa sewa: ${cell.freeLabel}`,
              }
            : unit.status === "perawatan" && !cell.isPast
            ? {
                dotClass: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]",
                title: "Unit Dalam Perawatan",
                subtitle: "Sementara belum dapat disewa",
                extraLine: "",
              }
            : cell.isPast
            ? {
                dotClass: "bg-zinc-400",
                title: "Tanggal Sudah Terlewat",
                subtitle: `${cell.dayNumber} ${MONTH_NAMES_ID[viewMonth]} ${viewYear}`,
                extraLine: "",
              }
            : {
                dotClass: "bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.7)]",
                title: isSelected
                  ? "Tanggal Terpilih"
                  : "Tersedia Seharian",
                subtitle: `${cell.dayNumber} ${MONTH_NAMES_ID[viewMonth]} ${viewYear} • 09:00 – 22:00 WIB`,
                extraLine: "",
              };

          const tooltipPosClass =
            colIdx <= 1
              ? "left-0"
              : colIdx >= 5
              ? "right-0"
              : "left-1/2 -translate-x-1/2";
          const arrowPosClass =
            colIdx <= 1
              ? "left-4"
              : colIdx >= 5
              ? "right-4"
              : "left-1/2 -translate-x-1/2";

          return (
            <div
              key={cell.dateKey}
              className="relative group"
              onClick={() => {
                // Izinkan ketuk di HP pada tanggal terbooking agar tooltip tampil halus
                if (cell.isBooked && !cell.isPast && !hasFreeSiblingOnDate) {
                  setTappedTooltipDateKey((prev) =>
                    prev === cell.dateKey ? null : cell.dateKey
                  );
                }
              }}
            >
              {/* Custom Apple-Style Floating Tooltip */}
              <div
                role="tooltip"
                className={`pointer-events-none absolute bottom-full ${tooltipPosClass} mb-2 z-30 w-max max-w-[240px] rounded-2xl bg-[#11131A]/95 backdrop-blur-md px-3 py-2 text-left border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.32)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isTooltipForcedOpen
                    ? "opacity-100 translate-y-0 scale-100"
                    : "opacity-0 translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:translate-y-0 group-focus-within:scale-100"
                }`}
              >
                <div className="flex items-start gap-2">
                  <span
                    className={`mt-1 h-2 w-2 shrink-0 rounded-full ${tooltipConfig.dotClass}`}
                  />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold leading-snug text-white whitespace-nowrap">
                      {tooltipConfig.title}
                    </p>
                    <p
                      className={`text-[10px] font-medium leading-tight mt-0.5 whitespace-nowrap ${
                        isPartialDay ? "text-amber-300" : "text-white/70"
                      }`}
                    >
                      {tooltipConfig.subtitle}
                    </p>
                    {tooltipConfig.extraLine && (
                      <p className="text-[10px] font-semibold leading-tight text-emerald-300 mt-0.5 whitespace-nowrap">
                        {tooltipConfig.extraLine}
                      </p>
                    )}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`absolute top-full ${arrowPosClass} -mt-[5px] h-2.5 w-2.5 rotate-45 bg-[#11131A]/95 border-r border-b border-white/15`}
                />
              </div>

              <button
                type="button"
                disabled={isDisabled}
                aria-label={`${cell.dayNumber} ${MONTH_NAMES_ID[viewMonth]} ${viewYear} — ${tooltipConfig.title}`}
                onClick={() => {
                  if (!cell.dateKey) return;
                  setTappedTooltipDateKey(null);
                  if (hasFreeSiblingOnDate) {
                    setBookedDateHint(cell.dateKey);
                    return;
                  }
                  setBookedDateHint(null);
                  setSelectedDateKey(cell.dateKey);
                }}
                className={`relative w-full flex flex-col items-center justify-center h-11 rounded-xl text-[13px] font-semibold transition-all ${
                  isSelected
                    ? isPartialDay
                      ? "bg-[#0071E3] text-white shadow-sm shadow-[#0071E3]/30 ring-2 ring-amber-400 scale-[1.03]"
                      : "bg-[#0071E3] text-white shadow-sm shadow-[#0071E3]/30 scale-[1.03]"
                    : cell.isBooked && !cell.isPast
                    ? `bg-red-50 text-red-600/85 border border-red-200/80 line-through ${
                        hasFreeSiblingOnDate
                          ? "cursor-pointer hover:border-[#0071E3]/60"
                          : "cursor-not-allowed"
                      }`
                    : isPartialDay
                    ? "bg-amber-50 text-amber-800 border border-amber-300/90 hover:bg-amber-100 hover:border-amber-500 cursor-pointer"
                    : isDisabled
                    ? "bg-[#F5F5F7]/50 text-[#D2D2D7] cursor-not-allowed"
                    : cell.isToday
                    ? "bg-[#E8F2FF] text-[#0071E3] border border-[#0071E3]/40 hover:bg-[#0071E3] hover:text-white cursor-pointer"
                    : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF] hover:text-[#0071E3] cursor-pointer"
                }`}
              >
                <span>{cell.dayNumber}</span>
                <span
                  className={`mt-0.5 h-1 w-1 rounded-full ${
                    isSelected
                      ? isPartialDay
                        ? "bg-amber-300"
                        : "bg-white"
                      : cell.isBooked && !cell.isPast
                      ? "bg-red-500"
                      : isPartialDay
                      ? "bg-amber-500"
                      : isDisabled
                      ? "bg-transparent"
                      : "bg-[#0071E3]"
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {bookedDateHint && alternativeUnitsForBookedHint.length > 0 && (
        <div className="mt-3.5 rounded-2xl bg-[#E8F2FF]/75 border border-[#0071E3]/25 p-3 space-y-2">
          <p className="text-[11.5px] font-medium text-[#1D1D1F]">
            Unit <span className="font-bold">{unit.warna}</span> sudah disewa
            pada{" "}
            <span className="font-bold text-[#0071E3]">
              {formatFullIndonesianDate(bookedDateHint, todayKey)}
            </span>
            , namun unit lain masih tersedia:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {alternativeUnitsForBookedHint.map(({ unit: altUnit, idx }) => (
              <button
                key={altUnit.id}
                type="button"
                onClick={() => {
                  const targetKey = bookedDateHint;
                  setSelectedUnitIdx(idx);
                  setSelectedDateKey(targetKey);
                  setBookedDateHint(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#0071E3] px-3 py-1 text-[11px] font-semibold text-[#0071E3] hover:text-white border border-[#0071E3]/30 transition-colors cursor-pointer"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-black/20"
                  style={{
                    backgroundColor:
                      altUnit.color_hex || getColorHex(altUnit.warna),
                  }}
                />
                <span>
                  Pindah ke {altUnit.warna} ({altUnit.storage} • BH{" "}
                  {altUnit.battery_health}) →
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {selectedDateBookingInfo?.kind === "partial" && (
        <div className="mt-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/35 px-3.5 py-2.5 text-[11.5px] leading-snug text-amber-800 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
            <span>Tersedia Sebagian pada {selectedDateLabel}</span>
          </p>
          <p className="text-[11px]">
            Unit terisi pukul <strong>{selectedDateBookingInfo.bookedLabel}</strong>, namun{" "}
            <strong className="text-emerald-700">
              bisa disewa pukul {selectedDateBookingInfo.freeLabel}
            </strong>
            .
          </p>
        </div>
      )}

      <div className="mt-4 pt-3.5 border-t border-[#F5F5F7] flex items-center justify-between text-[12px]">
        <span className="text-[#6E6E73]">Tanggal Terpilih:</span>
        <span className="font-bold text-[#0071E3]">{selectedDateLabel}</span>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col bg-[#F5F5F7] min-h-screen">
      {/* Main Content */}
      <div className="mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        {/* Back Button Only */}
        <div className="mb-5">
          <BackButton fallbackHref="/katalog" />
        </div>

        {/* MOBILE / RESPONSIVE ORDER */}
        <div className="flex flex-col gap-6 lg:hidden">
          {studioCard}
          {renderTitleAndDesc(true)}
          {specsSection}
          {pricingSection}
          {calendarSection}
          {summaryCard}
          {branchCard}
        </div>

        {/* DESKTOP LANDSCAPE 2-COLUMN LAYOUT */}
        <div className="hidden lg:grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 space-y-6">
            {studioCard}
            {specsSection}
            {summaryCard}
            {branchCard}
          </div>

          <div className="lg:col-span-6 space-y-6">
            {renderTitleAndDesc(false)}
            {pricingSection}
            {calendarSection}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DetailUnitPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F5F7] py-16 text-center text-sm text-[#6E6E73]">
          Memuat spesifikasi detail iPhone...
        </div>
      }
    >
      <DetailUnitContent />
    </Suspense>
  );
}
