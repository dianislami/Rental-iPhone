export interface Branch {
  id: string;
  nama_cabang: string;
  alamat: string | null;
  kota: string;
  no_whatsapp?: string | null;
  google_maps_url?: string | null;
  created_at?: string;
  // Computed from real database relations
  unit_count?: number;
}

export interface PriceVariant {
  id: string;
  iphone_id: string;
  nama_varian: string;
  harga: number;
  harga_promo: number | null;
  badge: string | null;
  promo_description: string | null;
  promo_start: string | null;
  promo_end: string | null;
  is_active: boolean;
  created_at?: string;
  iphones?: {
    nama_unit: string;
    tipe: string;
    storage: string;
  } | null;
}

export interface IphoneUnit {
  id: string;
  branch_id: string;
  nama_unit: string;
  tipe: string;
  storage: string;
  warna: string;
  battery_health: string;
  status: "aktif" | "perawatan" | "nonaktif";
  deskripsi: string | null;
  image_url: string | null;
  display_order: number;
  created_at?: string;
  branches?: {
    nama_cabang: string;
    kota: string;
  } | null;
  // Computed from real database fields & price_variants
  color_hex?: string;
  highlight_badge?: string | null;
  availability_label?: string;
  price_per_day?: number | null;
  original_price_per_day?: number | null;
  display_variant_name?: string | null;
  discount_percent?: number | null;
  has_active_promo?: boolean;
  rental_count?: number;
  variants?: PriceVariant[];
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(amount)
    .replace("Rp", "Rp ");
}

export function getColorHex(colorName: string): string {
  const lower = (colorName || "").toLowerCase();
  if (lower.includes("cosmic orange") || lower.includes("coral") || lower.includes("orange"))
    return "#E86C4A";
  if (lower.includes("burgundy")) return "#6B1D2F";
  if (lower.includes("glacier")) return "#D6E6F2";
  if (lower.includes("sierra blue")) return "#9BB5CE";
  if (lower.includes("pacific blue")) return "#2D4E68";
  if (lower.includes("deep blue")) return "#1D3557";
  if (lower.includes("midnight green") || lower.includes("alpine green"))
    return "#4E5851";
  if (lower.includes("teal")) return "#4C8C8A";
  if (lower.includes("deep purple")) return "#594F63";
  if (lower.includes("purple") || lower.includes("ungu")) return "#B8AFE6";
  if (lower.includes("starlight")) return "#F0ECE1";
  if (lower.includes("graphite") || lower.includes("space gray"))
    return "#535150";
  if (lower.includes("space black") || lower.includes("midnight") || lower.includes("black") || lower.includes("hitam"))
    return "#2B2B2D";
  if (lower.includes("desert") || lower.includes("gold") || lower.includes("emas"))
    return "#D4AF37";
  if (
    lower.includes("natural") ||
    (lower.includes("titanium") &&
      !lower.includes("blue") &&
      !lower.includes("black") &&
      !lower.includes("white"))
  )
    return "#9A968E";
  if (lower.includes("blue") && lower.includes("titanium")) return "#475361";
  if (
    lower.includes("ultramarine") ||
    lower.includes("blue") ||
    lower.includes("biru")
  )
    return "#0071E3";
  if (
    lower.includes("white") ||
    lower.includes("silver") ||
    lower.includes("putih") ||
    lower.includes("perak")
  )
    return "#EBECE7";
  if (
    lower.includes("pink") ||
    lower.includes("rose") ||
    lower.includes("merah muda")
  )
    return "#F4B6C2";
  if (lower.includes("red") || lower.includes("merah")) return "#D92D20";
  if (lower.includes("green") || lower.includes("hijau")) return "#68A377";
  if (lower.includes("yellow") || lower.includes("kuning")) return "#FACC15";
  return "#323130";
}

export function getLocalTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type PromoStatus = "none" | "upcoming" | "active" | "expired";

export function getPromoStatus(
  variant: Pick<
    PriceVariant,
    "harga" | "harga_promo" | "promo_start" | "promo_end"
  >,
  todayKey?: string
): PromoStatus {
  const harga = Number(variant.harga);
  const hargaPromo =
    variant.harga_promo === null || variant.harga_promo === undefined
      ? null
      : Number(variant.harga_promo);

  if (
    hargaPromo === null ||
    !Number.isFinite(harga) ||
    !Number.isFinite(hargaPromo) ||
    hargaPromo <= 0 ||
    hargaPromo >= harga
  ) {
    return "none";
  }

  const today = todayKey || getLocalTodayDateKey();
  const start = (variant.promo_start || "").slice(0, 10);
  const end = (variant.promo_end || "").slice(0, 10);

  if (end && today > end) return "expired";
  if (start && today < start) return "upcoming";
  return "active";
}

export function isPromoValid(
  variant: Pick<
    PriceVariant,
    "harga" | "harga_promo" | "promo_start" | "promo_end"
  >,
  todayKey?: string
): boolean {
  return getPromoStatus(variant, todayKey) === "active";
}

export function getEffectivePrice(
  variant: Pick<
    PriceVariant,
    "harga" | "harga_promo" | "promo_start" | "promo_end"
  >,
  todayKey?: string
): number {
  const harga = Number(variant.harga);
  const hargaPromo =
    variant.harga_promo === null || variant.harga_promo === undefined
      ? null
      : Number(variant.harga_promo);
  return isPromoValid(variant, todayKey) && hargaPromo ? hargaPromo : harga;
}

export const BRANCH_ARCHIVE_PREFIX = "[ARSIP] ";

export function isBranchArchived(
  branch: Pick<Branch, "nama_cabang"> | null | undefined
): boolean {
  if (!branch?.nama_cabang) return false;
  return branch.nama_cabang.trim().toUpperCase().startsWith("[ARSIP]");
}

export function getBranchDisplayName(
  branch: Pick<Branch, "nama_cabang"> | null | undefined
): string {
  if (!branch?.nama_cabang) return "";
  return branch.nama_cabang.replace(/^\[ARSIP\]\s*/i, "").trim();
}

export function normalizeIndonesianPhone(
  phone: string | null | undefined
): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function validateWhatsAppNumber(
  phone: string
): { valid: boolean; error?: string } {
  const trimmed = phone.trim();
  if (!trimmed) {
    return { valid: false, error: "Nomor WhatsApp wajib diisi." };
  }
  if (/[a-zA-Z]/.test(trimmed)) {
    return {
      valid: false,
      error: "Nomor WhatsApp tidak boleh mengandung huruf.",
    };
  }
  if (/[^0-9+\-\s()]/.test(trimmed)) {
    return {
      valid: false,
      error:
        "Nomor WhatsApp hanya boleh berisi angka dan simbol +, -, spasi, atau tanda kurung.",
    };
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) {
    return {
      valid: false,
      error:
        "Nomor WhatsApp harus terdiri dari 8–15 digit angka (contoh: 081234567890 atau +62 812-3456-7890).",
    };
  }
  return { valid: true };
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message?: string
): string | null {
  if (!phone) return null;
  const normalized = normalizeIndonesianPhone(phone);
  if (normalized.length < 8) return null;
  const base = `https://wa.me/${normalized}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function getBranchGoogleMapsUrl(
  branch: Pick<Branch, "nama_cabang" | "alamat" | "kota" | "google_maps_url">
): string {
  const saved = (branch.google_maps_url || "").trim();
  if (saved) return saved;
  const query = [branch.nama_cabang, branch.alamat, branch.kota]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    query
  )}`;
}

export function extractGoogleMapsEmbedFromUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Sudah berupa URL embed resmi Google Maps
  if (/google\.[^/]+\/maps\/embed/i.test(trimmed)) {
    return trimmed;
  }

  // 1. Koordinat pin presisi (!3dLAT!4dLNG)
  const pinMatch = trimmed.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (pinMatch) {
    return `https://maps.google.com/maps?q=${pinMatch[1]},${pinMatch[2]}&z=16&output=embed`;
  }

  // 2. Koordinat viewport (@LAT,LNG)
  const atMatch = trimmed.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) {
    return `https://maps.google.com/maps?q=${atMatch[1]},${atMatch[2]}&z=16&output=embed`;
  }

  // 3. Query parameter ?q=... atau ?query=...
  try {
    const parsed = new URL(trimmed);
    const qParam =
      parsed.searchParams.get("q") || parsed.searchParams.get("query");
    if (qParam && qParam.trim()) {
      return `https://maps.google.com/maps?q=${encodeURIComponent(
        qParam.trim()
      )}&z=16&output=embed`;
    }

    // 4. Nama tempat di path /maps/place/<PlaceName>
    const placeMatch = parsed.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (placeMatch && placeMatch[1]) {
      const placeName = decodeURIComponent(placeMatch[1].replace(/\+/g, " "));
      return `https://maps.google.com/maps?q=${encodeURIComponent(
        placeName
      )}&z=16&output=embed`;
    }
  } catch {
    return null;
  }

  return null;
}

export function isShortGoogleMapsUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    return host === "maps.app.goo.gl" || host === "goo.gl";
  } catch {
    return false;
  }
}

export function getFallbackGoogleMapsEmbedUrl(fallbackQuery: string): string {
  const clean = fallbackQuery.trim() || "Aceh, Indonesia";
  return `https://maps.google.com/maps?q=${encodeURIComponent(
    clean
  )}&z=15&output=embed`;
}

export function enrichBranchWithUnits(
  raw: Branch,
  allIphones: IphoneUnit[]
): Branch {
  const count = allIphones.filter(
    (u) =>
      u.branch_id === raw.id ||
      (u.branches?.nama_cabang &&
        u.branches.nama_cabang.toLowerCase() === raw.nama_cabang.toLowerCase())
  ).length;

  return {
    ...raw,
    no_whatsapp: raw.no_whatsapp ? raw.no_whatsapp.trim() : null,
    google_maps_url: raw.google_maps_url ? raw.google_maps_url.trim() : null,
    unit_count: count,
  };
}

export function enrichIphoneUnit(
  unit: IphoneUnit,
  allVariants: PriceVariant[]
): IphoneUnit {
  // Ambil hanya varian harga aktif milik unit iPhone ini dari database
  const unitVariants = allVariants
    .filter((v) => v.iphone_id === unit.id && v.is_active !== false)
    .sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));

  // Cari semua varian yang memiliki promo diskon aktif
  const activePromoVariants = unitVariants.filter((v) => isPromoValid(v));

  let bestPromoVariant: PriceVariant | null = null;
  let bestDiscountPct = 0;
  for (const v of activePromoVariants) {
    const h = Number(v.harga);
    const hp = Number(v.harga_promo);
    if (Number.isFinite(h) && Number.isFinite(hp) && h > 0 && hp > 0 && hp < h) {
      const pct = Math.round(((h - hp) / h) * 100);
      if (pct > bestDiscountPct) {
        bestDiscountPct = pct;
        bestPromoVariant = v;
      }
    }
  }

  // Cari varian harian (1 hari / 24 jam / harian)
  const dailyVariant =
    unitVariants.find(
      (v) =>
        v.nama_varian.toLowerCase().includes("1 hari") ||
        v.nama_varian.toLowerCase().includes("24 jam") ||
        v.nama_varian.toLowerCase().includes("harian")
    ) || null;

  // Prioritaskan varian harian jika sedang promo; jika tidak, tampilkan varian yang berdiskon agar harga coret & harga diskon tampil akurat
  const displayVariant =
    (dailyVariant && isPromoValid(dailyVariant) ? dailyVariant : null) ||
    bestPromoVariant ||
    dailyVariant ||
    unitVariants[0] ||
    null;

  const promoActive = displayVariant ? isPromoValid(displayVariant) : false;
  const effectivePrice = displayVariant
    ? getEffectivePrice(displayVariant)
    : null;
  const originalPrice =
    displayVariant && promoActive ? Number(displayVariant.harga) : null;

  const primaryDiscountPct =
    originalPrice && effectivePrice && originalPrice > effectivePrice
      ? Math.round(((originalPrice - effectivePrice) / originalPrice) * 100)
      : null;

  const discountPct =
    primaryDiscountPct && primaryDiscountPct > 0
      ? primaryDiscountPct
      : bestDiscountPct > 0
      ? bestDiscountPct
      : null;

  const hasActivePromo = activePromoVariants.length > 0;

  // Prioritaskan badge manual dari varian promo aktif, lalu badge otomatis "DISKON X%", lalu badge manual lainnya
  const promoBadgeFromDb =
    (promoActive && displayVariant?.badge?.trim()) ||
    bestPromoVariant?.badge?.trim() ||
    activePromoVariants.find((v) => v.badge && v.badge.trim())?.badge?.trim() ||
    null;

  // Badge manual hanya diambil dari varian yang TIDAK sedang dalam status promo kedaluwarsa/belum aktif
  const anyManualBadge =
    unitVariants
      .find(
        (v) =>
          v.badge &&
          v.badge.trim() &&
          (getPromoStatus(v) === "none" || getPromoStatus(v) === "active")
      )
      ?.badge?.trim() || null;

  const badgeFromDb =
    promoBadgeFromDb ||
    (discountPct ? `DISKON ${discountPct}%` : null) ||
    anyManualBadge;

  const rawVariantName = displayVariant?.nama_varian?.trim() || null;
  const normalizedVariantLabel = rawVariantName
    ? /^(1\s*hari(\s*\(24\s*jam\))?|24\s*jam|harian)$/i.test(rawVariantName)
      ? "hari"
      : rawVariantName.toLowerCase()
    : "hari";

  return {
    ...unit,
    color_hex: getColorHex(unit.warna),
    price_per_day: effectivePrice,
    original_price_per_day: originalPrice,
    display_variant_name: normalizedVariantLabel,
    discount_percent: discountPct,
    has_active_promo: hasActivePromo,
    highlight_badge: badgeFromDb,
    availability_label:
      unit.status === "aktif"
        ? "TERSEDIA"
        : unit.status === "perawatan"
        ? "PERAWATAN"
        : "NONAKTIF",
    rental_count: Number(unit.rental_count) || 0,
    variants: unitVariants,
  };
}

export interface CatalogUnitGroup {
  groupKey: string;
  primaryUnit: IphoneUnit;
  units: IphoneUnit[];
  totalStock: number;
  activeStock: number;
  totalRentalCount: number;
  uniqueColors: Array<{
    warna: string;
    colorHex: string;
    unitId: string;
  }>;
  uniqueStorages: string[];
}

/**
 * Kunci pengelompokan unit fisik dengan model & cabang yang sama
 * (mis. 3 unit "iPhone 13" di Cabang Banda Aceh dengan warna/storage/BH berbeda & harga sama).
 */
export function getCatalogGroupKey(
  unit: Pick<IphoneUnit, "branch_id" | "nama_unit">
): string {
  return `${unit.branch_id || "default"}::${(unit.nama_unit || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")}`;
}

/**
 * Konversi display_order menjadi peringkat prioritas:
 * 1 = paling atas, 2 = kedua, dst. Nilai 0 (atau kosong) dianggap otomatis/paling bawah.
 */
export function getDisplayOrderRank(order?: number | null): number {
  const n = Number(order);
  return Number.isFinite(n) && n > 0 ? n : Number.MAX_SAFE_INTEGER;
}

/**
 * Mengambil seluruh unit saudara (sibling) dengan model & cabang yang sama.
 */
export function findSiblingUnits(
  target: Pick<IphoneUnit, "id" | "branch_id" | "nama_unit">,
  allUnits: IphoneUnit[],
  includeSelf = true
): IphoneUnit[] {
  const key = getCatalogGroupKey(target);
  return allUnits
    .filter(
      (u) =>
        getCatalogGroupKey(u) === key && (includeSelf || u.id !== target.id)
    )
    .sort((a, b) => {
      const aActive = a.status === "aktif" ? 1 : 0;
      const bActive = b.status === "aktif" ? 1 : 0;
      if (bActive !== aActive) return bActive - aActive;
      const orderDiff =
        getDisplayOrderRank(a.display_order) -
        getDisplayOrderRank(b.display_order);
      if (orderDiff !== 0) return orderDiff;
      return (a.created_at || "").localeCompare(b.created_at || "");
    });
}

/**
 * Mengelompokkan beberapa unit fisik bermodel sama pada cabang yang sama
 * menjadi 1 kartu katalog dengan dukungan multi-warna, stok gabungan, & harga terbagi.
 */
export function groupCatalogUnits(units: IphoneUnit[]): CatalogUnitGroup[] {
  const grouped = new Map<string, IphoneUnit[]>();

  for (const unit of units) {
    const key = getCatalogGroupKey(unit);
    const list = grouped.get(key);
    if (list) {
      list.push(unit);
    } else {
      grouped.set(key, [unit]);
    }
  }

  const results: CatalogUnitGroup[] = [];

  for (const [groupKey, rawList] of grouped.entries()) {
    const sortedUnits = [...rawList].sort((a, b) => {
      const aActive = a.status === "aktif" ? 1 : 0;
      const bActive = b.status === "aktif" ? 1 : 0;
      if (bActive !== aActive) return bActive - aActive;

      const aHasImg = a.image_url ? 1 : 0;
      const bHasImg = b.image_url ? 1 : 0;
      if (bHasImg !== aHasImg) return bHasImg - aHasImg;

      const orderDiff =
        getDisplayOrderRank(a.display_order) -
        getDisplayOrderRank(b.display_order);
      if (orderDiff !== 0) return orderDiff;

      return (a.created_at || "").localeCompare(b.created_at || "");
    });

    // Jika ada sibling yang belum memiliki varian harga sendiri, warisi dari unit grup yang memiliki varian
    const donorWithVariants =
      sortedUnits.find((u) => (u.variants?.length || 0) > 0) || sortedUnits[0];

    const normalizedUnits = sortedUnits.map((u) => {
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

    const totalRentalCount = normalizedUnits.reduce(
      (sum, u) => sum + (Number(u.rental_count) || 0),
      0
    );

    const activeStock = normalizedUnits.filter(
      (u) => u.status === "aktif"
    ).length;

    const colorSeen = new Set<string>();
    const uniqueColors: Array<{
      warna: string;
      colorHex: string;
      unitId: string;
    }> = [];
    for (const u of normalizedUnits) {
      const normColor = (u.warna || "").trim().toLowerCase();
      if (normColor && !colorSeen.has(normColor)) {
        colorSeen.add(normColor);
        uniqueColors.push({
          warna: u.warna,
          colorHex: u.color_hex || getColorHex(u.warna),
          unitId: u.id,
        });
      }
    }

    const storageSeen = new Set<string>();
    const uniqueStorages: string[] = [];
    for (const u of normalizedUnits) {
      const st = (u.storage || "").trim();
      if (st && !storageSeen.has(st.toLowerCase())) {
        storageSeen.add(st.toLowerCase());
        uniqueStorages.push(st);
      }
    }

    const basePrimary = normalizedUnits[0];
    const primaryUnit: IphoneUnit = {
      ...basePrimary,
      rental_count: totalRentalCount,
      status: activeStock > 0 ? "aktif" : basePrimary.status,
      availability_label:
        activeStock > 0
          ? "TERSEDIA"
          : basePrimary.status === "perawatan"
          ? "PERAWATAN"
          : "NONAKTIF",
    };

    results.push({
      groupKey,
      primaryUnit,
      units: normalizedUnits,
      totalStock: normalizedUnits.length,
      activeStock,
      totalRentalCount,
      uniqueColors,
      uniqueStorages,
    });
  }

  return results;
}

export function sortCatalogGroupsByMostBooked(
  groups: CatalogUnitGroup[]
): CatalogUnitGroup[] {
  const groupRank = (g: CatalogUnitGroup) =>
    Math.min(...g.units.map((u) => getDisplayOrderRank(u.display_order)));

  return [...groups].sort((a, b) => {
    const aActive = a.activeStock > 0 ? 1 : 0;
    const bActive = b.activeStock > 0 ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;

    if (b.totalRentalCount !== a.totalRentalCount) {
      return b.totalRentalCount - a.totalRentalCount;
    }

    const aPromo = a.primaryUnit.has_active_promo ? 1 : 0;
    const bPromo = b.primaryUnit.has_active_promo ? 1 : 0;
    if (bPromo !== aPromo) return bPromo - aPromo;

    return groupRank(a) - groupRank(b);
  });
}

export function sortCatalogGroupsByPopularAndPromo(
  groups: CatalogUnitGroup[]
): CatalogUnitGroup[] {
  const groupRank = (g: CatalogUnitGroup) =>
    Math.min(...g.units.map((u) => getDisplayOrderRank(u.display_order)));

  const scoreOf = (g: CatalogUnitGroup): number => {
    const u = g.primaryUnit;
    const hasPromo =
      Boolean(u.has_active_promo) ||
      Boolean(u.discount_percent && u.discount_percent > 0);
    const discountBonus = hasPromo
      ? 100 + Math.min(Number(u.discount_percent) || 0, 50)
      : 0;
    const popularityBonus = g.totalRentalCount * 30;
    return discountBonus + popularityBonus;
  };

  return [...groups].sort((a, b) => {
    const aActive = a.activeStock > 0 ? 1 : 0;
    const bActive = b.activeStock > 0 ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;

    // Prioritas eksplisit display_order (1 = paling atas, 2 = kedua, dst.; 0 = otomatis)
    const rankA = groupRank(a);
    const rankB = groupRank(b);
    if (rankA !== rankB) return rankA - rankB;

    const diff = scoreOf(b) - scoreOf(a);
    if (diff !== 0) return diff;

    if (b.totalRentalCount !== a.totalRentalCount) {
      return b.totalRentalCount - a.totalRentalCount;
    }

    return (a.primaryUnit.nama_unit || "").localeCompare(
      b.primaryUnit.nama_unit || ""
    );
  });
}

/**
 * Urutan Homepage ("Unit Paling Diminati"):
 * Unit aktif di atas perawatan -> jumlah pemesanan terbanyak -> diskon aktif -> display_order (1 paling atas)
 */
export function sortUnitsByMostBooked(units: IphoneUnit[]): IphoneUnit[] {
  return [...units].sort((a, b) => {
    const aActive = a.status === "aktif" ? 1 : 0;
    const bActive = b.status === "aktif" ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;

    const aOrders = Number(a.rental_count) || 0;
    const bOrders = Number(b.rental_count) || 0;
    if (bOrders !== aOrders) return bOrders - aOrders;

    const aPromo = a.has_active_promo ? 1 : 0;
    const bPromo = b.has_active_promo ? 1 : 0;
    if (bPromo !== aPromo) return bPromo - aPromo;

    return (
      getDisplayOrderRank(a.display_order) -
      getDisplayOrderRank(b.display_order)
    );
  });
}

/**
 * Urutan Default Katalog Publik ("Terlaris & Promo"):
 * Unit dengan display_order >= 1 (1 = paling atas) diutamakan, lalu bobot promo + laris.
 */
export function sortUnitsByPopularAndPromo(units: IphoneUnit[]): IphoneUnit[] {
  const scoreOf = (u: IphoneUnit): number => {
    const orders = Number(u.rental_count) || 0;
    const hasPromo =
      Boolean(u.has_active_promo) ||
      Boolean(u.discount_percent && u.discount_percent > 0);
    const discountBonus = hasPromo
      ? 100 + Math.min(Number(u.discount_percent) || 0, 50)
      : 0;
    const popularityBonus = orders * 30;
    return discountBonus + popularityBonus;
  };

  return [...units].sort((a, b) => {
    const aActive = a.status === "aktif" ? 1 : 0;
    const bActive = b.status === "aktif" ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;

    const rankDiff =
      getDisplayOrderRank(a.display_order) -
      getDisplayOrderRank(b.display_order);
    if (rankDiff !== 0) return rankDiff;

    const diff = scoreOf(b) - scoreOf(a);
    if (diff !== 0) return diff;

    return (Number(b.rental_count) || 0) - (Number(a.rental_count) || 0);
  });
}
