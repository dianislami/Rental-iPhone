"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { IphoneVisual } from "@/components/public/IphoneVisual";
import { AdminDropdown } from "@/components/ui/AdminDropdown";
import { ConfirmActionModal } from "@/components/ui/ConfirmModal";
import {
  AlertTriangleIcon,
  BatteryIcon,
  BuildingIcon,
  CameraIcon,
  CheckIcon,
  ClipboardListIcon,
  CoffeeIcon,
  EditIcon,
  EyeIcon,
  GoogleMapsIcon,
  MapPinIcon,
  PackageIcon,
  PlusIcon,
  ReceiptIcon,
  SmartphoneIcon,
  StoreIcon,
  TrashIcon,
  UserIcon,
  WhatsAppIcon,
  WifiIcon,
  WrenchIcon,
} from "@/components/ui/Icons";
import {
  formatRupiah,
  getBranchDisplayName,
  getCatalogGroupKey,
  getColorHex,
  getEffectivePrice,
  getPromoStatus,
  isBranchArchived,
  isPromoValid,
  normalizeIndonesianPhone,
  validateWhatsAppNumber,
} from "@/lib/public-data";
import {
  Branch,
  CustomerRecord,
  ExpenseRecord,
  extractRentalFine,
  formatShortDateId,
  getPaidFineAmount,
  getRemainingCancelRefund,
  getRentalCancellationBreakdown,
  IphoneUnit,
  normalizePaymentHistory,
  normalizeProofAttachments,
  PriceVariant,
  ProofAttachment,
  RentalTransaction,
} from "@/lib/admin-types";
import { getWibTodayDateKey } from "@/lib/finance-analytics";
import {
  PendingProofFile,
  ProofUploadField,
  rollbackUploadedProofFiles,
  uploadPendingProofFilesWithRollback,
} from "@/components/admin/ProofUploadField";

// ======================================================
// 1. MODAL TAMBAH / EDIT CABANG (Reference Image 3)
// ======================================================
interface BranchModalProps {
  open: boolean;
  initialBranch: Branch | null;
  existingBranches?: Branch[];
  onClose: () => void;
  onSaved: () => void;
}

export function BranchModal(props: BranchModalProps) {
  if (!props.open) return null;
  return (
    <BranchModalInner
      key={props.initialBranch?.id || "new-branch"}
      {...props}
    />
  );
}

function BranchModalInner({
  initialBranch,
  existingBranches = [],
  onClose,
  onSaved,
}: BranchModalProps) {
  const [namaCabang, setNamaCabang] = useState(
    () => getBranchDisplayName(initialBranch)
  );
  const [kota, setKota] = useState(() => initialBranch?.kota || "");
  const [alamat, setAlamat] = useState(() => initialBranch?.alamat || "");
  const [noWhatsapp, setNoWhatsapp] = useState(
    () => initialBranch?.no_whatsapp || ""
  );
  const [googleMapsUrl, setGoogleMapsUrl] = useState(
    () => initialBranch?.google_maps_url || ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = namaCabang.trim();
    const trimmedKota = kota.trim();
    const trimmedWa = noWhatsapp.trim();
    const trimmedMaps = googleMapsUrl.trim();
    if (!trimmedName || !trimmedKota) {
      setError("Nama cabang dan kota wajib diisi.");
      return;
    }

    if (trimmedWa) {
      const waCheck = validateWhatsAppNumber(trimmedWa);
      if (!waCheck.valid) {
        setError(waCheck.error || "Nomor WhatsApp cabang tidak valid.");
        return;
      }
    }

    if (trimmedMaps) {
      try {
        const parsed = new URL(trimmedMaps);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }
      } catch {
        setError(
          "Tautan Google Maps tidak valid. Pastikan diawali dengan https:// atau http://."
        );
        return;
      }
    }

    // Validasi nama cabang tidak boleh sama persis dengan cabang yang sudah terdaftar
    const normalizedName = trimmedName.toLowerCase();
    const isDuplicateBranch = existingBranches.some(
      (b) =>
        b.id !== initialBranch?.id &&
        getBranchDisplayName(b).toLowerCase() === normalizedName
    );
    if (isDuplicateBranch) {
      setError(
        "Nama cabang sudah terdaftar. Tidak boleh sama persis dengan cabang yang sudah ada."
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const url = initialBranch
        ? `/api/branches/${initialBranch.id}`
        : "/api/branches";
      const method = initialBranch ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama_cabang: trimmedName,
          kota: trimmedKota,
          alamat: alamat.trim() || null,
          no_whatsapp: trimmedWa || null,
          google_maps_url: trimmedMaps || null,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Gagal menyimpan data cabang.");
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Terjadi kesalahan jaringan saat menyimpan cabang.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-5 overflow-hidden">
      <form
        onSubmit={handleFormSubmit}
        className="relative w-full max-w-xl max-h-[88vh] flex flex-col rounded-[28px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.18)] border border-[#D2D2D7]/70 overflow-hidden"
      >
        {/* FIXED HEADER */}
        <div className="shrink-0 px-6 sm:px-8 pt-5 sm:pt-6 pb-4 bg-white border-b border-[#F5F5F7] flex items-start justify-between gap-4 z-10">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
              <StoreIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-[#1D1D1F]">
                  {initialBranch ? "Edit Data Cabang" : "Tambah Cabang Baru"}
                </h2>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="shrink-0 flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-6 sm:px-8 py-5 space-y-5">
          {error && (
            <div className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-red-700">
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <p className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-widest text-[#0071E3] mb-3">
              <BuildingIcon className="h-3.5 w-3.5" />
              <span>1. INFORMASI CABANG &amp; LOKASI</span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Nama Cabang{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={namaCabang}
                  onChange={(e) => setNamaCabang(e.target.value)}
                  placeholder="Contoh: Banda Aceh Flagship / Bireuen Central"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Kota / Wilayah <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={kota}
                  onChange={(e) => setKota(e.target.value)}
                  placeholder="Contoh: Banda Aceh"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
              Alamat Lengkap Outlet{" "}
              <span className="font-normal text-[#86868B]">(Opsional)</span>
            </label>
            <textarea
              rows={3}
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              placeholder="Nama jalan, nomor bangunan, gampong/kelurahan, dan patokan landmark terdekat..."
              className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
            />
          </div>

          <div className="pt-1 border-t border-[#F5F5F7] space-y-4">
            <p className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-widest text-[#0071E3]">
              <WhatsAppIcon className="h-3.5 w-3.5" />
              <span>2. KONTAK WHATSAPP &amp; GOOGLE MAPS CABANG</span>
            </p>

            <div>
              <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                Nomor WhatsApp Cabang{" "}
                <span className="font-normal text-[#86868B]">(Opsional)</span>
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={noWhatsapp}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9+\-\s()]/g, "");
                  setNoWhatsapp(cleaned);
                }}
                placeholder="Contoh: 08xx-xxxx-xxxx atau +62 xxx-xxxx-xxxx"
                className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
              />
              <p className="mt-1.5 text-[11px] text-[#86868B]">
                Data internal nomor WhatsApp cabang khusus untuk dashboard Admin (website publik tetap memakai nomor Admin utama).
              </p>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                <GoogleMapsIcon className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Tautan Google Maps{" "}
                  <span className="font-normal text-[#86868B]">(Opsional)</span>
                </span>
              </label>
              <input
                type="url"
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                placeholder="https://maps.app.goo.gl/... atau https://www.google.com/maps/..."
                className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
              />
              <p className="mt-1.5 text-[11px] text-[#86868B]">
                Jika dikosongkan, tombol Maps akan mencari otomatis berdasarkan nama &amp; alamat cabang.
              </p>
            </div>
          </div>
        </div>

        {/* FIXED FOOTER */}
        <div className="shrink-0 px-6 sm:px-8 py-4 bg-white border-t border-[#F5F5F7] flex items-center justify-end gap-3 z-10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#F5F5F7] hover:bg-[#E5E5EA] px-5 py-2.5 text-[12.5px] font-semibold text-[#1D1D1F] transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 px-6 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
          >
            <CheckIcon className="h-3.5 w-3.5" />
            <span>
              {saving
                ? "Menyimpan..."
                : initialBranch
                ? "Simpan Perubahan Cabang"
                : "Simpan & Daftarkan Cabang"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}

// ======================================================
// 2. MODAL TAMBAH / EDIT UNIT IPHONE & VARIAN HARGA (Image 4)
// ======================================================
interface DraftVariant {
  id?: string;
  nama_varian: string;
  harga: string;
  harga_promo: string;
  promo_start: string;
  promo_end: string;
  badge: string;
  promo_description: string;
  is_active: boolean;
}

interface IphoneUnitModalProps {
  open: boolean;
  initialUnit: IphoneUnit | null;
  cloneFromUnit?: IphoneUnit | null;
  allUnits?: IphoneUnit[];
  branches: Branch[];
  defaultBranchId?: string;
  existingVariants: PriceVariant[];
  onClose: () => void;
  onSaved: () => void;
}

export interface IphoneModelSpec {
  model: string;
  storages: string[];
  colors: string[];
}

export const IPHONE_MODEL_SPECS: IphoneModelSpec[] = [
  {
    model: "iPhone XR",
    storages: ["64 GB", "128 GB", "256 GB"],
    colors: ["Black", "White", "Blue", "Yellow", "Coral", "Red"],
  },
  {
    model: "iPhone 11",
    storages: ["64 GB", "128 GB", "256 GB"],
    colors: ["Black", "Green", "Yellow", "Purple", "Red", "White"],
  },
  {
    model: "iPhone 11 Pro",
    storages: ["64 GB", "256 GB", "512 GB"],
    colors: ["Silver", "Space Gray", "Gold", "Midnight Green"],
  },
  {
    model: "iPhone 13",
    storages: ["128 GB", "256 GB", "512 GB"],
    colors: ["Red", "Starlight", "Midnight", "Blue", "Pink", "Green"],
  },
  {
    model: "iPhone 12 Pro",
    storages: ["128 GB", "256 GB", "512 GB"],
    colors: ["Silver", "Graphite", "Gold", "Pacific Blue"],
  },
  {
    model: "iPhone 13 Pro",
    storages: ["128 GB", "256 GB", "512 GB", "1 TB"],
    colors: ["Graphite", "Gold", "Silver", "Sierra Blue", "Alpine Green"],
  },
  {
    model: "iPhone 13 Pro Max",
    storages: ["128 GB", "256 GB", "512 GB", "1 TB"],
    colors: ["Graphite", "Gold", "Silver", "Sierra Blue", "Alpine Green"],
  },
  {
    model: "iPhone 14 Pro Max",
    storages: ["128 GB", "256 GB", "512 GB", "1 TB"],
    colors: ["Space Black", "Silver", "Gold", "Deep Purple"],
  },
  {
    model: "iPhone 15",
    storages: ["128 GB", "256 GB", "512 GB"],
    colors: ["Black", "Blue", "Green", "Yellow", "Pink"],
  },
  {
    model: "iPhone 16",
    storages: ["128 GB", "256 GB", "512 GB"],
    colors: ["Black", "White", "Pink", "Teal", "Ultramarine"],
  },
  {
    model: "iPhone 17 Pro",
    storages: ["256 GB", "512 GB", "1 TB"],
    colors: ["Silver", "Cosmic Orange", "Deep Blue"],
  },
  {
    model: "iPhone 18 Pro Max",
    storages: ["256 GB", "512 GB", "1 TB", "2 TB"],
    colors: ["Black", "Silver", "Glacier", "Burgundy"],
  },
];

export function IphoneUnitModal(props: IphoneUnitModalProps) {
  if (!props.open) return null;
  return (
    <IphoneUnitModalInner
      key={`${props.initialUnit?.id || "new-unit"}-${props.cloneFromUnit?.id || ""}-${props.defaultBranchId || ""}`}
      {...props}
    />
  );
}

function IphoneUnitModalInner({
  initialUnit,
  cloneFromUnit = null,
  allUnits = [],
  branches,
  defaultBranchId,
  existingVariants,
  onClose,
  onSaved,
}: IphoneUnitModalProps) {
  const defaultSpec =
    IPHONE_MODEL_SPECS.find((s) => s.model === "iPhone 16") ||
    IPHONE_MODEL_SPECS[0];

  const sourceUnit = initialUnit || cloneFromUnit;

  // Jika menambah stok baru dari unit yang sudah ada, pilihkan warna lain yang belum terpakai bila tersedia
  const initialCloneColor = (() => {
    if (initialUnit) return initialUnit.warna;
    if (!cloneFromUnit) return defaultSpec.colors[0];
    const spec = IPHONE_MODEL_SPECS.find(
      (s) => s.model.toLowerCase() === (cloneFromUnit.tipe || "").toLowerCase()
    );
    if (!spec) return cloneFromUnit.warna;
    const siblingKey = getCatalogGroupKey(cloneFromUnit);
    const usedColors = new Set(
      allUnits
        .filter((u) => getCatalogGroupKey(u) === siblingKey)
        .map((u) => (u.warna || "").trim().toLowerCase())
    );
    const unused = spec.colors.find((c) => !usedColors.has(c.toLowerCase()));
    return unused || spec.colors[0] || cloneFromUnit.warna;
  })();

  const [branchId, setBranchId] = useState(
    () => sourceUnit?.branch_id || defaultBranchId || branches[0]?.id || ""
  );
  const [namaUnit, setNamaUnit] = useState(
    () => sourceUnit?.nama_unit || defaultSpec.model
  );
  const [tipe, setTipe] = useState(() => sourceUnit?.tipe || defaultSpec.model);
  const [storage, setStorage] = useState(
    () => sourceUnit?.storage || defaultSpec.storages[0]
  );
  const [warna, setWarna] = useState(() => initialCloneColor);
  const [batteryHealth, setBatteryHealth] = useState(() =>
    (initialUnit?.battery_health || "100").replace(/\D/g, "")
  );
  const [status, setStatus] = useState<"aktif" | "perawatan" | "nonaktif">(
    () => initialUnit?.status || "aktif"
  );
  const [displayOrder, setDisplayOrder] = useState<number>(
    () => sourceUnit?.display_order || 0
  );
  const [imageUrl, setImageUrl] = useState(() => initialUnit?.image_url || "");
  const [uploadedFileName, setUploadedFileName] = useState(() =>
    initialUnit?.image_url ? "foto-unit-tersimpan.png" : ""
  );
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [deskripsi, setDeskripsi] = useState(
    () =>
      sourceUnit?.deskripsi ||
      "iPhone pilihan dengan desain premium dan performa optimal. Dilengkapi kamera berkualitas tinggi untuk mengabadikan setiap momen, serta siap digunakan untuk berbagai kebutuhan. Informasi kondisi, spesifikasi, dan kelengkapan unit tersedia pada detail perangkat."
  );

  // Price variants state (hanya tampilkan varian aktif; varian yang diarsipkan tetap aman di DB untuk riwayat transaksi)
  const [unitVariants, setUnitVariants] = useState<DraftVariant[]>(() => {
    const donorId = initialUnit?.id || cloneFromUnit?.id;
    if (donorId) {
      const donorVars = existingVariants
        .filter((v) => v.iphone_id === donorId && v.is_active !== false)
        .map((v) => ({
          id: initialUnit ? v.id : undefined,
          nama_varian: v.nama_varian,
          harga: String(v.harga),
          harga_promo: v.harga_promo ? String(v.harga_promo) : "",
          promo_start: v.promo_start || "",
          promo_end: v.promo_end || "",
          badge: v.badge || "",
          promo_description: v.promo_description || "",
          is_active: v.is_active,
        }));
      if (donorVars.length > 0 || initialUnit) {
        return donorVars;
      }
    }
    return [
      {
        nama_varian: "1 Hari",
        harga: "210000",
        harga_promo: "",
        promo_start: "",
        promo_end: "",
        badge: "",
        promo_description: "Sewa 24 Jam Penuh",
        is_active: true,
      },
    ];
  });
  const [syncSharedPricing, setSyncSharedPricing] = useState<boolean>(true);
  const [hasEditedDraftVariants, setHasEditedDraftVariants] =
    useState<boolean>(false);

  // Deteksi seluruh unit saudara (model/nama sama di cabang yang sama)
  const siblingUnits = useMemo(() => {
    if (!branchId || !namaUnit.trim()) return [];
    const key = getCatalogGroupKey({
      branch_id: branchId,
      nama_unit: namaUnit,
    });
    return allUnits.filter(
      (u) =>
        getCatalogGroupKey(u) === key &&
        (!initialUnit || u.id !== initialUnit.id)
    );
  }, [allUnits, branchId, namaUnit, initialUnit]);

  const siblingDonorVariants = useMemo(() => {
    for (const sib of siblingUnits) {
      const vars = existingVariants.filter(
        (v) => v.iphone_id === sib.id && v.is_active !== false
      );
      if (vars.length > 0) return vars;
    }
    return [];
  }, [siblingUnits, existingVariants]);

  function copyPricingFromSiblings() {
    if (siblingDonorVariants.length === 0) return;
    setUnitVariants(
      siblingDonorVariants.map((v) => ({
        id: undefined,
        nama_varian: v.nama_varian,
        harga: String(v.harga),
        harga_promo: v.harga_promo ? String(v.harga_promo) : "",
        promo_start: v.promo_start || "",
        promo_end: v.promo_end || "",
        badge: v.badge || "",
        promo_description: v.promo_description || "",
        is_active: v.is_active,
      }))
    );
    setHasEditedDraftVariants(true);
  }
  const [editingVariantIdx, setEditingVariantIdx] = useState<number | null>(
    null
  );
  const [newVarName, setNewVarName] = useState("1 Hari (24 Jam)");
  const [newVarHarga, setNewVarHarga] = useState("210000");
  const [newVarPromo, setNewVarPromo] = useState("");
  const [newVarStart, setNewVarStart] = useState("");
  const [newVarEnd, setNewVarEnd] = useState("");
  const [newVarBadge, setNewVarBadge] = useState("");
  const [newVarDesc, setNewVarDesc] = useState("");

  const [saving, setSaving] = useState(false);
  const [confirmDeleteVariantIdx, setConfirmDeleteVariantIdx] = useState<
    number | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [variantError, setVariantError] = useState<string | null>(null);

  // Dependent Storage & Color options based on selected Model / Tipe iPhone
  const activeModelSpec = useMemo(() => {
    return (
      IPHONE_MODEL_SPECS.find(
        (s) => s.model.toLowerCase() === tipe.trim().toLowerCase()
      ) || null
    );
  }, [tipe]);

  const modelDropdownOptions = useMemo(() => {
    const list = IPHONE_MODEL_SPECS.map((s) => ({
      value: s.model,
      label: s.model,
      sublabel: `${s.storages.join(", ")} • ${s.colors.length} Pilihan Warna`,
    }));
    if (
      tipe &&
      !list.some((item) => item.value.toLowerCase() === tipe.toLowerCase())
    ) {
      list.unshift({
        value: tipe,
        label: tipe,
        sublabel: "Tipe Terdaftar di Database",
      });
    }
    return list;
  }, [tipe]);

  const storageDropdownOptions = useMemo(() => {
    const baseStorages = activeModelSpec
      ? activeModelSpec.storages
      : ["64 GB", "128 GB", "256 GB", "512 GB", "1 TB", "2 TB"];
    const opts = baseStorages.map((st) => ({
      value: st,
      label: st,
    }));
    if (
      storage &&
      !opts.some(
        (o) =>
          o.value.replace(/\s+/g, "").toUpperCase() ===
          storage.replace(/\s+/g, "").toUpperCase()
      )
    ) {
      opts.unshift({ value: storage, label: storage });
    }
    return opts;
  }, [activeModelSpec, storage]);

  const colorDropdownOptions = useMemo(() => {
    const baseColors = activeModelSpec
      ? activeModelSpec.colors
      : [
          "Black",
          "White",
          "Silver",
          "Gold",
          "Graphite",
          "Blue",
          "Sierra Blue",
          "Deep Purple",
          "Ultramarine",
        ];
    const opts = baseColors.map((c) => ({
      value: c,
      label: c,
      colorHex: getColorHex(c),
    }));
    if (
      warna &&
      !opts.some((o) => o.value.toLowerCase() === warna.toLowerCase())
    ) {
      opts.unshift({
        value: warna,
        label: warna,
        colorHex: getColorHex(warna),
      });
    }
    return opts;
  }, [activeModelSpec, warna]);

  function handleAutoLabel(nextTipe: string) {
    if (!initialUnit) {
      setNamaUnit(nextTipe.trim());
    }
  }

  function handleModelSelect(newModel: string) {
    setTipe(newModel);
    const matched = IPHONE_MODEL_SPECS.find(
      (s) => s.model.toLowerCase() === newModel.toLowerCase()
    );
    let nextStorage = storage;
    let nextWarna = warna;

    if (matched) {
      const hasStorage = matched.storages.some(
        (st) =>
          st.replace(/\s+/g, "").toUpperCase() ===
          storage.replace(/\s+/g, "").toUpperCase()
      );
      nextStorage = hasStorage ? storage : matched.storages[0];

      const hasColor = matched.colors.some(
        (c) => c.toLowerCase() === warna.toLowerCase()
      );
      nextWarna = hasColor ? warna : matched.colors[0];

      setStorage(nextStorage);
      setWarna(nextWarna);
    }

    handleAutoLabel(newModel);

    // Jika sedang menambah unit baru dan model ini sudah ada di cabang yang sama, otomatis samakan harga sewa bila user belum mengubah varian
    if (!initialUnit && !cloneFromUnit && !hasEditedDraftVariants && branchId) {
      const nextKey = getCatalogGroupKey({
        branch_id: branchId,
        nama_unit: newModel.trim(),
      });
      const existingSib = allUnits.find(
        (u) => getCatalogGroupKey(u) === nextKey
      );
      if (existingSib) {
        const sibVars = existingVariants.filter(
          (v) => v.iphone_id === existingSib.id
        );
        if (sibVars.length > 0) {
          setUnitVariants(
            sibVars.map((v) => ({
              id: undefined,
              nama_varian: v.nama_varian,
              harga: String(v.harga),
              harga_promo: v.harga_promo ? String(v.harga_promo) : "",
              promo_start: v.promo_start || "",
              promo_end: v.promo_end || "",
              badge: v.badge || "",
              promo_description: v.promo_description || "",
              is_active: v.is_active,
            }))
          );
        }
      }
    }
  }

  function handleImageFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Format file harus berupa gambar (JPG, JPEG, PNG, atau WEBP).");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Ukuran gambar maksimal 10MB.");
      return;
    }

    setUploadingImage(true);
    setError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) {
        setUploadingImage(false);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const mime =
            file.type === "image/png" || file.type === "image/webp"
              ? file.type
              : "image/jpeg";
          const compressedDataUrl = canvas.toDataURL(
            mime,
            mime === "image/png" ? undefined : 0.86
          );
          setImageUrl(compressedDataUrl);
        } else {
          setImageUrl(result);
        }
        setUploadedFileName(file.name);
        setUploadingImage(false);
      };
      img.onerror = () => {
        setImageUrl(result);
        setUploadedFileName(file.name);
        setUploadingImage(false);
      };
      img.src = result;
    };
    reader.onerror = () => {
      setError("Gagal membaca file foto yang dipilih.");
      setUploadingImage(false);
    };
    reader.readAsDataURL(file);
  }

  // Helper to compute automatic discount badge or respect manual badge override
  function resolveVariantBadge(
    hargaNum: number,
    promoNum: number | null,
    manualInput: string
  ): string {
    const hasDiscount =
      promoNum !== null &&
      Number.isFinite(promoNum) &&
      promoNum > 0 &&
      promoNum < hargaNum;
    const discountPct = hasDiscount
      ? Math.round(((hargaNum - promoNum!) / hargaNum) * 100)
      : 0;
    const autoBadge =
      hasDiscount && discountPct > 0 ? `Diskon ${discountPct}%` : "";

    const trimmed = manualInput.trim();
    if (!trimmed) {
      return autoBadge;
    }

    // If the user previously had an auto-generated "Diskon X%" badge and removed the discount, clear it
    if (/^diskon\s+\d+%$/i.test(trimmed) && !hasDiscount) {
      return "";
    }

    return trimmed;
  }

  const liveAutoDiscountBadge = (() => {
    const h = Number(newVarHarga);
    const p = newVarPromo.trim() ? Number(newVarPromo) : null;
    if (
      Number.isFinite(h) &&
      h > 0 &&
      p !== null &&
      Number.isFinite(p) &&
      p > 0 &&
      p < h
    ) {
      const pct = Math.round(((h - p) / h) * 100);
      if (pct > 0) return `Diskon ${pct}%`;
    }
    return "";
  })();

  function resetVariantForm() {
    setEditingVariantIdx(null);
    setNewVarName("");
    setNewVarHarga("");
    setNewVarPromo("");
    setNewVarStart("");
    setNewVarEnd("");
    setNewVarBadge("");
    setNewVarDesc("");
  }

  function handleStartEditVariant(idx: number) {
    const target = unitVariants[idx];
    if (!target) return;
    setEditingVariantIdx(idx);
    setNewVarName(target.nama_varian);
    setNewVarHarga(target.harga);
    setNewVarPromo(target.harga_promo || "");
    setNewVarStart(target.promo_start || "");
    setNewVarEnd(target.promo_end || "");
    // If the existing badge is the automatic "Diskon X%", keep manual input empty so it auto-adjusts unless user types a custom badge
    const isAutoDiscountBadge = /^diskon\s+\d+%$/i.test(
      (target.badge || "").trim()
    );
    setNewVarBadge(isAutoDiscountBadge ? "" : target.badge || "");
    setNewVarDesc(target.promo_description || "");
    setError(null);
    setVariantError(null);
  }

  async function handleRequestSaveVariant() {
    const parsedHarga = Number(newVarHarga);
    if (!newVarName.trim() || !Number.isFinite(parsedHarga) || parsedHarga <= 0) {
      setVariantError(
        "Silakan isi Nama Paket Durasi dan Harga Normal (> 0) terlebih dahulu."
      );
      return;
    }

    const parsedPromo = newVarPromo.trim() ? Number(newVarPromo) : null;
    if (parsedPromo !== null) {
      if (parsedPromo <= 0 || parsedPromo >= parsedHarga) {
        setVariantError(
          "Harga promo harus lebih dari 0 dan lebih kecil dari harga normal."
        );
        return;
      }
      if (!newVarStart || !newVarEnd) {
        setVariantError(
          "Isi tanggal Mulai Promo dan Akhir Promo terlebih dahulu sebelum menyimpan varian diskon."
        );
        return;
      }
      if (newVarStart > newVarEnd) {
        setVariantError(
          "Tanggal Mulai Promo tidak boleh melebihi Tanggal Akhir Promo."
        );
        return;
      }
    }

    const finalBadge = resolveVariantBadge(
      parsedHarga,
      parsedPromo,
      newVarBadge
    );

    setError(null);
    setVariantError(null);

    if (editingVariantIdx !== null) {
      // Updating an existing variant in unitVariants
      const target = unitVariants[editingVariantIdx];
      if (!target) {
        return;
      }

      if (target.id) {
        setSaving(true);
        try {
          const res = await fetch(`/api/price-variants/${target.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nama_varian: newVarName.trim(),
              harga: parsedHarga,
              harga_promo: parsedPromo,
              promo_start: parsedPromo ? newVarStart : null,
              promo_end: parsedPromo ? newVarEnd : null,
              badge: finalBadge || null,
              promo_description: newVarDesc.trim() || null,
              is_active: target.is_active,
            }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            setError(json.message || "Gagal memperbarui varian harga.");
            return;
          }
          setUnitVariants((prev) =>
            prev.map((item, i) =>
              i === editingVariantIdx
                ? {
                    id: json.data.id,
                    nama_varian: json.data.nama_varian,
                    harga: String(json.data.harga),
                    harga_promo: json.data.harga_promo
                      ? String(json.data.harga_promo)
                      : "",
                    promo_start: json.data.promo_start || "",
                    promo_end: json.data.promo_end || "",
                    badge: json.data.badge || "",
                    promo_description: json.data.promo_description || "",
                    is_active: json.data.is_active,
                  }
                : item
            )
          );
          // Sinkronkan perubahan harga ke seluruh unit saudara (model sama di cabang yang sama) jika diaktifkan
          if (syncSharedPricing && siblingUnits.length > 0) {
            const oldNameNorm = target.nama_varian.trim().toLowerCase();
            await Promise.all(
              siblingUnits.map(async (sib) => {
                const matchedSibVar = existingVariants.find(
                  (ev) =>
                    ev.iphone_id === sib.id &&
                    ev.nama_varian.trim().toLowerCase() === oldNameNorm
                );
                if (matchedSibVar) {
                  await fetch(`/api/price-variants/${matchedSibVar.id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      nama_varian: newVarName.trim(),
                      harga: parsedHarga,
                      harga_promo: parsedPromo,
                      promo_start: parsedPromo ? newVarStart : null,
                      promo_end: parsedPromo ? newVarEnd : null,
                      badge: finalBadge || null,
                      promo_description: newVarDesc.trim() || null,
                      is_active: target.is_active,
                    }),
                  });
                } else {
                  await fetch("/api/price-variants", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      iphone_id: sib.id,
                      nama_varian: newVarName.trim(),
                      harga: parsedHarga,
                      harga_promo: parsedPromo,
                      promo_start: parsedPromo ? newVarStart : null,
                      promo_end: parsedPromo ? newVarEnd : null,
                      badge: finalBadge || null,
                      promo_description: newVarDesc.trim() || null,
                      is_active: target.is_active,
                    }),
                  });
                }
              })
            );
          }
          onSaved();
        } catch {
          setError("Gagal menghubungi server saat memperbarui varian harga.");
          return;
        } finally {
          setSaving(false);
        }
      } else {
        // Update local draft variant
        setUnitVariants((prev) =>
          prev.map((item, i) =>
            i === editingVariantIdx
              ? {
                  ...item,
                  nama_varian: newVarName.trim(),
                  harga: String(parsedHarga),
                  harga_promo: parsedPromo ? String(parsedPromo) : "",
                  promo_start: parsedPromo ? newVarStart : "",
                  promo_end: parsedPromo ? newVarEnd : "",
                  badge: finalBadge,
                  promo_description: newVarDesc.trim(),
                }
              : item
          )
        );
      }

      resetVariantForm();
      return;
    }

    // Adding a new variant
    if (initialUnit?.id) {
      setSaving(true);
      try {
        const res = await fetch("/api/price-variants", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            iphone_id: initialUnit.id,
            nama_varian: newVarName.trim(),
            harga: parsedHarga,
            harga_promo: parsedPromo,
            promo_start: parsedPromo ? newVarStart : null,
            promo_end: parsedPromo ? newVarEnd : null,
            badge: finalBadge || null,
            promo_description: newVarDesc.trim() || null,
            is_active: true,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          setError(json.message || "Gagal menambahkan varian harga.");
          return;
        }
        // Sinkronkan varian harga baru ke seluruh unit saudara jika diaktifkan
        if (syncSharedPricing && siblingUnits.length > 0) {
          const newNameNorm = newVarName.trim().toLowerCase();
          await Promise.all(
            siblingUnits.map(async (sib) => {
              const existingMatch = existingVariants.find(
                (ev) =>
                  ev.iphone_id === sib.id &&
                  ev.nama_varian.trim().toLowerCase() === newNameNorm
              );
              if (existingMatch) {
                await fetch(`/api/price-variants/${existingMatch.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    nama_varian: newVarName.trim(),
                    harga: parsedHarga,
                    harga_promo: parsedPromo,
                    promo_start: parsedPromo ? newVarStart : null,
                    promo_end: parsedPromo ? newVarEnd : null,
                    badge: finalBadge || null,
                    promo_description: newVarDesc.trim() || null,
                    is_active: true,
                  }),
                });
              } else {
                await fetch("/api/price-variants", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    iphone_id: sib.id,
                    nama_varian: newVarName.trim(),
                    harga: parsedHarga,
                    harga_promo: parsedPromo,
                    promo_start: parsedPromo ? newVarStart : null,
                    promo_end: parsedPromo ? newVarEnd : null,
                    badge: finalBadge || null,
                    promo_description: newVarDesc.trim() || null,
                    is_active: true,
                  }),
                });
              }
            })
          );
        }

        setUnitVariants((prev) => [
          ...prev,
          {
            id: json.data.id,
            nama_varian: json.data.nama_varian,
            harga: String(json.data.harga),
            harga_promo: json.data.harga_promo
              ? String(json.data.harga_promo)
              : "",
            promo_start: json.data.promo_start || "",
            promo_end: json.data.promo_end || "",
            badge: json.data.badge || "",
            promo_description: json.data.promo_description || "",
            is_active: json.data.is_active,
          },
        ]);
        onSaved();
      } catch {
        setError("Gagal menghubungi server untuk menambah varian harga.");
        return;
      } finally {
        setSaving(false);
      }
    } else {
      setUnitVariants((prev) => [
        ...prev,
        {
          nama_varian: newVarName.trim(),
          harga: String(parsedHarga),
          harga_promo: parsedPromo ? String(parsedPromo) : "",
          promo_start: parsedPromo ? newVarStart : "",
          promo_end: parsedPromo ? newVarEnd : "",
          badge: finalBadge,
          promo_description: newVarDesc.trim(),
          is_active: true,
        },
      ]);
    }

    resetVariantForm();
  }

  function handleRemoveVariant(idx: number) {
    setConfirmDeleteVariantIdx(idx);
  }

  async function executeRemoveVariant() {
    if (confirmDeleteVariantIdx === null) return;
    const idx = confirmDeleteVariantIdx;
    const target = unitVariants[idx];
    if (!target) {
      setConfirmDeleteVariantIdx(null);
      return;
    }

    if (target.id) {
      setSaving(true);
      try {
        const res = await fetch(`/api/price-variants/${target.id}`, {
          method: "DELETE",
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          setError(json.message || "Gagal menghapus varian harga.");
          setConfirmDeleteVariantIdx(null);
          return;
        }
        // Hapus juga varian bernama sama di unit saudara jika sinkronisasi harga aktif
        if (syncSharedPricing && siblingUnits.length > 0) {
          const targetNorm = target.nama_varian.trim().toLowerCase();
          await Promise.all(
            siblingUnits.map(async (sib) => {
              const sibMatch = existingVariants.find(
                (ev) =>
                  ev.iphone_id === sib.id &&
                  ev.nama_varian.trim().toLowerCase() === targetNorm
              );
              if (sibMatch) {
                await fetch(`/api/price-variants/${sibMatch.id}`, {
                  method: "DELETE",
                });
              }
            })
          );
        }
        onSaved();
      } catch {
        setError("Gagal menghapus varian harga.");
        setConfirmDeleteVariantIdx(null);
        return;
      } finally {
        setSaving(false);
      }
    }

    setUnitVariants((prev) => prev.filter((_, i) => i !== idx));
    setConfirmDeleteVariantIdx(null);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (
      !branchId ||
      !namaUnit.trim() ||
      !tipe.trim() ||
      !storage.trim() ||
      !warna.trim() ||
      !batteryHealth.trim()
    ) {
      setError("Seluruh spesifikasi wajib unit iPhone harus dilengkapi.");
      return;
    }

    const bhDigits = batteryHealth.trim().replace(/%$/, "");
    if (!/^\d{1,3}$/.test(bhDigits)) {
      setError(
        "Battery Health wajib berupa angka antara 0% sampai 100% (tanpa huruf atau tanda minus)."
      );
      return;
    }
    const bhNumeric = Number(bhDigits);
    if (!Number.isInteger(bhNumeric) || bhNumeric < 0 || bhNumeric > 100) {
      setError("Battery Health harus bernilai antara 0% hingga 100%.");
      return;
    }
    const formattedBh = `${bhNumeric}%`;

    setSaving(true);
    setError(null);

    try {
      const url = initialUnit
        ? `/api/iphones/${initialUnit.id}`
        : "/api/iphones";
      const method = initialUnit ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch_id: branchId,
          nama_unit: namaUnit.trim(),
          tipe: tipe.trim(),
          storage: storage.trim(),
          warna: warna.trim(),
          battery_health: formattedBh,
          status,
          display_order: Number(displayOrder) || 0,
          image_url: imageUrl.trim() || null,
          deskripsi: deskripsi.trim() || null,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Gagal menyimpan unit iPhone.");
        return;
      }

      const savedIphoneId = json.data?.id || initialUnit?.id;

      if (!initialUnit && savedIphoneId && unitVariants.length > 0) {
        for (const v of unitVariants) {
          const h = Number(v.harga);
          const hp = v.harga_promo ? Number(v.harga_promo) : null;
          const computedBadge = resolveVariantBadge(h, hp, v.badge || "");
          if (v.nama_varian.trim() && Number.isFinite(h) && h > 0) {
            await fetch("/api/price-variants", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                iphone_id: savedIphoneId,
                nama_varian: v.nama_varian.trim(),
                harga: h,
                harga_promo: hp,
                promo_start: hp && v.promo_start ? v.promo_start : null,
                promo_end: hp && v.promo_end ? v.promo_end : null,
                badge: computedBadge || null,
                promo_description: v.promo_description.trim() || null,
                is_active: v.is_active,
              }),
            });
          }
        }
      }

      onSaved();
      onClose();
    } catch {
      setError("Terjadi kesalahan saat menyimpan data unit iPhone.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-5 overflow-hidden">
      <form
        onSubmit={handleFormSubmit}
        className="relative w-full max-w-3xl max-h-[88vh] flex flex-col rounded-[28px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.18)] border border-[#D2D2D7]/70 overflow-hidden"
      >
        {/* FIXED HEADER */}
        <div className="shrink-0 px-6 sm:px-8 pt-5 sm:pt-6 pb-4 bg-white border-b border-[#F5F5F7] flex items-start justify-between gap-4 z-10">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
              <SmartphoneIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-[#1D1D1F]">
                  {initialUnit
                    ? "Edit Unit iPhone"
                    : cloneFromUnit
                    ? `Tambah Stok Unit: ${cloneFromUnit.nama_unit}`
                    : "Tambah Unit iPhone Baru"}
                </h2>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="shrink-0 flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-6 sm:px-8 py-5 space-y-6">
          {error && (
            <div className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-red-700">
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* SECTION 01: INFORMASI DASAR UNIT & HARDWARE */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E8F2FF] text-[11px] font-bold text-[#0071E3]">
                  01
                </span>
                <h3 className="text-[14px] font-bold text-[#1D1D1F]">
                  Informasi Unit 
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Alokasi Cabang{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={branchId}
                  onChange={(val) => setBranchId(val)}
                  placeholder="Pilih Cabang..."
                  icon={<StoreIcon className="h-4 w-4" />}
                  options={branches
                    .filter(
                      (b) => !isBranchArchived(b) || b.id === initialUnit?.branch_id
                    )
                    .map((b) => ({
                      value: b.id,
                      label: `${getBranchDisplayName(b)} (${b.kota})${
                        isBranchArchived(b) ? " [Arsip]" : ""
                      }`,
                    }))}
                />
                {initialUnit && branchId && branchId !== initialUnit.branch_id && (
                  <p className="mt-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                    <strong>Pemindahan Cabang:</strong> Hanya transaksi aktif
                    (Sedang Disewa &amp; Reservasi) yang ikut berpindah ke
                    cabang baru. Riwayat transaksi selesai &amp; pemasukan
                    sebelumnya tetap tercatat di cabang lama.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Nama Unit{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={namaUnit}
                  onChange={(e) => setNamaUnit(e.target.value)}
                  placeholder="Contoh: iPhone 16"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>
            </div>

            {/* Dependent Dropdowns: 1. Model / Tipe iPhone, 2. Storage, 3. Warna */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Model / Tipe iPhone <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={tipe}
                  onChange={handleModelSelect}
                  placeholder="Pilih Tipe iPhone..."
                  icon={<SmartphoneIcon className="h-4 w-4" />}
                  options={modelDropdownOptions}
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Storage / Kapasitas <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={storage}
                  onChange={(nextSt) => {
                    setStorage(nextSt);
                  }}
                  placeholder="Pilih Storage..."
                  options={storageDropdownOptions}
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Warna Unit <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={warna}
                  onChange={(nextCol) => {
                    setWarna(nextCol);
                  }}
                  placeholder="Pilih Warna..."
                  options={colorDropdownOptions}
                />
              </div>
            </div>

            {/* Battery Health, Status, Display Order */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-semibold text-[#1D1D1F]">
                    Battery Health <span className="text-[#0071E3]">*</span>
                  </label>
                  <span className="text-[10px] font-medium text-[#86868B]">
                    0–100%
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={3}
                    value={batteryHealth}
                    onKeyDown={(e) => {
                      const allowedControl = [
                        "Backspace",
                        "Delete",
                        "ArrowLeft",
                        "ArrowRight",
                        "Tab",
                        "Home",
                        "End",
                      ];
                      if (
                        allowedControl.includes(e.key) ||
                        e.ctrlKey ||
                        e.metaKey
                      ) {
                        return;
                      }
                      if (!/^[0-9]$/.test(e.key)) {
                        e.preventDefault();
                      }
                    }}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, "");
                      if (!digitsOnly) {
                        setBatteryHealth("");
                        return;
                      }
                      const normalized = String(
                        Math.min(100, parseInt(digitsOnly, 10))
                      );
                      setBatteryHealth(normalized);
                    }}
                    placeholder="100"
                    className="w-full rounded-2xl bg-[#F5F5F7] pl-4 pr-10 py-3 text-[13px] font-semibold text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13px] font-bold text-[#86868B]">
                    %
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Status Operasional Unit{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={status}
                  onChange={(val) =>
                    setStatus(val as "aktif" | "perawatan" | "nonaktif")
                  }
                  options={[
                    { value: "aktif", label: "Aktif (Tersedia)" },
                    { value: "perawatan", label: "Perawatan (Maintenance)" },
                    { value: "nonaktif", label: "Nonaktif (Arsip)" },
                  ]}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-semibold text-[#1D1D1F]">
                    Urutan Tampil (Order)
                  </label>
                  <span className="text-[10px] font-medium text-[#86868B]">
                    1 = atas, 0 = auto
                  </span>
                </div>
                <input
                  type="number"
                  min={0}
                  value={displayOrder}
                  onChange={(e) =>
                    setDisplayOrder(Math.max(0, parseInt(e.target.value) || 0))
                  }
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] font-semibold text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>
            </div>

            {/* Foto Unit Studio (Upload File Gambar / Otomatis Gambar Default) */}
            <div>
              <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                Foto Unit (Opsional)
              </label>
              <div className="rounded-2xl bg-[#F5F5F7] p-4 flex flex-col sm:flex-row items-center gap-4 border border-[#D2D2D7]/50">
                <div className="h-24 w-24 shrink-0 rounded-2xl bg-white p-2.5 flex items-center justify-center border border-[#D2D2D7]/60 shadow-2xs">
                  <IphoneVisual
                    model={tipe || namaUnit}
                    colorName={warna}
                    colorHex={getColorHex(warna)}
                    imageUrl={imageUrl || null}
                    variant="card"
                    className="h-full w-full"
                  />
                </div>

                <div className="flex-1 w-full space-y-2.5 text-center sm:text-left">
                  <div>
                    <p className="text-[13px] font-bold text-[#1D1D1F] truncate">
                      {imageUrl
                        ? uploadedFileName || "Foto Unit Kustom Terpasang"
                        : "Gambar Default Otomatis"}
                    </p>
                    <p className="text-[11.5px] text-[#6E6E73] mt-0.5">
                      {imageUrl
                        ? "Foto kustom akan ditampilkan di katalog. Hapus foto jika ingin kembali ke gambar default."
                        : "Jika tidak mengupload foto, unit otomatis menggunakan gambar iPhone default sesuai tipe & warna."}
                    </p>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp,image/*"
                    onChange={handleImageFileUpload}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImage}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-[#E8F2FF] border border-[#D2D2D7]/80 hover:border-[#0071E3]/40 px-3.5 py-2 text-[12px] font-semibold text-[#0071E3] shadow-2xs transition-all cursor-pointer"
                    >
                      <CameraIcon className="h-3.5 w-3.5 text-[#0071E3]" />
                      <span>
                        {uploadingImage
                          ? "Memproses Foto..."
                          : imageUrl
                          ? "Ganti Foto"
                          : "Upload Foto"}
                      </span>
                    </button>

                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setImageUrl("");
                          setUploadedFileName("");
                          if (fileInputRef.current) {
                            fileInputRef.current.value = "";
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-red-50 border border-[#D2D2D7]/80 hover:border-red-200 px-3.5 py-2 text-[12px] font-semibold text-red-600 transition-all cursor-pointer"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}

                    <span className="text-[11px] text-[#86868B]">
                      Format: JPG, JPEG, PNG, WEBP (Maks. 10MB)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                Deskripsi Unit
              </label>
              <textarea
                rows={2}
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                placeholder="Deskripsi kondisi unit, kelengkapan kamera, atau catatan khusus..."
                className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-2.5 text-[12.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
              />
            </div>
          </div>

          {/* SECTION 02: STRUKTUR VARIAN HARGA SEWA MULTI-TIER */}
          <div className="pt-5 border-t border-[#F5F5F7] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E8F2FF] text-[11px] font-bold text-[#0071E3]">
                  02
                </span>
                <h3 className="text-[14px] font-bold text-[#1D1D1F]">
                  Harga Sewa
                </h3>
              </div>
              {siblingUnits.length > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F2FF] px-3 py-1 text-[10.5px] font-bold text-[#0071E3]">
                  Total {siblingUnits.length + 1} Stok {namaUnit.trim()} di
                  Cabang Ini
                </span>
              )}
            </div>

            {/* Banner Multi-Unit Shared Pricing */}
            {siblingUnits.length > 0 && (
              <div className="rounded-2xl bg-[#E8F2FF]/65 border border-[#0071E3]/20 p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-[11.5px] text-[#1D1D1F] leading-relaxed">
                    <p className="font-bold text-[#0071E3]">
                      Unit Model Sama
                    </p>
                    <p className="text-[#6E6E73] text-[11px] mt-0.5">
                      Unit sejenis:{" "}
                      {siblingUnits
                        .slice(0, 4)
                        .map(
                          (s) =>
                            `${s.warna} (${s.storage}, BH ${s.battery_health})`
                        )
                        .join(" • ")}
                      {siblingUnits.length > 4
                        ? ` +${siblingUnits.length - 4} lainnya`
                        : ""}
                      . Di katalog publik, seluruh unit ini digabung dalam 1
                      kartu dengan pilihan warna/foto dan kalender masing-masing.
                    </p>
                  </div>
                  {!initialUnit && siblingDonorVariants.length > 0 && (
                    <button
                      type="button"
                      onClick={copyPricingFromSiblings}
                      className="shrink-0 self-start sm:self-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-3.5 py-1.5 text-[11px] font-semibold text-white transition-colors cursor-pointer"
                    >
                      Samakan Harga Unit Lain
                    </button>
                  )}
                </div>

                <label className="flex items-center gap-2 text-[11.5px] font-semibold text-[#1D1D1F] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={syncSharedPricing}
                    onChange={(e) => setSyncSharedPricing(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#0071E3] cursor-pointer"
                  />
                  <span>
                    Samakan perubahan harga &amp; promo ke seluruh{" "}
                    {siblingUnits.length + 1} unit &ldquo;{namaUnit.trim()}
                    &rdquo; di cabang ini
                  </span>
                </label>
              </div>
            )}

            {unitVariants.length > 0 && (
              <div className="space-y-2">
                {unitVariants.map((v, idx) => {
                  const isBeingEdited = editingVariantIdx === idx;
                  const promoStatus = getPromoStatus({
                    harga: Number(v.harga),
                    harga_promo: v.harga_promo ? Number(v.harga_promo) : null,
                    promo_start: v.promo_start || null,
                    promo_end: v.promo_end || null,
                  });
                  const promoIsActive = promoStatus === "active";
                  const effectiveBadge =
                    promoStatus === "expired" || promoStatus === "upcoming"
                      ? ""
                      : resolveVariantBadge(
                          Number(v.harga),
                          promoIsActive && v.harga_promo
                            ? Number(v.harga_promo)
                            : null,
                          v.badge || ""
                        );
                  return (
                    <div
                      key={v.id || idx}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 border transition-all ${
                        isBeingEdited
                          ? "bg-[#E8F2FF]/60 border-[#0071E3]"
                          : "bg-[#F5F5F7] border-[#D2D2D7]/50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="rounded-lg bg-white px-2.5 py-1 text-[12px] font-bold text-[#1D1D1F] shadow-2xs">
                          {v.nama_varian}
                        </span>
                        {effectiveBadge && (
                          <span className="rounded-full bg-[#0071E3] px-2.5 py-0.5 text-[10px] font-bold text-white">
                            {effectiveBadge}
                          </span>
                        )}
                        {promoStatus === "expired" && (
                          <span className="rounded-full bg-gray-200 px-2.5 py-0.5 text-[10px] font-semibold text-gray-600">
                            Promo Berakhir ({v.promo_end})
                          </span>
                        )}
                        {promoStatus === "upcoming" && (
                          <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700">
                            Promo Mulai {v.promo_start}
                          </span>
                        )}
                        <span className="text-[13px] font-bold text-[#0071E3]">
                          {formatRupiah(
                            promoIsActive && v.harga_promo
                              ? Number(v.harga_promo)
                              : Number(v.harga)
                          )}
                        </span>
                        {promoIsActive && v.harga_promo && (
                          <span className="text-[11px] line-through text-[#86868B]">
                            {formatRupiah(Number(v.harga))}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEditVariant(idx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E8F2FF] hover:bg-[#0071E3] px-2.5 py-1 text-[11.5px] font-semibold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                        >
                          <EditIcon className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveVariant(idx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white hover:bg-red-50 px-2.5 py-1 text-[11.5px] font-semibold text-red-600 border border-[#D2D2D7]/60 hover:border-red-200 transition-colors cursor-pointer"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add / Edit Variant Sub-Form */}
            <div
              className={`rounded-2xl p-4 border space-y-3 transition-all ${
                editingVariantIdx !== null
                  ? "bg-[#E8F2FF]/35 border-[#0071E3]/50"
                  : "bg-[#F5F5F7]/70 border-[#D2D2D7]/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-bold text-[#1D1D1F]">
                  {editingVariantIdx !== null
                    ? `Edit Paket Durasi: ${
                        unitVariants[editingVariantIdx]?.nama_varian || ""
                      }`
                    : "+ Tambah Harga Sewa"}
                </p>
                {editingVariantIdx !== null && (
                  <button
                    type="button"
                    onClick={resetVariantForm}
                    className="rounded-lg bg-white hover:bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-semibold text-[#6E6E73] border border-[#D2D2D7]/70 cursor-pointer"
                  >
                    Batal Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                    Nama Varian Durasi <span className="text-[#0071E3]">*</span>
                  </label>
                  <input
                    type="text"
                    value={newVarName}
                    onChange={(e) => setNewVarName(e.target.value)}
                    placeholder="Contoh: 1 Hari / 3 Hari"
                    className="w-full rounded-xl bg-white px-3 py-2 text-[12.5px] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                    Harga Normal (Rp) <span className="text-[#0071E3]">*</span>
                  </label>
                  <input
                    type="number"
                    value={newVarHarga}
                    onChange={(e) => setNewVarHarga(e.target.value)}
                    placeholder="210000"
                    className="w-full rounded-xl bg-white px-3 py-2 text-[12.5px] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-[11px] font-medium text-[#6E6E73]">
                      Badge (Opsional)
                    </label>
                    {liveAutoDiscountBadge && !newVarBadge.trim() && (
                      <span className="rounded-full bg-[#E8F2FF] px-2 py-0.2 text-[9.5px] font-bold text-[#0071E3]">
                        Otomatis: {liveAutoDiscountBadge}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={newVarBadge}
                    onChange={(e) => setNewVarBadge(e.target.value)}
                    placeholder={
                      liveAutoDiscountBadge
                        ? `Otomatis "${liveAutoDiscountBadge}" (Ketik untuk ubah)`
                        : "Kosongkan atau ketik manual..."
                    }
                    className="w-full rounded-xl bg-white px-3 py-2 text-[12.5px] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                    Harga Promo / Diskon (Opsional)
                  </label>
                  <input
                    type="number"
                    value={newVarPromo}
                    onChange={(e) => {
                      setNewVarPromo(e.target.value);
                      if (variantError) setVariantError(null);
                    }}
                    placeholder="Kosongkan jika tanpa diskon"
                    className="w-full rounded-xl bg-white px-3 py-2 text-[12.5px] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                    Mulai Promo{" "}
                    {newVarPromo.trim() ? (
                      <span className="font-bold text-amber-700">*Wajib</span>
                    ) : (
                      "(YYYY-MM-DD)"
                    )}
                  </label>
                  <input
                    type="date"
                    value={newVarStart}
                    onChange={(e) => {
                      setNewVarStart(e.target.value);
                      if (variantError) setVariantError(null);
                    }}
                    className={`w-full rounded-xl bg-white px-3 py-2 text-[12.5px] border focus:border-[#0071E3] focus:outline-none ${
                      variantError && newVarPromo.trim() && !newVarStart
                        ? "border-red-500 ring-2 ring-red-500/20"
                        : "border-[#D2D2D7]/70"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                    Akhir Promo{" "}
                    {newVarPromo.trim() ? (
                      <span className="font-bold text-amber-700">*Wajib</span>
                    ) : (
                      "(YYYY-MM-DD)"
                    )}
                  </label>
                  <input
                    type="date"
                    value={newVarEnd}
                    onChange={(e) => {
                      setNewVarEnd(e.target.value);
                      if (variantError) setVariantError(null);
                    }}
                    className={`w-full rounded-xl bg-white px-3 py-2 text-[12.5px] border focus:border-[#0071E3] focus:outline-none ${
                      variantError && newVarPromo.trim() && !newVarEnd
                        ? "border-red-500 ring-2 ring-red-500/20"
                        : "border-[#D2D2D7]/70"
                    }`}
                  />
                </div>
              </div>

              {variantError && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[12px] font-semibold text-amber-800">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{variantError}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <input
                  type="text"
                  value={newVarDesc}
                  onChange={(e) => setNewVarDesc(e.target.value)}
                  placeholder="Deskripsi singkat paket (contoh: Paket Liburan Sabang)..."
                  className="flex-1 rounded-xl bg-white px-3 py-2 text-[12px] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleRequestSaveVariant}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white px-4 py-2 text-[12px] font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  {editingVariantIdx !== null ? (
                    <>
                      <CheckIcon className="h-3.5 w-3.5" />
                      <span>Simpan Perubahan Varian</span>
                    </>
                  ) : (
                    <>
                      <PlusIcon className="h-3.5 w-3.5" />
                      <span>Tambahkan Varian</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* FIXED FOOTER */}
        <div className="shrink-0 px-6 sm:px-8 py-4 bg-white border-t border-[#F5F5F7] flex items-center justify-end gap-3 z-10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#F5F5F7] hover:bg-[#E5E5EA] px-5 py-2.5 text-[12.5px] font-semibold text-[#1D1D1F] transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 px-6 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
          >
            <CheckIcon className="h-3.5 w-3.5" />
            <span>
              {saving
                ? "Menyimpan..."
                : initialUnit
                ? "Simpan Perubahan Unit"
                : "Simpan Unit & Varian"}
            </span>
          </button>
        </div>
      </form>

      <ConfirmActionModal
        open={confirmDeleteVariantIdx !== null}
        variant="danger"
        title="Konfirmasi Hapus Varian Harga"
        description={`Apakah Anda yakin ingin menghapus varian harga "${
          confirmDeleteVariantIdx !== null
            ? unitVariants[confirmDeleteVariantIdx]?.nama_varian || ""
            : ""
        }" dari unit ini?`}
        confirmText="Ya, Hapus Varian"
        loading={saving}
        onConfirm={executeRemoveVariant}
        onCancel={() => setConfirmDeleteVariantIdx(null)}
      />
    </div>
  );
}

// ======================================================
// 3. MODAL TAMBAH / UPDATE TRANSAKSI SEWA (Image 6)
// ======================================================

// Parse durasi paket (contoh: "1 Hari (24 Jam)", "3 Hari", "12 Jam", "1 Minggu", "1 Bulan") menjadi jam
function getVariantDurationHours(namaVarian: string | null | undefined): number {
  const raw = (namaVarian || "").toLowerCase();
  const num = (re: RegExp) => {
    const m = raw.match(re);
    return m ? parseFloat(m[1].replace(",", ".")) : null;
  };
  const bulan = num(/(\d+(?:[.,]\d+)?)\s*bulan/);
  if (bulan) return bulan * 30 * 24;
  const minggu = num(/(\d+(?:[.,]\d+)?)\s*minggu/);
  if (minggu) return minggu * 7 * 24;
  const hari = num(/(\d+(?:[.,]\d+)?)\s*hari/);
  if (hari) return hari * 24;
  const jam = num(/(\d+(?:[.,]\d+)?)\s*jam/);
  if (jam) return jam;
  if (raw.includes("mingguan")) return 7 * 24;
  if (raw.includes("bulanan")) return 30 * 24;
  return 24;
}

function computeReturnSchedule(
  pickupDate: string,
  pickupTime: string,
  hours: number
): { date: string; time: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate)) return null;
  const [y, m, d] = pickupDate.split("-").map(Number);
  const [hh, mm] = (pickupTime || "14:00").slice(0, 5).split(":").map(Number);
  const dt = new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
  dt.setTime(dt.getTime() + hours * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`,
    time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
  };
}
interface RentalModalProps {
  open: boolean;
  initialRental: RentalTransaction | null;
  branches: Branch[];
  iphones: IphoneUnit[];
  priceVariants: PriceVariant[];
  customers: CustomerRecord[];
  defaultConversationId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

export function RentalModal(props: RentalModalProps) {
  if (!props.open) return null;
  return (
    <RentalModalInner
      key={`${props.initialRental?.id || "new-rental"}-${
        props.defaultConversationId || ""
      }`}
      {...props}
    />
  );
}

function RentalModalInner({
  initialRental,
  branches,
  iphones,
  priceVariants,
  customers,
  defaultConversationId,
  onClose,
  onSaved,
}: RentalModalProps) {
  const [initDefaults] = useState(() => {
    const todayStr = getWibTodayDateKey();
    const todayParts = todayStr.split("-").map(Number);
    const tomorrowDate = new Date(
      Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2] + 1)
    );
    const tomorrowStr = tomorrowDate.toISOString().slice(0, 10);

    if (initialRental) {
      const { fineAmount, cleanCatatan } = extractRentalFine(initialRental);
      const history = normalizePaymentHistory(initialRental.riwayat_pembayaran);
      const lastDpEvent = [...history]
        .reverse()
        .find(
          (ev) =>
            (ev.tipe === "dp" || ev.tipe === "pelunasan") &&
            ev.arah === "masuk" &&
            Boolean(ev.tanggal)
        );
      return {
        todayStr,
        lastDpDate: lastDpEvent?.tanggal || todayStr,
        namaPelanggan: initialRental.customers?.nama || "",
        noWhatsapp: initialRental.customers?.no_whatsapp || "",
        jaminan: initialRental.jaminan || "",
        lokasiPenggunaan: initialRental.lokasi_penggunaan || "",
        branchId: initialRental.branch_id,
        iphoneId: initialRental.iphone_id,
        priceVariantId: initialRental.price_variant_id,
        tanggalPengambilan: initialRental.tanggal_pengambilan,
        jamPengambilan: (initialRental.jam_pengambilan || "14:00").slice(0, 5),
        tanggalPengembalian: initialRental.tanggal_pengembalian,
        jamPengembalian: (initialRental.jam_pengembalian || "14:00").slice(0, 5),
        totalBayar: String(initialRental.total_bayar),
        dp: String(initialRental.dp),
        denda: fineAmount > 0 ? String(fineAmount) : "",
        initialFineAmount: fineAmount,
        statusSewa: initialRental.status_sewa,
        catatan: cleanCatatan,
      };
    }

    const activeBranchesList = branches.filter((b) => !isBranchArchived(b));
    const defaultBranch = activeBranchesList[0]?.id || branches[0]?.id || "";
    const branchUnits = iphones.filter(
      (u) => u.branch_id === defaultBranch && u.status === "aktif"
    );
    const firstUnit = branchUnits[0] || iphones.find((u) => u.status === "aktif") || null;
    const unitVars = firstUnit
      ? priceVariants.filter((v) => v.iphone_id === firstUnit.id && v.is_active)
      : [];
    const firstVar = unitVars[0] || null;
    const initialPrice = firstVar ? getEffectivePrice(firstVar) : 0;
    const autoReturn = computeReturnSchedule(
      todayStr,
      "14:00",
      getVariantDurationHours(firstVar?.nama_varian)
    );

    return {
      todayStr,
      lastDpDate: todayStr,
      namaPelanggan: "",
      noWhatsapp: "",
      jaminan: "KTP Asli / KTM Mahasiswa",
      lokasiPenggunaan: "Wilayah Aceh",
      branchId: firstUnit?.branch_id || defaultBranch,
      iphoneId: firstUnit?.id || "",
      priceVariantId: firstVar?.id || "",
      tanggalPengambilan: todayStr,
      jamPengambilan: "14:00",
      tanggalPengembalian: autoReturn?.date || tomorrowStr,
      jamPengembalian: autoReturn?.time || "14:00",
      totalBayar: String(initialPrice),
      dp: String(initialPrice),
      denda: "",
      initialFineAmount: 0,
      statusSewa: "terjadwal" as const,
      catatan: "Kondisi mulus 100%, termasuk kabel USB-C & case pelindung.",
    };
  });

  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [namaPelanggan, setNamaPelanggan] = useState(initDefaults.namaPelanggan);
  const [noWhatsapp, setNoWhatsapp] = useState(initDefaults.noWhatsapp);
  const [jaminan, setJaminan] = useState(initDefaults.jaminan);
  const [lokasiPenggunaan, setLokasiPenggunaan] = useState(
    initDefaults.lokasiPenggunaan
  );

  const [branchId, setBranchId] = useState(initDefaults.branchId);
  const [iphoneId, setIphoneId] = useState(initDefaults.iphoneId);
  const [priceVariantId, setPriceVariantId] = useState(
    initDefaults.priceVariantId
  );

  const [tanggalPengambilan, setTanggalPengambilan] = useState(
    initDefaults.tanggalPengambilan
  );
  const [jamPengambilan, setJamPengambilan] = useState(
    initDefaults.jamPengambilan
  );
  const [tanggalPengembalian, setTanggalPengembalian] = useState(
    initDefaults.tanggalPengembalian
  );
  const [jamPengembalian, setJamPengembalian] = useState(
    initDefaults.jamPengembalian
  );

  const [totalBayar, setTotalBayar] = useState<string>(initDefaults.totalBayar);
  const [dp, setDp] = useState<string>(initDefaults.dp);
  const [denda, setDenda] = useState<string>(initDefaults.denda);
  const [bayarDenda, setBayarDenda] = useState<string>("");
  const [tanggalPembayaran, setTanggalPembayaran] = useState<string>(
    initDefaults.todayStr
  );
  const [tanggalDiskon, setTanggalDiskon] = useState<string>(
    initDefaults.todayStr
  );
  const [tanggalDenda, setTanggalDenda] = useState<string>(
    initDefaults.todayStr
  );
  const [tanggalPembayaranDenda, setTanggalPembayaranDenda] = useState<string>(
    initDefaults.todayStr
  );
  const [catatanPembayaran, setCatatanPembayaran] = useState<string>("");

  // Override harga negosiasi eksplisit
  const [allowPriceOverride, setAllowPriceOverride] = useState(false);
  const [alasanOverrideHarga, setAlasanOverrideHarga] = useState("");

  // Koreksi penurunan DP terkontrol
  const [allowDpCorrection, setAllowDpCorrection] = useState(false);
  const [jenisKoreksiDp, setJenisKoreksiDp] = useState<
    "koreksi_input" | "refund_kelebihan"
  >("koreksi_input");
  const [tanggalKoreksiAsal, setTanggalKoreksiAsal] = useState<string>(
    initDefaults.lastDpDate
  );
  const [alasanKoreksi, setAlasanKoreksi] = useState<string>("");

  // Pembatalan & pencatatan refund aktual terpisah
  const [tanggalBatal, setTanggalBatal] = useState<string>(
    initDefaults.todayStr
  );
  const [refundSudahDibayar, setRefundSudahDibayar] = useState<boolean>(false);
  const [tanggalRefund, setTanggalRefund] = useState<string>(
    initDefaults.todayStr
  );
  const [nominalRefund, setNominalRefund] = useState<string>("");

  const [statusSewa, setStatusSewa] = useState<
    "terjadwal" | "sedang_disewa" | "selesai" | "dibatalkan"
  >(initDefaults.statusSewa);
  const [catatan, setCatatan] = useState(initDefaults.catatan);
  const [existingProofs, setExistingProofs] = useState<ProofAttachment[]>(() =>
    normalizeProofAttachments(initialRental?.bukti_pembayaran, "rental-proofs")
  );
  const [pendingProofs, setPendingProofs] = useState<PendingProofFile[]>([]);
  const pendingProofsRef = useRef<PendingProofFile[]>([]);

  useEffect(() => {
    pendingProofsRef.current = pendingProofs;
  }, [pendingProofs]);

  useEffect(() => {
    return () => {
      pendingProofsRef.current.forEach((pf) => {
        URL.revokeObjectURL(pf.previewUrl);
      });
    };
  }, []);

  const originalVariantObj = useMemo(
    () =>
      initialRental
        ? priceVariants.find((v) => v.id === initialRental.price_variant_id) ||
          null
        : null,
    [initialRental, priceVariants]
  );

  const originalDealTotal = initialRental
    ? Number(initialRental.total_bayar) || 0
    : 0;

  const originalDealName =
    initialRental?.price_variants?.nama_varian ||
    originalVariantObj?.nama_varian ||
    "Paket Awal";

  const hasOriginalPriceChanged = Boolean(
    initialRental &&
      iphoneId === initialRental.iphone_id &&
      (!originalVariantObj ||
        !originalVariantObj.is_active ||
        getEffectivePrice(originalVariantObj) !== originalDealTotal)
  );

  const [useOriginalDeal, setUseOriginalDeal] = useState<boolean>(() => {
    if (!initialRental) return false;
    const origVar =
      priceVariants.find((v) => v.id === initialRental.price_variant_id) ||
      null;
    const origTotal = Number(initialRental.total_bayar) || 0;
    return (
      !origVar ||
      !origVar.is_active ||
      getEffectivePrice(origVar) !== origTotal
    );
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSuggestField, setActiveSuggestField] = useState<
    "nama" | "wa" | null
  >(null);

  const modalBodyRef = useRef<HTMLDivElement>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);
  const dpInputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll modal body ke atas saat muncul alert error agar langsung terlihat
  useEffect(() => {
    if (!error) return;
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
    errorBannerRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [error]);

  // Deteksi otomatis pelanggan terdaftar jika nomor WA cocok meski format berbeda (08... = +628... = 628...)
  const exactMatchedCustomer = useMemo(() => {
    if (initialRental || customers.length === 0) return null;
    const normInput = normalizeIndonesianPhone(noWhatsapp);
    if (normInput.length < 8) return null;
    return (
      customers.find(
        (c) => normalizeIndonesianPhone(c.no_whatsapp) === normInput
      ) || null
    );
  }, [initialRental, customers, noWhatsapp]);

  // Filter saran pelanggan berdasarkan nama atau nomor WhatsApp (08... = +628... = 628...)
  const customerSuggestions = useMemo(() => {
    if (initialRental || !activeSuggestField || customers.length === 0) {
      return [];
    }
    const rawQuery =
      activeSuggestField === "nama" ? namaPelanggan.trim() : noWhatsapp.trim();
    if (!rawQuery) return [];
    const qLower = rawQuery.toLowerCase();
    const qDigits = rawQuery.replace(/\D/g, "");
    const qNorm = normalizeIndonesianPhone(rawQuery);
    const qStrippedPrefix = qNorm.startsWith("62") ? qNorm.slice(2) : qNorm;

    return customers
      .filter((c) => {
        const nameMatch = c.nama.toLowerCase().includes(qLower);
        const waDigits = c.no_whatsapp.replace(/\D/g, "");
        const waNorm = normalizeIndonesianPhone(c.no_whatsapp);
        const waMatch =
          c.no_whatsapp.toLowerCase().includes(qLower) ||
          (qDigits.length > 0 && waDigits.includes(qDigits)) ||
          (qNorm.length >= 3 && waNorm.includes(qNorm)) ||
          (qStrippedPrefix.length >= 3 && waNorm.includes(qStrippedPrefix));
        return nameMatch || waMatch;
      })
      .slice(0, 5);
  }, [initialRental, activeSuggestField, customers, namaPelanggan, noWhatsapp]);

  const availableUnitsForBranch = iphones.filter(
    (u) =>
      (!branchId || u.branch_id === branchId) &&
      (u.status === "aktif" || u.id === initialRental?.iphone_id)
  );

  const variantsForSelectedUnit = priceVariants.filter(
    (v) =>
      v.iphone_id === iphoneId &&
      (hasOriginalPriceChanged
        ? v.is_active
        : v.is_active || v.id === initialRental?.price_variant_id)
  );

  function applyAutoReturn(
    variant: PriceVariant | null | undefined,
    pickupDate = tanggalPengambilan,
    pickupTime = jamPengambilan
  ) {
    if (!variant) return;
    const next = computeReturnSchedule(
      pickupDate,
      pickupTime,
      getVariantDurationHours(variant.nama_varian)
    );
    if (next) {
      setTanggalPengembalian(next.date);
      setJamPengembalian(next.time);
    }
  }

  const selectedVariantObj =
    priceVariants.find((v) => v.id === priceVariantId) || null;

  function handleBranchChange(newBranchId: string) {
    setBranchId(newBranchId);
    setUseOriginalDeal(false);
    const unitsInBranch = iphones.filter(
      (u) => u.branch_id === newBranchId && u.status === "aktif"
    );
    const nextUnit = unitsInBranch[0] || null;
    setIphoneId(nextUnit?.id || "");
    if (nextUnit) {
      const vars = priceVariants.filter(
        (v) => v.iphone_id === nextUnit.id && v.is_active
      );
      const v0 = vars[0] || null;
      setPriceVariantId(v0?.id || "");
      if (v0) {
        const price = getEffectivePrice(v0);
        setTotalBayar(String(price));
        setDp(String(price));
        applyAutoReturn(v0);
      }
    } else {
      setPriceVariantId("");
    }
  }

  function handleUnitChange(newUnitId: string) {
    setIphoneId(newUnitId);
    setUseOriginalDeal(false);
    const matchedUnit = iphones.find((u) => u.id === newUnitId);
    if (matchedUnit && matchedUnit.branch_id !== branchId) {
      setBranchId(matchedUnit.branch_id);
    }
    const vars = priceVariants.filter(
      (v) => v.iphone_id === newUnitId && v.is_active
    );
    const v0 = vars[0] || null;
    setPriceVariantId(v0?.id || "");
    if (v0) {
      const price = getEffectivePrice(v0);
      setTotalBayar(String(price));
      setDp(String(price));
      applyAutoReturn(v0);
    }
  }

  function handleSelectOriginalDeal() {
    if (!initialRental) return;
    setUseOriginalDeal(true);
    setPriceVariantId(initialRental.price_variant_id);
    setTotalBayar(String(initialRental.total_bayar));
    setDp(String(initialRental.dp));
    const origPickupTime = (initialRental.jam_pengambilan || "14:00").slice(
      0,
      5
    );
    if (
      tanggalPengambilan === initialRental.tanggal_pengambilan &&
      jamPengambilan === origPickupTime
    ) {
      setTanggalPengembalian(initialRental.tanggal_pengembalian);
      setJamPengembalian(
        (initialRental.jam_pengembalian || "14:00").slice(0, 5)
      );
    } else if (originalVariantObj) {
      applyAutoReturn(originalVariantObj);
    }
  }

  function handleVariantSelect(v: PriceVariant) {
    setUseOriginalDeal(false);
    setPriceVariantId(v.id);
    const price = getEffectivePrice(v);
    setTotalBayar(String(price));
    setDp(String(price));
    applyAutoReturn(v);
  }

  const numTotal = Math.max(0, Number(totalBayar) || 0);
  const numDp = Math.max(0, Number(dp) || 0);
  const numDenda = Math.max(0, Math.round(Number(denda) || 0));
  const numBayarDenda = Math.max(0, Math.round(Number(bayarDenda) || 0));
  const numNominalRefund = Math.max(0, Math.round(Number(nominalRefund) || 0));

  const initialDp = initialRental ? Math.max(0, Number(initialRental.dp) || 0) : 0;
  const initialTotal = initialRental ? Math.max(0, Number(initialRental.total_bayar) || 0) : 0;

  const isAlreadyCancelled = Boolean(
    initialRental && initialRental.status_sewa === "dibatalkan"
  );
  const isTransitioningToCancel = Boolean(
    initialRental &&
      initialRental.status_sewa !== "dibatalkan" &&
      statusSewa === "dibatalkan"
  );
  const isFinancialLocked = isTransitioningToCancel;

  const paymentHistory = useMemo(
    () =>
      initialRental
        ? normalizePaymentHistory(initialRental.riwayat_pembayaran)
        : [],
    [initialRental]
  );

  const paidFineSoFar = useMemo(
    () => (initialRental ? getPaidFineAmount(initialRental) : 0),
    [initialRental]
  );
  const remainingFineDue = Math.max(0, numDenda - paidFineSoFar);

  const cancelRefundStatus = useMemo(
    () =>
      initialRental
        ? getRemainingCancelRefund(initialRental)
        : { hakRefund: 0, sudahDirefund: 0, sisaRefund: 0 },
    [initialRental]
  );

  const expectedVariantPrice = selectedVariantObj
    ? getEffectivePrice(selectedVariantObj)
    : null;
  const expectedVariantNormalPrice = selectedVariantObj
    ? Number(selectedVariantObj.harga) || 0
    : null;

  const isVariantOrPriceChanged = Boolean(
    !initialRental ||
      priceVariantId !== initialRental.price_variant_id ||
      numTotal !== initialTotal
  );
  const needsPriceOverride = Boolean(
    !isFinancialLocked &&
      isVariantOrPriceChanged &&
      expectedVariantPrice !== null &&
      numTotal !== expectedVariantPrice
  );

  const snapshotNormalPrice =
    initialRental &&
    priceVariantId === initialRental.price_variant_id &&
    initialRental.harga_normal !== undefined &&
    initialRental.harga_normal !== null
      ? Number(initialRental.harga_normal)
      : expectedVariantNormalPrice;

  const estimatedDiscount =
    snapshotNormalPrice !== null
      ? Math.max(0, snapshotNormalPrice - numTotal)
      : null;

  const isDpIncreasing = Boolean(
    (!initialRental && numDp > 0) || (initialRental && numDp > initialDp)
  );
  const isDpDecreasing = Boolean(initialRental && numDp < initialDp);

  const sisaBayar = Math.max(0, numTotal - numDp);
  const paymentStatus: "belum_bayar" | "dp" | "lunas" =
    numTotal > 0 && numDp >= numTotal
      ? "lunas"
      : numDp > 0
      ? "dp"
      : "belum_bayar";

  const cancelBreakdown = useMemo(
    () =>
      getRentalCancellationBreakdown({
        total_bayar: initialRental ? initialTotal : numTotal,
        dp: initialRental ? initialDp : numDp,
        status_pembayaran: initialRental
          ? initialRental.status_pembayaran
          : paymentStatus,
      }),
    [initialRental, initialTotal, initialDp, numTotal, numDp, paymentStatus]
  );

  function handleSelectPaymentStatus(next: "belum_bayar" | "dp" | "lunas") {
    if (isFinancialLocked) return;
    if (next === "lunas") {
      setDp(String(numTotal));
    } else if (next === "belum_bayar") {
      setDp("0");
    } else {
      if (numDp === 0 || numDp >= numTotal) {
        const suggestedDp =
          numTotal > 0 ? Math.max(1, Math.round(numTotal / 2)) : 0;
        setDp(String(suggestedDp));
      }
      setTimeout(() => {
        dpInputRef.current?.focus();
        dpInputRef.current?.select();
      }, 30);
    }
  }

  function handlePickCustomerSuggestion(c: CustomerRecord) {
    setSelectedCustomerId(c.id);
    setNamaPelanggan(c.nama);
    setNoWhatsapp(c.no_whatsapp);
    setActiveSuggestField(null);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAlreadyCancelled && (!branchId || !iphoneId || !priceVariantId)) {
      setError(
        "Pastikan Cabang, Unit iPhone, dan Varian Paket Sewa telah dipilih."
      );
      return;
    }
    if (!initialRental && (!namaPelanggan.trim() || !noWhatsapp.trim())) {
      setError("Nama lengkap dan nomor WhatsApp pelanggan wajib diisi.");
      return;
    }
    if (!initialRental) {
      const waCheck = validateWhatsAppNumber(noWhatsapp);
      if (!waCheck.valid) {
        setError(waCheck.error || "Nomor WhatsApp pelanggan tidak valid.");
        return;
      }
    }

    if (needsPriceOverride) {
      if (!allowPriceOverride) {
        setError(
          `Total bayar (${formatRupiah(numTotal)}) berbeda dari tarif aktif varian (${formatRupiah(
            expectedVariantPrice || 0
          )}). Centang "Override Harga Negosiasi" dan isi alasan minimal 5 karakter.`
        );
        return;
      }
      if (alasanOverrideHarga.trim().length < 5) {
        setError("Alasan override harga minimal 5 karakter wajib diisi.");
        return;
      }
    }

    if (isDpDecreasing && !isFinancialLocked) {
      if (!allowDpCorrection) {
        setError(
          `Nominal DP tidak bisa diturunkan dari ${formatRupiah(
            initialDp
          )} tanpa mengaktifkan opsi "Koreksi / Turunkan Nominal Pembayaran".`
        );
        return;
      }
      if (alasanKoreksi.trim().length < 5) {
        setError("Alasan koreksi pembayaran minimal 5 karakter wajib diisi.");
        return;
      }
    }

    if (!isFinancialLocked) {
      if (numDenda < paidFineSoFar) {
        setError(
          `Denda ditetapkan tidak boleh lebih kecil dari denda yang sudah dibayar (${formatRupiah(
            paidFineSoFar
          )}).`
        );
        return;
      }
      if (numBayarDenda > remainingFineDue) {
        setError(
          `Pembayaran denda (${formatRupiah(
            numBayarDenda
          )}) melebihi sisa piutang denda (${formatRupiah(remainingFineDue)}).`
        );
        return;
      }
    }

    if (
      isAlreadyCancelled &&
      statusSewa === "dibatalkan" &&
      numNominalRefund > cancelRefundStatus.sisaRefund
    ) {
      setError(
        `Nominal refund (${formatRupiah(
          numNominalRefund
        )}) melebihi sisa hak refund (${formatRupiah(
          cancelRefundStatus.sisaRefund
        )}).`
      );
      return;
    }

    setSaving(true);
    setError(null);

    let newlyUploadedProofs: ProofAttachment[] = [];

    try {
      // 1. Upload seluruh gambar bukti baru ke bucket private rental-proofs (dengan rollback otomatis jika gagal tengah jalan)
      if (pendingProofs.length > 0) {
        try {
          newlyUploadedProofs = await uploadPendingProofFilesWithRollback(
            "rental-proofs",
            pendingProofs
          );
        } catch (uploadErr) {
          setError(
            uploadErr instanceof Error
              ? uploadErr.message
              : "Gagal mengunggah gambar bukti pembayaran."
          );
          return;
        }
      }

      const finalProofs: ProofAttachment[] = [
        ...existingProofs,
        ...newlyUploadedProofs,
      ];

      if (initialRental) {
        let patchPayload: Record<string, unknown>;

        if (isTransitioningToCancel) {
          // Transisi ke dibatalkan: kirim payload pembatalan bersih agar delegasi ke cancel_rental_transaction_v2
          patchPayload = {
            status_sewa: "dibatalkan",
            tanggal_batal: tanggalBatal || initDefaults.todayStr,
            refund_sudah_dibayar:
              cancelBreakdown.refundAmount > 0 ? refundSudahDibayar : false,
            catatan: catatan.trim() || null,
            bukti_pembayaran: finalProofs,
          };
          if (refundSudahDibayar && cancelBreakdown.refundAmount > 0) {
            patchPayload.tanggal_refund =
              tanggalRefund || tanggalBatal || initDefaults.todayStr;
          }
        } else {
          // Update normal (berlaku juga untuk transaksi dibatalkan yang masih boleh diedit atau diaktifkan lagi)
          patchPayload = {
            branch_id: branchId,
            iphone_id: iphoneId,
            price_variant_id: priceVariantId,
            tanggal_pengambilan: tanggalPengambilan,
            jam_pengambilan: jamPengambilan.slice(0, 5),
            tanggal_pengembalian: tanggalPengembalian,
            jam_pengembalian: jamPengembalian.slice(0, 5),
            total_bayar: numTotal,
            dp: numDp,
            status_sewa: statusSewa,
            lokasi_penggunaan: lokasiPenggunaan.trim() || null,
            jaminan: jaminan.trim() || null,
            catatan: catatan.trim() || null,
            bukti_pembayaran: finalProofs,
          };

          if (
            isAlreadyCancelled &&
            statusSewa === "dibatalkan" &&
            numNominalRefund > 0
          ) {
            patchPayload.nominal_refund = numNominalRefund;
            patchPayload.tanggal_refund = tanggalRefund || initDefaults.todayStr;
            if (catatanPembayaran.trim()) {
              patchPayload.catatan_pembayaran = catatanPembayaran.trim();
            }
          }

          if (needsPriceOverride && allowPriceOverride) {
            patchPayload.allow_price_override = true;
            patchPayload.alasan_override_harga = alasanOverrideHarga.trim();
            patchPayload.tanggal_diskon = tanggalDiskon || initDefaults.todayStr;
          } else if (isVariantOrPriceChanged) {
            patchPayload.tanggal_diskon = tanggalDiskon || initDefaults.todayStr;
          }

          if (isDpIncreasing) {
            patchPayload.tanggal_pembayaran =
              tanggalPembayaran || initDefaults.todayStr;
            if (catatanPembayaran.trim()) {
              patchPayload.catatan_pembayaran = catatanPembayaran.trim();
            }
          } else if (isDpDecreasing) {
            patchPayload.allow_dp_correction = true;
            patchPayload.jenis_koreksi_dp = jenisKoreksiDp;
            patchPayload.alasan_koreksi = alasanKoreksi.trim();
            if (jenisKoreksiDp === "koreksi_input") {
              patchPayload.tanggal_koreksi_asal =
                tanggalKoreksiAsal || initDefaults.lastDpDate;
            } else {
              patchPayload.tanggal_pembayaran =
                tanggalPembayaran || initDefaults.todayStr;
            }
          }

          const fineChanged = numDenda !== initDefaults.initialFineAmount;
          if (fineChanged) {
            patchPayload.denda = numDenda;
            patchPayload.tanggal_denda = tanggalDenda || initDefaults.todayStr;
          }
          if (numBayarDenda > 0) {
            patchPayload.bayar_denda = numBayarDenda;
            patchPayload.tanggal_pembayaran_denda =
              tanggalPembayaranDenda || initDefaults.todayStr;
            if (catatanPembayaran.trim()) {
              patchPayload.catatan_pembayaran = catatanPembayaran.trim();
            }
          }
        }

        const res = await fetch(`/api/rentals/${initialRental.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchPayload),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          if (newlyUploadedProofs.length > 0) {
            await rollbackUploadedProofFiles(
              "rental-proofs",
              newlyUploadedProofs.map((p) => p.path)
            );
          }
          setError(json.message || "Gagal memperbarui transaksi rental.");
          return;
        }
      } else {
        const payload: Record<string, unknown> = {
          nama_pelanggan: namaPelanggan.trim(),
          no_whatsapp: noWhatsapp.trim(),
          branch_id: branchId,
          iphone_id: iphoneId,
          price_variant_id: priceVariantId,
          tanggal_pengambilan: tanggalPengambilan,
          jam_pengambilan: jamPengambilan.slice(0, 5),
          tanggal_pengembalian: tanggalPengembalian,
          jam_pengembalian: jamPengembalian.slice(0, 5),
          total_bayar: numTotal,
          dp: numDp,
          status_sewa:
            statusSewa === "sedang_disewa" ? "sedang_disewa" : "terjadwal",
          lokasi_penggunaan: lokasiPenggunaan.trim() || null,
          jaminan: jaminan.trim() || null,
          catatan: catatan.trim() || null,
          bukti_pembayaran: finalProofs,
          tanggal_pembayaran: tanggalPembayaran || initDefaults.todayStr,
          tanggal_diskon: tanggalDiskon || initDefaults.todayStr,
          denda: numDenda,
          bayar_denda: numBayarDenda,
          tanggal_denda: numDenda > 0 ? tanggalDenda || initDefaults.todayStr : null,
          tanggal_pembayaran_denda:
            numBayarDenda > 0
              ? tanggalPembayaranDenda || initDefaults.todayStr
              : null,
        };

        if (needsPriceOverride && allowPriceOverride) {
          payload.allow_price_override = true;
          payload.alasan_override_harga = alasanOverrideHarga.trim();
        }

        if (defaultConversationId) {
          payload.chat_conversation_id = defaultConversationId;
        }

        const res = await fetch("/api/rentals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          if (newlyUploadedProofs.length > 0) {
            await rollbackUploadedProofFiles(
              "rental-proofs",
              newlyUploadedProofs.map((p) => p.path)
            );
          }
          setError(json.message || "Gagal membuat transaksi penyewaan.");
          return;
        }
      }

      onSaved();
      onClose();
    } catch {
      if (newlyUploadedProofs.length > 0) {
        await rollbackUploadedProofFiles(
          "rental-proofs",
          newlyUploadedProofs.map((p) => p.path)
        );
      }
      setError("Terjadi kesalahan jaringan saat menyimpan transaksi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-5 overflow-hidden">
      <form
        onSubmit={handleFormSubmit}
        className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-[28px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.18)] border border-[#D2D2D7]/70 overflow-hidden"
      >
        {/* FIXED HEADER */}
        <div className="shrink-0 px-6 sm:px-8 pt-5 sm:pt-6 pb-4 bg-white border-b border-[#F5F5F7] flex items-center justify-between gap-4 z-10">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
              <ClipboardListIcon className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#1D1D1F]">
                {initialRental
                  ? "Detail & Update Transaksi Sewa"
                  : "Tambah Transaksi Baru"}
              </h2>
              {defaultConversationId && !initialRental && (
                <p className="text-[11px] font-semibold text-[#0071E3]">
                  Terhubung ke Sesi Live Chat #{defaultConversationId.slice(0, 8)}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="shrink-0 flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* SCROLLABLE BODY */}
        <div
          ref={modalBodyRef}
          className="flex-1 overflow-y-auto custom-scrollbar px-6 sm:px-8 py-5 space-y-6"
        >
          {error && (
            <div
              ref={errorBannerRef}
              className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] font-medium text-red-700 shadow-2xs"
            >
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. IDENTITAS & CUSTOMER INFORMATION */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-[10.5px] font-bold uppercase tracking-widest text-[#86868B]">
                1. IDENTITAS CUSTOMER
              </p>
              {!initialRental && (selectedCustomerId || exactMatchedCustomer) ? (
                <button
                  type="button"
                  onClick={() => {
                    if (exactMatchedCustomer) {
                      handlePickCustomerSuggestion(exactMatchedCustomer);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                >
                  <UserIcon className="h-3 w-3" />
                  <span>
                    Pelanggan Terdaftar
                    {exactMatchedCustomer && !selectedCustomerId
                      ? `: ${exactMatchedCustomer.nama} (Klik untuk isi)`
                      : ""}
                  </span>
                </button>
              ) : (
                !initialRental &&
                customers.length > 0 && (
                  <span className="text-[10.5px] text-[#86868B]">
                    Ketik nama atau no. WA untuk saran otomatis
                  </span>
                )
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="relative">
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Nama Lengkap <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  disabled={Boolean(initialRental)}
                  value={namaPelanggan}
                  onFocus={() => setActiveSuggestField("nama")}
                  onBlur={() =>
                    setTimeout(() => {
                      setActiveSuggestField((prev) =>
                        prev === "nama" ? null : prev
                      );
                    }, 150)
                  }
                  onChange={(e) => {
                    setNamaPelanggan(e.target.value);
                    setSelectedCustomerId("");
                    setActiveSuggestField("nama");
                  }}
                  placeholder="Teuku Raihan Syahputra"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-2.5 text-[13px] font-medium text-[#1D1D1F] disabled:opacity-70 border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />

                {activeSuggestField === "nama" &&
                  customerSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl bg-white border border-[#D2D2D7]/80 shadow-lg overflow-hidden">
                      <div className="px-3 py-1.5 text-[9.5px] font-bold uppercase tracking-wider text-[#86868B] border-b border-[#F5F5F7]">
                        Saran Pelanggan Terdaftar
                      </div>
                      <div className="max-h-48 overflow-y-auto custom-scrollbar divide-y divide-[#F5F5F7]">
                        {customerSuggestions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handlePickCustomerSuggestion(c);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#E8F2FF]/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-[#1D1D1F] truncate">
                                {c.nama}
                              </p>
                              <p className="text-[11px] text-[#6E6E73] truncate">
                                {c.no_whatsapp}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-[#E8F2FF] px-2 py-0.5 text-[10px] font-bold text-[#0071E3]">
                              Pilih
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </div>

              <div className="relative">
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Nomor WhatsApp <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  autoComplete="off"
                  disabled={Boolean(initialRental)}
                  value={noWhatsapp}
                  onFocus={() => setActiveSuggestField("wa")}
                  onBlur={() =>
                    setTimeout(() => {
                      setActiveSuggestField((prev) =>
                        prev === "wa" ? null : prev
                      );
                    }, 150)
                  }
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9+\-\s()]/g, "");
                    setNoWhatsapp(cleaned);
                    setSelectedCustomerId("");
                    setActiveSuggestField("wa");
                  }}
                  placeholder="+62 812-6901-9921"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-2.5 text-[13px] font-medium text-[#1D1D1F] disabled:opacity-70 border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />

                {activeSuggestField === "wa" &&
                  customerSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl bg-white border border-[#D2D2D7]/80 shadow-lg overflow-hidden">
                      <div className="px-3 py-1.5 text-[9.5px] font-bold uppercase tracking-wider text-[#86868B] border-b border-[#F5F5F7]">
                        Saran Pelanggan Terdaftar
                      </div>
                      <div className="max-h-48 overflow-y-auto custom-scrollbar divide-y divide-[#F5F5F7]">
                        {customerSuggestions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handlePickCustomerSuggestion(c);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#E8F2FF]/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-[#1D1D1F] truncate">
                                {c.no_whatsapp}
                              </p>
                              <p className="text-[11px] text-[#6E6E73] truncate">
                                {c.nama}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-[#E8F2FF] px-2 py-0.5 text-[10px] font-bold text-[#0071E3]">
                              Pilih
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Jaminan Identitas (KTP / KTM)
                </label>
                <input
                  type="text"
                  value={jaminan}
                  onChange={(e) => setJaminan(e.target.value)}
                  placeholder="KTP Asli - Brankas Cabang Loker #04"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-2.5 text-[13px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Lokasi Penggunaan
                </label>
                <input
                  type="text"
                  value={lokasiPenggunaan}
                  onChange={(e) => setLokasiPenggunaan(e.target.value)}
                  placeholder="Banda Aceh / Wisata Sabang"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-2.5 text-[13px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>
            </div>
          </div>

          {/* 2. DETAIL UNIT & DURASI SEWA */}
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-widest text-[#86868B] mb-3">
              2. DETAIL UNIT &amp; DURASI SEWA
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-3.5">
              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Cabang Transaksi <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={branchId}
                  onChange={handleBranchChange}
                  placeholder="Pilih Cabang..."
                  icon={<StoreIcon className="h-4 w-4" />}
                  options={branches
                    .filter(
                      (b) =>
                        !isBranchArchived(b) || b.id === initialRental?.branch_id
                    )
                    .map((b) => ({
                      value: b.id,
                      label: `${getBranchDisplayName(b)} (${b.kota})${
                        isBranchArchived(b) ? " [Arsip]" : ""
                      }`,
                    }))}
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1">
                  Pilih Unit iPhone <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={iphoneId}
                  onChange={handleUnitChange}
                  placeholder="Pilih Unit iPhone..."
                  icon={<SmartphoneIcon className="h-4 w-4" />}
                  options={availableUnitsForBranch.map((u) => ({
                    value: u.id,
                    label: `${u.nama_unit} (${u.warna})`,
                    sublabel: `${u.storage} • BH ${u.battery_health}`,
                    colorHex: getColorHex(u.warna),
                  }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1.5">
                  Varian Paket Sewa <span className="text-[#0071E3]">*</span>
                </label>
                {variantsForSelectedUnit.length === 0 &&
                !hasOriginalPriceChanged ? (
                  <p className="rounded-xl bg-amber-50 p-2.5 text-[11.5px] text-amber-800">
                    Unit ini belum memiliki varian harga aktif. Tambahkan varian
                    harga di menu Cabang &amp; Unit terlebih dahulu.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {/* Pertinggal Varian Harga Deal Awal (khusus jika harga di katalog sudah berubah / diarsipkan) */}
                      {hasOriginalPriceChanged && initialRental && (
                        <button
                          type="button"
                          onClick={handleSelectOriginalDeal}
                          title="Kembalikan ke harga deal awal saat transaksi ini dibuat"
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold transition-all cursor-pointer border ${
                            useOriginalDeal
                              ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                              : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                          }`}
                        >
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${
                              useOriginalDeal
                                ? "bg-white/20 text-white"
                                : "bg-amber-100 text-amber-800 border border-amber-200"
                            }`}
                          >
                            Deal Awal
                          </span>
                          <span>
                            {originalDealName} ({formatRupiah(originalDealTotal)}
                            )
                          </span>
                        </button>
                      )}

                      {variantsForSelectedUnit.map((v) => {
                        const active =
                          !useOriginalDeal && priceVariantId === v.id;
                        const isUpdatedSameVariant =
                          hasOriginalPriceChanged &&
                          v.id === initialRental?.price_variant_id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => handleVariantSelect(v)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold transition-all cursor-pointer ${
                              active
                                ? "bg-[#0071E3] text-white shadow-xs"
                                : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF]"
                            }`}
                          >
                            <span>
                              {v.nama_varian} (
                              {formatRupiah(getEffectivePrice(v))})
                            </span>
                            {isUpdatedSameVariant && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${
                                  active
                                    ? "bg-white/20 text-white"
                                    : "bg-[#E8F2FF] text-[#0071E3]"
                                }`}
                              >
                                Harga Baru
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {hasOriginalPriceChanged && (
                      <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[10.5px] leading-relaxed text-amber-800">
                        {useOriginalDeal
                          ? "Harga varian di katalog sudah berubah. Transaksi ini tetap mempertahankan Harga Deal Awal."
                          : "Saat ini menggunakan tarif katalog terbaru."}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#1D1D1F] mb-1.5">
                  Jadwal Pengambilan &amp; Pengembalian{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#86868B]">
                      Ambil
                    </span>
                    <input
                      type="date"
                      required
                      value={tanggalPengambilan}
                      onChange={(e) => {
                        setTanggalPengambilan(e.target.value);
                        applyAutoReturn(
                          selectedVariantObj,
                          e.target.value,
                          jamPengambilan
                        );
                      }}
                      className="w-full rounded-xl bg-[#F5F5F7] px-3 py-2 text-[12px] font-medium border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                    <input
                      type="time"
                      required
                      value={jamPengambilan}
                      onChange={(e) => {
                        setJamPengambilan(e.target.value);
                        applyAutoReturn(
                          selectedVariantObj,
                          tanggalPengambilan,
                          e.target.value
                        );
                      }}
                      className="w-full rounded-xl bg-[#F5F5F7] px-3 py-1.5 text-[12px] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#86868B]">
                      Kembali (Otomatis)
                    </span>
                    <input
                      type="date"
                      required
                      value={tanggalPengembalian}
                      onChange={(e) => setTanggalPengembalian(e.target.value)}
                      className="w-full rounded-xl bg-[#E8F2FF]/60 px-3 py-2 text-[12px] font-medium border border-[#0071E3]/20 focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                    <input
                      type="time"
                      required
                      value={jamPengembalian}
                      onChange={(e) => setJamPengembalian(e.target.value)}
                      className="w-full rounded-xl bg-[#E8F2FF]/60 px-3 py-1.5 text-[12px] border border-[#0071E3]/20 focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                {selectedVariantObj && (
                  <p className="mt-1.5 text-[10.5px] text-[#0071E3]">
                    Jadwal kembali dihitung otomatis dari paket &quot;
                    {selectedVariantObj.nama_varian}&quot; (tetap bisa diubah manual).
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 3. RINCIAN FINANSIAL & PEMBAYARAN */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <p className="text-[10.5px] font-bold uppercase tracking-widest text-[#86868B]">
                3. DETAIL PEMBAYARAN &amp; DENDA
              </p>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                  paymentStatus === "lunas"
                    ? "bg-emerald-50 text-emerald-700"
                    : paymentStatus === "dp"
                    ? "bg-[#E8F2FF] text-[#0071E3]"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {paymentStatus === "lunas"
                  ? "✓ Lunas (Uang Masuk Penuh)"
                  : paymentStatus === "dp"
                  ? "DP Masuk"
                  : "Belum Bayar"}
              </span>
            </div>

            <div className="rounded-2xl bg-[#F5F5F7] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[13px] font-medium text-[#0071E3]">
                    Total Harga Sewa
                  </span>
                  {snapshotNormalPrice !== null && (
                    <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-[#6E6E73]">
                      <span>Normal: {formatRupiah(snapshotNormalPrice)}</span>
                      {estimatedDiscount !== null && estimatedDiscount > 0 && (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.2 text-[10px] font-bold text-emerald-700">
                          Diskon: {formatRupiah(estimatedDiscount)}
                        </span>
                      )}
                    </div>
                  )}
                  {initialRental &&
                    initialRental.harga_normal === null &&
                    priceVariantId === initialRental.price_variant_id && (
                      <p className="text-[10.5px] text-[#86868B] mt-0.5">
                        Transaksi historis (snapshot harga normal awal tidak tercatat)
                      </p>
                    )}
                </div>
                <span className="text-[16px] font-bold text-[#0071E3]">
                  {formatRupiah(numTotal)}
                </span>
              </div>

              {isTransitioningToCancel && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800">
                  Mode pembatalan aktif. Simpan pembatalan terlebih dahulu agar perhitungan potongan 25% &amp; hak refund tercatat bersih (transaksi tetap dapat diedit kembali setelah dibatalkan).
                </div>
              )}

              {/* Status Pembayaran Selector (Belum Bayar / DP / Lunas) */}
              <div>
                <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1.5">
                  Status Pembayaran
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "belum_bayar", label: "Belum Bayar" },
                      { id: "dp", label: "DP / Sebagian" },
                      { id: "lunas", label: "✓ Lunas" },
                    ] as const
                  ).map((st) => {
                    const active = paymentStatus === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={isFinancialLocked}
                        onClick={() => handleSelectPaymentStatus(st.id)}
                        className={`rounded-xl py-2 px-3 text-[12px] font-semibold transition-all border disabled:opacity-50 ${
                          isFinancialLocked ? "cursor-not-allowed" : "cursor-pointer"
                        } ${
                          active
                            ? st.id === "lunas"
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : st.id === "dp"
                              ? "bg-[#0071E3] text-white border-[#0071E3] shadow-xs"
                              : "bg-amber-500 text-white border-amber-500 shadow-xs"
                            : "bg-white text-[#6E6E73] border-[#D2D2D7]/70 hover:border-[#0071E3]/50 hover:text-[#1D1D1F]"
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                    Total Bayar (Rp) <span className="text-[#0071E3]">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    disabled={isFinancialLocked}
                    value={totalBayar}
                    onChange={(e) => setTotalBayar(e.target.value)}
                    className="w-full rounded-xl bg-white px-3 py-2 text-[13px] font-bold text-[#1D1D1F] disabled:opacity-60 border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                    Uang Masuk / DP (Rp){" "}
                    <span className="text-[#0071E3]">*</span>
                  </label>
                  <input
                    ref={dpInputRef}
                    type="number"
                    min={
                      initialRental && !allowDpCorrection ? initialDp : 0
                    }
                    max={numTotal}
                    required
                    disabled={isFinancialLocked}
                    value={dp}
                    onChange={(e) => setDp(e.target.value)}
                    className="w-full rounded-xl bg-white px-3 py-2 text-[13px] font-bold text-[#0071E3] disabled:opacity-60 border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                    Sisa Pembayaran
                  </label>
                  <div
                    className={`w-full rounded-xl px-3 py-2 text-[13px] font-semibold ${
                      sisaBayar === 0 && numTotal > 0
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-[#EBEBEF] text-[#6E6E73]"
                    }`}
                  >
                    {sisaBayar === 0 && numTotal > 0
                      ? "Lunas (Rp 0)"
                      : formatRupiah(sisaBayar)}
                  </div>
                </div>
              </div>

              {/* Override Harga Negosiasi Eksplisit (Server-Verified Promo) */}
              {needsPriceOverride && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2.5">
                  <label className="flex items-start gap-2 text-[11.5px] font-semibold text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowPriceOverride}
                      onChange={(e) => setAllowPriceOverride(e.target.checked)}
                      className="mt-0.5 rounded border-amber-400 text-[#0071E3] focus:ring-[#0071E3]"
                    />
                    <span>
                      Aktifkan Override Harga Negosiasi (Tarif aktif varian:{" "}
                      {formatRupiah(expectedVariantPrice || 0)})
                    </span>
                  </label>
                  {allowPriceOverride && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-amber-900 mb-1">
                          Alasan Override Harga (min. 5 karakter) *
                        </label>
                        <input
                          type="text"
                          required
                          value={alasanOverrideHarga}
                          onChange={(e) => setAlasanOverrideHarga(e.target.value)}
                          placeholder="Contoh: Diskon langganan / deal khusus WA"
                          className="w-full rounded-xl bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-amber-300 focus:border-[#0071E3] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-amber-900 mb-1">
                          Tanggal Diskon / Penyesuaian
                        </label>
                        <input
                          type="date"
                          value={tanggalDiskon}
                          onChange={(e) => setTanggalDiskon(e.target.value)}
                          className="w-full rounded-xl bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-amber-300 focus:border-[#0071E3] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tanggal Pembayaran Aktual (saat DP awal > 0 atau kenaikan DP) */}
              {!isFinancialLocked && isDpIncreasing && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl bg-white border border-[#0071E3]/25 p-3">
                  <div>
                    <label className="block text-[10.5px] font-semibold text-[#0071E3] mb-1">
                      Tanggal Pembayaran Aktual{" "}
                      {initialRental
                        ? `(+${formatRupiah(numDp - initialDp)})`
                        : `(${formatRupiah(numDp)})`}
                    </label>
                    <input
                      type="date"
                      value={tanggalPembayaran}
                      onChange={(e) => setTanggalPembayaran(e.target.value)}
                      className="w-full rounded-xl bg-[#F5F5F7] px-3 py-1.5 text-[12px] font-medium text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                      Catatan Pembayaran (Opsional)
                    </label>
                    <input
                      type="text"
                      value={catatanPembayaran}
                      onChange={(e) => setCatatanPembayaran(e.target.value)}
                      placeholder="Transfer BCA / Tunai di cabang"
                      className="w-full rounded-xl bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Proteksi & Mode Koreksi Penurunan DP Terkontrol */}
              {!isFinancialLocked && initialRental && initialDp > 0 && (
                <div className="pt-1">
                  <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#6E6E73] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowDpCorrection}
                      onChange={(e) => {
                        setAllowDpCorrection(e.target.checked);
                        if (!e.target.checked && numDp < initialDp) {
                          setDp(String(initialDp));
                        }
                      }}
                      className="rounded border-[#D2D2D7] text-[#0071E3] focus:ring-[#0071E3]"
                    />
                    <span>Izinkan koreksi / turunkan nominal pembayaran DP</span>
                  </label>

                  {allowDpCorrection && isDpDecreasing && (
                    <div className="mt-2 rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2.5">
                      <p className="text-[11px] font-bold text-amber-900">
                        Selisih Penurunan: -{formatRupiah(initialDp - numDp)}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label
                          className={`flex items-start gap-2 rounded-xl p-2.5 border text-[11px] cursor-pointer ${
                            jenisKoreksiDp === "koreksi_input"
                              ? "bg-white border-[#0071E3] text-[#1D1D1F]"
                              : "bg-white/60 border-amber-200 text-[#6E6E73]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="jenis_koreksi_dp"
                            checked={jenisKoreksiDp === "koreksi_input"}
                            onChange={() => setJenisKoreksiDp("koreksi_input")}
                            className="mt-0.5"
                          />
                          <span>
                            <strong className="block">Koreksi Salah Input</strong>
                            Memperbaiki pemasukan pada tanggal aslinya (bukan kas keluar / refund).
                          </span>
                        </label>
                        <label
                          className={`flex items-start gap-2 rounded-xl p-2.5 border text-[11px] cursor-pointer ${
                            jenisKoreksiDp === "refund_kelebihan"
                              ? "bg-white border-[#0071E3] text-[#1D1D1F]"
                              : "bg-white/60 border-amber-200 text-[#6E6E73]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="jenis_koreksi_dp"
                            checked={jenisKoreksiDp === "refund_kelebihan"}
                            onChange={() => setJenisKoreksiDp("refund_kelebihan")}
                            className="mt-0.5"
                          />
                          <span>
                            <strong className="block">Refund Kelebihan Bayar</strong>
                            Uang benar-benar dikembalikan (arus kas keluar pada tanggal refund).
                          </span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-amber-900 mb-1">
                            {jenisKoreksiDp === "koreksi_input"
                              ? "Tanggal Pembayaran Asli yang Dikoreksi"
                              : "Tanggal Refund Aktual"}
                          </label>
                          <input
                            type="date"
                            value={
                              jenisKoreksiDp === "koreksi_input"
                                ? tanggalKoreksiAsal
                                : tanggalPembayaran
                            }
                            onChange={(e) =>
                              jenisKoreksiDp === "koreksi_input"
                                ? setTanggalKoreksiAsal(e.target.value)
                                : setTanggalPembayaran(e.target.value)
                            }
                            className="w-full rounded-xl bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-amber-300 focus:border-[#0071E3] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-amber-900 mb-1">
                            Alasan Koreksi (min. 5 karakter) *
                          </label>
                          <input
                            type="text"
                            required
                            value={alasanKoreksi}
                            onChange={(e) => setAlasanKoreksi(e.target.value)}
                            placeholder="Jelaskan alasan koreksi pembayaran"
                            className="w-full rounded-xl bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-amber-300 focus:border-[#0071E3] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Blok Denda Terpisah: Denda Ditetapkan vs Pembayaran Denda */}
              <div className="pt-2.5 border-t border-[#D2D2D7]/50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#1D1D1F]">
                    Denda Keterlambatan / Tambahan (Opsional)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                    {paidFineSoFar > 0 && (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-700">
                        Dibayar: {formatRupiah(paidFineSoFar)}
                      </span>
                    )}
                    {remainingFineDue > 0 && (
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-bold text-amber-800">
                        Piutang Denda: {formatRupiah(remainingFineDue)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                      Denda Ditetapkan (Rp — Non-Kas)
                    </label>
                    <input
                      type="number"
                      min={paidFineSoFar}
                      step={1}
                      disabled={isFinancialLocked}
                      value={denda}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "" || Number(val) >= 0) {
                          setDenda(val);
                        }
                      }}
                      placeholder="0 (kosongkan jika tidak ada denda)"
                      className="w-full rounded-xl bg-white px-3 py-2 text-[12.5px] font-semibold text-[#1D1D1F] disabled:opacity-60 border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                      Tanggal Penetapan Denda
                    </label>
                    <input
                      type="date"
                      disabled={isFinancialLocked}
                      value={tanggalDenda}
                      onChange={(e) => setTanggalDenda(e.target.value)}
                      className="w-full rounded-xl bg-white px-3 py-2 text-[12.5px] text-[#1D1D1F] disabled:opacity-60 border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                    />
                  </div>
                </div>

                {!isFinancialLocked && remainingFineDue > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5">
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="text-[10.5px] font-semibold text-emerald-800">
                          Pembayaran Denda Baru (Kas Masuk)
                        </label>
                        <button
                          type="button"
                          onClick={() => setBayarDenda(String(remainingFineDue))}
                          className="rounded-full bg-emerald-600 hover:bg-emerald-700 px-2 py-0.5 text-[9.5px] font-bold text-white cursor-pointer"
                        >
                          ✓ Lunasi ({formatRupiah(remainingFineDue)})
                        </button>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={remainingFineDue}
                        step={1}
                        value={bayarDenda}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "" || Number(val) >= 0) {
                            setBayarDenda(val);
                          }
                        }}
                        placeholder="0 (isi jika denda dibayar sekarang)"
                        className="w-full rounded-xl bg-white px-3 py-1.5 text-[12.5px] font-bold text-emerald-700 border border-emerald-300 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-semibold text-emerald-800 mb-1">
                        Tanggal Pembayaran Denda
                      </label>
                      <input
                        type="date"
                        value={tanggalPembayaranDenda}
                        onChange={(e) => setTanggalPembayaranDenda(e.target.value)}
                        className="w-full rounded-xl bg-white px-3 py-1.5 text-[12.5px] text-[#1D1D1F] border border-emerald-300 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4. STATUS SEWA & PEMBATALAN / REFUND */}
          <div className="space-y-3">
            <div>
              <label className="block text-[10.5px] font-bold uppercase tracking-widest text-[#86868B] mb-1.5">
                {initialRental ? "4. UPDATE STATUS SEWA" : "4. STATUS SEWA AWAL"}{" "}
                <span className="text-[#0071E3]">*</span>
              </label>
              <div
                className={`grid gap-2 ${
                  initialRental ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2"
                }`}
              >
                {(initialRental
                  ? ([
                      { id: "terjadwal", label: "Reservasi (Terjadwal)" },
                      { id: "sedang_disewa", label: "Sedang Disewa" },
                      { id: "selesai", label: "Selesai" },
                      { id: "dibatalkan", label: "Dibatalkan" },
                    ] as const)
                  : ([
                      { id: "terjadwal", label: "Reservasi (Terjadwal)" },
                      { id: "sedang_disewa", label: "Sedang Disewa" },
                    ] as const)
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusSewa(st.id)}
                    className={`rounded-xl py-2.5 px-3 text-[12px] font-semibold transition-all cursor-pointer ${
                      statusSewa === st.id
                        ? st.id === "dibatalkan"
                          ? "bg-red-600 text-white shadow-xs"
                          : "bg-[#0071E3] text-white shadow-xs"
                        : "bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF]"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {initialRental && statusSewa === "selesai" && sisaBayar > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[12px] text-amber-800">
                  <span>
                    Masih ada sisa pembayaran{" "}
                    <strong>{formatRupiah(sisaBayar)}</strong>. Tandai lunas
                    jika uang sudah diterima penuh.
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectPaymentStatus("lunas")}
                    className="shrink-0 rounded-full bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1 text-[11px] font-bold text-white shadow-2xs transition-colors cursor-pointer"
                  >
                    ✓ Tandai Lunas
                  </button>
                </div>
              )}

              {/* Panel Pembatalan Baru (terjadwal -> dibatalkan) */}
              {isTransitioningToCancel && (
                <div className="mt-2.5 rounded-2xl bg-red-50 border border-red-200 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                      Aturan Pembatalan (Potongan 25% dari Total Harga)
                    </span>
                    <span className="rounded-full bg-red-100 border border-red-200 px-2.5 py-0.5 text-[10.5px] font-bold text-red-700">
                      Target 25%: {formatRupiah(cancelBreakdown.cancelFeeTarget)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11.5px]">
                    <div className="rounded-xl bg-white border border-red-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-[#86868B]">
                        Uang Sewa Diterima (DP)
                      </p>
                      <p className="font-bold text-[#1D1D1F]">
                        {formatRupiah(cancelBreakdown.paidAmount)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-emerald-700">
                        Potongan 25% (Non-Kas)
                      </p>
                      <p className="font-bold text-emerald-700">
                        {formatRupiah(cancelBreakdown.retainedFee)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-amber-800">
                        Hak Refund Penyewa
                      </p>
                      <p className="font-bold text-amber-800">
                        {formatRupiah(cancelBreakdown.refundAmount)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10.5px] font-semibold text-red-800 mb-1">
                        Tanggal Pembatalan
                      </label>
                      <input
                        type="date"
                        value={tanggalBatal}
                        onChange={(e) => {
                          setTanggalBatal(e.target.value);
                          if (!refundSudahDibayar) {
                            setTanggalRefund(e.target.value);
                          }
                        }}
                        className="w-full rounded-xl bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-red-200 focus:border-red-500 focus:outline-none"
                      />
                    </div>

                    {cancelBreakdown.refundAmount > 0 && (
                      <div className="space-y-2">
                        <label className="flex items-start gap-2 text-[11.5px] font-semibold text-red-900 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={refundSudahDibayar}
                            onChange={(e) => setRefundSudahDibayar(e.target.checked)}
                            className="mt-0.5 rounded border-red-300 text-red-600 focus:ring-red-500"
                          />
                          <span>
                            Refund ({formatRupiah(cancelBreakdown.refundAmount)}) sudah
                            ditransfer ke penyewa
                          </span>
                        </label>
                        {refundSudahDibayar && (
                          <div>
                            <label className="block text-[10px] font-semibold text-red-800 mb-1">
                              Tanggal Refund Aktual
                            </label>
                            <input
                              type="date"
                              value={tanggalRefund}
                              onChange={(e) => setTanggalRefund(e.target.value)}
                              className="w-full rounded-xl bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-red-200 focus:border-red-500 focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="text-[10.5px] leading-relaxed text-red-700">
                    Jika refund belum ditransfer sekarang, biarkan tidak dicentang-sistem
                    akan mencatatnya sebagai kewajiban refund yang bisa Anda catat kapan
                    saja setelah transfer dilakukan.
                  </p>
                </div>
              )}

              {/* Panel Pencatatan Refund Pasca-Pembatalan (Sudah Dibatalkan) */}
              {isAlreadyCancelled && statusSewa === "dibatalkan" && (
                <div className="mt-2.5 rounded-2xl bg-red-50 border border-red-200 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                      Status Pembatalan &amp; Pengembalian Dana (Refund)
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                        cancelRefundStatus.sisaRefund === 0
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {cancelRefundStatus.sisaRefund === 0
                        ? "✓ Refund Selesai"
                        : `Sisa Refund: ${formatRupiah(cancelRefundStatus.sisaRefund)}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11.5px]">
                    <div className="rounded-xl bg-white border border-red-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-[#86868B]">
                        Hak Refund Total
                      </p>
                      <p className="font-bold text-[#1D1D1F]">
                        {formatRupiah(cancelRefundStatus.hakRefund)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-emerald-700">
                        Sudah Direfund
                      </p>
                      <p className="font-bold text-emerald-700">
                        {formatRupiah(cancelRefundStatus.sudahDirefund)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase text-amber-800">
                        Belum Ditransfer
                      </p>
                      <p className="font-bold text-amber-800">
                        {formatRupiah(cancelRefundStatus.sisaRefund)}
                      </p>
                    </div>
                  </div>

                  {cancelRefundStatus.sisaRefund > 0 && (
                    <div className="rounded-xl bg-white border border-amber-200 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#1D1D1F]">
                          Catat Transfer Refund Aktual
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setNominalRefund(String(cancelRefundStatus.sisaRefund))
                          }
                          className="rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-3 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                        >
                          Isi Penuh ({formatRupiah(cancelRefundStatus.sisaRefund)})
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-[#6E6E73] mb-1">
                            Nominal Refund Ditransfer (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={cancelRefundStatus.sisaRefund}
                            step={1}
                            value={nominalRefund}
                            onChange={(e) => setNominalRefund(e.target.value)}
                            placeholder="0 (kosongkan jika hanya ubah catatan/bukti)"
                            className="w-full rounded-xl bg-[#F5F5F7] px-3 py-1.5 text-[12.5px] font-bold text-red-700 border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-[#6E6E73] mb-1">
                            Tanggal Refund Aktual
                          </label>
                          <input
                            type="date"
                            value={tanggalRefund}
                            onChange={(e) => setTanggalRefund(e.target.value)}
                            className="w-full rounded-xl bg-[#F5F5F7] px-3 py-1.5 text-[12.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={catatanPembayaran}
                        onChange={(e) => setCatatanPembayaran(e.target.value)}
                        placeholder="Catatan transfer refund (mis. Transfer BCA ke penyewa)"
                        className="w-full rounded-xl bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[10.5px] font-bold uppercase tracking-widest text-[#86868B] mb-1.5">
                5. CATATAN
              </label>
              <textarea
                rows={2}
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Kondisi mulus 100%, battery health 100%, include pouch original & kabel type C."
                className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-2.5 text-[12.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
              />
            </div>

            <ProofUploadField
              bucket="rental-proofs"
              label="6. BUKTI PEMBAYARAN / REFUND (TRANSFER / DP / PELUNASAN)"
              helperText="Unggah bukti transfer DP, pelunasan, denda, atau bukti refund"
              existingProofs={existingProofs}
              onRemoveExisting={(path) =>
                setExistingProofs((prev) => prev.filter((p) => p.path !== path))
              }
              pendingFiles={pendingProofs}
              onAddFiles={(newFiles) =>
                setPendingProofs((prev) => [...prev, ...newFiles])
              }
              onRemovePending={(id) => {
                setPendingProofs((prev) => {
                  const target = prev.find((f) => f.id === id);
                  if (target) URL.revokeObjectURL(target.previewUrl);
                  return prev.filter((f) => f.id !== id);
                });
              }}
              disabled={saving}
            />

            {/* 7. RIWAYAT PEMBAYARAN (READ-ONLY TIMELINE) */}
            {initialRental && (
              <div className="rounded-2xl bg-[#F5F5F7] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10.5px] font-bold uppercase tracking-widest text-[#86868B]">
                    7. RIWAYAT PEMBAYARAN &amp; PERUBAHAN FINANSIAL
                  </p>
                  <span className="text-[10.5px] font-semibold text-[#6E6E73]">
                    {paymentHistory.length} event
                  </span>
                </div>

                {paymentHistory.length === 0 ? (
                  <p className="text-[11.5px] text-[#86868B]">
                    Belum ada event riwayat pembayaran tercatat pada transaksi ini.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar pr-1">
                    {[...paymentHistory].reverse().map((ev) => {
                      const badgeCls =
                        ev.tipe === "koreksi_dp"
                          ? "bg-amber-100 text-amber-800"
                          : ev.arah === "masuk"
                          ? "bg-emerald-100 text-emerald-700"
                          : ev.arah === "keluar"
                          ? "bg-red-100 text-red-700"
                          : "bg-slate-200 text-slate-700";
                      const amountStr =
                        ev.tipe === "koreksi_dp"
                          ? `-${formatRupiah(Math.abs(ev.nominal))}`
                          : ev.arah === "masuk"
                          ? `+${formatRupiah(ev.nominal)}`
                          : ev.arah === "keluar"
                          ? `-${formatRupiah(ev.nominal)}`
                          : ev.selisih !== undefined
                          ? `${ev.selisih >= 0 ? "+" : "-"}${formatRupiah(
                              Math.abs(ev.selisih)
                            )} (Total ${formatRupiah(ev.nominal)})`
                          : formatRupiah(ev.nominal);

                      return (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-[#D2D2D7]/50 px-3 py-2 text-[11.5px]"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase ${badgeCls}`}
                              >
                                {ev.tipe.replace(/_/g, " ")}
                              </span>
                              <span className="text-[11px] font-semibold text-[#6E6E73]">
                                {formatShortDateId(ev.tanggal)}
                              </span>
                            </div>
                            {ev.catatan && (
                              <p className="text-[11px] text-[#6E6E73] mt-0.5 truncate">
                                {ev.catatan}
                              </p>
                            )}
                          </div>
                          <span className="font-bold text-[#1D1D1F] shrink-0">
                            {amountStr}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* FIXED FOOTER */}
        <div className="shrink-0 px-6 sm:px-8 py-4 bg-white border-t border-[#F5F5F7] flex items-center justify-end gap-3 z-10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#F5F5F7] hover:bg-[#E5E5EA] px-5 py-2.5 text-[12.5px] font-semibold text-[#1D1D1F] transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 px-6 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
          >
            <CheckIcon className="h-3.5 w-3.5" />
            <span>
              {saving
                ? "Menyimpan..."
                : initialRental
                ? "Perbarui Transaksi"
                : "Simpan Transaksi"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}

// ======================================================
// 4. MODAL INPUT / EDIT PENGELUARAN BARU (Image 9)
// ======================================================
interface ExpenseModalProps {
  open: boolean;
  initialExpense: ExpenseRecord | null;
  branches: Branch[];
  onClose: () => void;
  onSaved: () => void;
}

const EXPENSE_CATEGORIES = [
  { id: "Sparepart & Reparasi", icon: <WrenchIcon className="h-4.5 w-4.5" /> },
  {
    id: "Aksesoris & Packaging",
    icon: <PackageIcon className="h-4.5 w-4.5" />,
  },
  { id: "Utilitas & Internet", icon: <WifiIcon className="h-4.5 w-4.5" /> },
  { id: "Konsumsi & Rutin", icon: <CoffeeIcon className="h-4.5 w-4.5" /> },
];

export function ExpenseModal(props: ExpenseModalProps) {
  if (!props.open) return null;
  return (
    <ExpenseModalInner
      key={props.initialExpense?.id || "new-expense"}
      {...props}
    />
  );
}

function ExpenseModalInner({
  initialExpense,
  branches,
  onClose,
  onSaved,
}: ExpenseModalProps) {
  const [initExpense] = useState(() => {
    if (initialExpense) {
      const rawKet = initialExpense.keterangan || "";
      const match = rawKet.match(/^\[(.*?)\]\s*(.*)$/);
      return {
        tanggal: initialExpense.tanggal,
        branchId: initialExpense.branch_id,
        kategori: match ? match[1] : "Sparepart & Reparasi",
        deskripsi: match ? match[2] : rawKet,
        nominal: String(initialExpense.nominal),
      };
    }
    const activeExpBranches = branches.filter((b) => !isBranchArchived(b));
    return {
      tanggal: new Date().toISOString().slice(0, 10),
      branchId: activeExpBranches[0]?.id || branches[0]?.id || "",
      kategori: "Sparepart & Reparasi",
      deskripsi: "",
      nominal: "",
    };
  });

  const [tanggal, setTanggal] = useState(initExpense.tanggal);
  const [branchId, setBranchId] = useState(initExpense.branchId);
  const [kategori, setKategori] = useState(initExpense.kategori);
  const [deskripsi, setDeskripsi] = useState(initExpense.deskripsi);
  const [nominal, setNominal] = useState(initExpense.nominal);
  const [existingProofs, setExistingProofs] = useState<ProofAttachment[]>(() =>
    normalizeProofAttachments(
      initialExpense?.bukti_pengeluaran,
      "expense-proofs"
    )
  );
  const [pendingProofs, setPendingProofs] = useState<PendingProofFile[]>([]);
  const pendingProofsRef = useRef<PendingProofFile[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    pendingProofsRef.current = pendingProofs;
  }, [pendingProofs]);

  useEffect(() => {
    return () => {
      pendingProofsRef.current.forEach((pf) => {
        URL.revokeObjectURL(pf.previewUrl);
      });
    };
  }, []);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numNominal = Number(nominal);
    if (!branchId || !tanggal || !Number.isFinite(numNominal) || numNominal <= 0) {
      setError("Cabang, tanggal, dan nominal (> 0) wajib diisi.");
      return;
    }

    const combinedKeterangan = deskripsi.trim()
      ? `[${kategori}] ${deskripsi.trim()}`
      : `[${kategori}] Pengeluaran Operasional`;

    setSaving(true);
    setError(null);

    let newlyUploadedProofs: ProofAttachment[] = [];

    try {
      // 1. Upload gambar bukti pengeluaran baru ke bucket private expense-proofs
      if (pendingProofs.length > 0) {
        try {
          newlyUploadedProofs = await uploadPendingProofFilesWithRollback(
            "expense-proofs",
            pendingProofs
          );
        } catch (uploadErr) {
          setError(
            uploadErr instanceof Error
              ? uploadErr.message
              : "Gagal mengunggah gambar bukti pengeluaran."
          );
          return;
        }
      }

      const finalProofs: ProofAttachment[] = [
        ...existingProofs,
        ...newlyUploadedProofs,
      ];

      const url = initialExpense
        ? `/api/expenses/${initialExpense.id}`
        : "/api/expenses";
      const method = initialExpense ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch_id: branchId,
          tanggal,
          nominal: numNominal,
          keterangan: combinedKeterangan,
          bukti_pengeluaran: finalProofs,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        if (newlyUploadedProofs.length > 0) {
          await rollbackUploadedProofFiles(
            "expense-proofs",
            newlyUploadedProofs.map((p) => p.path)
          );
        }
        setError(json.message || "Gagal menyimpan data pengeluaran.");
        return;
      }

      onSaved();
      onClose();
    } catch {
      if (newlyUploadedProofs.length > 0) {
        await rollbackUploadedProofFiles(
          "expense-proofs",
          newlyUploadedProofs.map((p) => p.path)
        );
      }
      setError("Terjadi kesalahan jaringan saat menyimpan pengeluaran.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-5 overflow-hidden">
      <form
        onSubmit={handleFormSubmit}
        className="relative w-full max-w-xl max-h-[88vh] flex flex-col rounded-[28px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.18)] border border-[#D2D2D7]/70 overflow-hidden"
      >
        {/* FIXED HEADER */}
        <div className="shrink-0 px-6 sm:px-8 pt-5 sm:pt-6 pb-4 bg-white border-b border-[#F5F5F7] flex items-start justify-between gap-4 z-10">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
              <ReceiptIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-[#1D1D1F]">
                  {initialExpense
                    ? "Edit Pengeluaran Operasional"
                    : "Input Pengeluaran Baru"}
                </h2>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="shrink-0 flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-6 sm:px-8 py-5 space-y-5">
          {error && (
            <div className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-red-700">
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-widest text-[#86868B] mb-3">
              01 • DETAIL TRANSAKSI CABANG
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Tanggal Transaksi <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={tanggal}
                  onChange={(e) => setTanggal(e.target.value)}
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] font-medium text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Cabang <span className="text-[#0071E3]">*</span>
                </label>
                <AdminDropdown
                  variant="field"
                  value={branchId}
                  onChange={(val) => setBranchId(val)}
                  placeholder="Pilih Cabang..."
                  icon={<StoreIcon className="h-4 w-4" />}
                  options={branches
                    .filter(
                      (b) =>
                        !isBranchArchived(b) ||
                        b.id === initialExpense?.branch_id
                    )
                    .map((b) => ({
                      value: b.id,
                      label: `${getBranchDisplayName(b)} (${b.kota})${
                        isBranchArchived(b) ? " [Arsip]" : ""
                      }`,
                    }))}
                />
              </div>
            </div>
          </div>

          {/* Kategori Beban Operasional */}
          <div>
            <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-2">
              Kategori Beban Operasional{" "}
              <span className="text-[#0071E3]">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {EXPENSE_CATEGORIES.map((cat) => {
                const active = kategori === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setKategori(cat.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl p-3 text-center transition-all border cursor-pointer ${
                      active
                        ? "border-[#0071E3] bg-[#E8F2FF] text-[#0071E3] font-bold shadow-2xs"
                        : "border-transparent bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8F2FF]/50"
                    }`}
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F2FF] text-[#0071E3]">
                      {cat.icon}
                    </span>
                    <span className="text-[11px] leading-tight">{cat.id}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 02 Nominal & Deskripsi */}
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-widest text-[#86868B] mb-3">
              02 • NOMINAL &amp; KETERANGAN PENGELUARAN
            </p>

            <div className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                  Deskripsi Pengeluaran{" "}
                  <span className="text-[#0071E3]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={deskripsi}
                  onChange={(e) => setDeskripsi(e.target.value)}
                  placeholder="Contoh: Restock 50x Tempered Glass 9H & Box Pengiriman Unit"
                  className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-semibold text-[#1D1D1F]">
                    Nominal Pengeluaran (IDR){" "}
                    <span className="text-[#0071E3]">*</span>
                  </label>
                  <span className="text-[10.5px] font-semibold text-red-600">
                    ● Mengurangi Saldo Kas
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-[#1D1D1F]">
                    - Rp
                  </span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={nominal}
                    onChange={(e) => setNominal(e.target.value)}
                    placeholder="1250000"
                    className="w-full rounded-2xl bg-[#F5F5F7] pl-14 pr-4 py-3.5 text-[17px] font-bold text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:ring-3 focus:ring-[#0071E3]/10 focus:outline-none transition-all"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 03 Bukti Pengeluaran (Nota / Bon / Transfer) */}
          <ProofUploadField
            bucket="expense-proofs"
            label="03 • BUKTI PENGELUARAN (NOTA / BON / TRANSFER)"
            helperText="Lampirkan foto bon, struk, atau bukti transfer pengeluaran"
            existingProofs={existingProofs}
            onRemoveExisting={(path) =>
              setExistingProofs((prev) => prev.filter((p) => p.path !== path))
            }
            pendingFiles={pendingProofs}
            onAddFiles={(newFiles) =>
              setPendingProofs((prev) => [...prev, ...newFiles])
            }
            onRemovePending={(id) => {
              setPendingProofs((prev) => {
                const target = prev.find((f) => f.id === id);
                if (target) URL.revokeObjectURL(target.previewUrl);
                return prev.filter((f) => f.id !== id);
              });
            }}
            disabled={saving}
          />
        </div>

        {/* FIXED FOOTER */}
        <div className="shrink-0 px-6 sm:px-8 py-4 bg-white border-t border-[#F5F5F7] flex items-center justify-end gap-3 z-10">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-[#F5F5F7] hover:bg-[#E5E5EA] px-5 py-2.5 text-[12.5px] font-semibold text-[#1D1D1F] transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 px-6 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
            >
              <CheckIcon className="h-3.5 w-3.5" />
              <span>{saving ? "Menyimpan..." : "Simpan Pengeluaran"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ======================================================
// 5. MODAL DETAIL KATALOG PERANGKAT (READ-ONLY / VIEW ONLY)
// ======================================================
interface IphoneCatalogDetailModalProps {
  open: boolean;
  unit: IphoneUnit | null;
  variants: PriceVariant[];
  onClose: () => void;
}

export function IphoneCatalogDetailModal({
  open,
  unit,
  variants,
  onClose,
}: IphoneCatalogDetailModalProps) {
  if (!open || !unit) return null;

  const unitVariants = variants.filter(
    (v) => v.iphone_id === unit.id && v.is_active
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-5 overflow-hidden">
      <div className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-[28px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.18)] border border-[#D2D2D7]/70 overflow-hidden">
        {/* FIXED HEADER */}
        <div className="shrink-0 px-6 sm:px-8 pt-5 sm:pt-6 pb-4 bg-white border-b border-[#F5F5F7] flex items-start justify-between gap-4 z-10">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
              <EyeIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-[#1D1D1F]">
                  Detail Unit Katalog
                </h2>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="shrink-0 flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* SCROLLABLE BODY (PURE READ-ONLY) */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-6 sm:px-8 py-5 space-y-6">
          {/* Top Product Hero Preview */}
          <div className="rounded-3xl bg-[#F5F5F7] p-5 flex flex-col sm:flex-row items-center gap-6 border border-[#D2D2D7]/50">
            <div
              className={`h-44 w-44 shrink-0 overflow-hidden rounded-2xl p-0 flex items-center justify-center border border-[#D2D2D7]/60 shadow-2xs ${
                unit.image_url ? "catalog-photo-stage" : "bg-white"
              }`}
            >
              <IphoneVisual
                model={unit.tipe || unit.nama_unit}
                colorName={unit.warna}
                colorHex={unit.color_hex || getColorHex(unit.warna)}
                imageUrl={unit.image_url}
                variant="detail"
                className="h-full w-full"
              />
            </div>

            <div className="flex-1 space-y-3 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold shadow-2xs border ${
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
                    ? "Tersedia Hari Ini"
                    : unit.status === "perawatan"
                    ? "Perawatan"
                    : "Nonaktif"}
                </span>
                {unit.highlight_badge && (
                  <span className="rounded-full bg-[#0071E3] px-3 py-1 text-[10.5px] font-bold text-white">
                    {unit.highlight_badge}
                  </span>
                )}
              </div>

              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-[#1D1D1F]">
                  {unit.nama_unit}
                </h3>
                <p className="inline-flex items-center gap-1.5 text-[12.5px] text-[#6E6E73] mt-1">
                  <MapPinIcon className="h-3.5 w-3.5 text-[#0071E3]" />
                  <span>
                    {unit.branches?.nama_cabang || "Cabang Resmi"} (
                    {unit.branches?.kota || "Aceh"})
                  </span>
                </p>
              </div>

              {unit.deskripsi && (
                <p className="text-[12.5px] leading-relaxed text-[#6E6E73]">
                  {unit.deskripsi}
                </p>
              )}
            </div>
          </div>

          {/* Technical Specifications Grid */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#0071E3] mb-3">
              SPESIFIKASI PERANGKAT
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                <p className="text-[10px] font-bold uppercase text-[#86868B]">
                  MODEL / TIPE
                </p>
                <p className="mt-1 text-[13.5px] font-bold text-[#1D1D1F]">
                  {unit.tipe}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                <p className="text-[10px] font-bold uppercase text-[#86868B]">
                  KAPASITAS
                </p>
                <p className="mt-1 text-[13.5px] font-bold text-[#1D1D1F]">
                  {unit.storage}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                <p className="text-[10px] font-bold uppercase text-[#86868B]">
                  WARNA UNIT
                </p>
                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                    style={{
                      backgroundColor:
                        unit.color_hex || getColorHex(unit.warna),
                    }}
                  />
                  <p className="text-[13.5px] font-bold text-[#1D1D1F] truncate">
                    {unit.warna}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                <p className="text-[10px] font-bold uppercase text-[#86868B]">
                  BATTERY HEALTH
                </p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#1D1D1F]">
                  <BatteryIcon className="h-4 w-4 text-[#0071E3]" />
                  <span>{unit.battery_health}</span>
                </p>
              </div>
            </div>
          </div>

          {/* Price Variants Read-Only List */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#0071E3] mb-3">
              HARGA SEWA ({unitVariants.length} PAKET)
            </p>
            {unitVariants.length === 0 ? (
              <div className="rounded-2xl bg-[#F5F5F7] p-4 text-center text-[12.5px] text-[#86868B]">
                Belum ada paket varian harga yang diatur untuk unit ini.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {unitVariants.map((v) => {
                  const hasPromo = isPromoValid(v);
                  const effectivePrice = getEffectivePrice(v);
                  const hasExpiredOrUpcomingPromo =
                    Boolean(v.harga_promo && Number(v.harga_promo) > 0) &&
                    !hasPromo;
                  const resolvedBadge = hasExpiredOrUpcomingPromo
                    ? ""
                    : v.badge?.trim() ||
                      (hasPromo
                        ? `Diskon ${Math.round(((v.harga - effectivePrice) / v.harga) * 100)}%`
                        : "");
                  return (
                    <div
                      key={v.id}
                      className="rounded-2xl bg-[#F5F5F7] p-4 border border-[#D2D2D7]/50 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-bold text-[#1D1D1F]">
                            {v.nama_varian}
                          </span>
                          {resolvedBadge && (
                            <span className="rounded-full bg-[#0071E3] px-2.5 py-0.5 text-[9.5px] font-bold text-white">
                              {resolvedBadge}
                            </span>
                          )}
                        </div>
                        {!hasExpiredOrUpcomingPromo && v.promo_description && (
                          <p className="text-[11px] text-[#6E6E73] mt-0.5">
                            {v.promo_description}
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        {hasPromo && (
                          <p className="text-[11px] line-through text-[#86868B]">
                            {formatRupiah(v.harga)}
                          </p>
                        )}
                        <p className="text-[15px] font-bold text-[#0071E3]">
                          {formatRupiah(effectivePrice)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* FIXED FOOTER */}
        <div className="shrink-0 px-6 sm:px-8 py-4 bg-white border-t border-[#F5F5F7] flex items-center justify-between gap-3 z-10">
          <span className="text-[11.5px] text-[#86868B]">
            Untuk mengubah spesifikasi atau harga, gunakan menu{" "}
            <strong className="text-[#1D1D1F]">Cabang &amp; Unit</strong>.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-6 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
