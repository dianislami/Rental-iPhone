export interface Branch {
  id: string;
  nama_cabang: string;
  alamat: string | null;
  kota: string;
  created_at?: string;
  // Computed from real database relations
  unit_count?: number;
  google_maps_url?: string;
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

  const query = [raw.nama_cabang, raw.alamat, raw.kota]
    .filter(Boolean)
    .join(", ");

  return {
    ...raw,
    unit_count: count,
    google_maps_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      query
    )}`,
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

/**
 * Urutan Homepage ("Unit Paling Diminati"):
 * Unit aktif di atas perawatan -> jumlah pemesanan terbanyak -> diskon aktif -> display_order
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

    return (a.display_order || 0) - (b.display_order || 0);
  });
}

/**
 * Urutan Default Katalog Publik ("Terlaris & Promo"):
 * Menggabungkan bobot unit berdiskon + jumlah pemesanan (laris).
 * Unit dengan diskon berada di posisi tinggi, dan unit yang banyak dipesan
 * juga otomatis naik ke urutan atas.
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

    const diff = scoreOf(b) - scoreOf(a);
    if (diff !== 0) return diff;

    const orderDiff = (Number(b.rental_count) || 0) - (Number(a.rental_count) || 0);
    if (orderDiff !== 0) return orderDiff;

    return (a.display_order || 0) - (b.display_order || 0);
  });
}
