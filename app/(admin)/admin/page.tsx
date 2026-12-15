"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IphoneVisual } from "@/components/public/IphoneVisual";
import { AdminDropdown } from "@/components/ui/AdminDropdown";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { createClient } from "@/lib/supabase/client";
import { playChatNotificationSound } from "@/lib/chat-sound";
import {
  ConfirmActionModal,
  NotificationPopup,
} from "@/components/ui/ConfirmModal";
import {
  AlertTriangleIcon,
  BatteryIcon,
  CalendarIcon,
  CameraIcon,
  ChatBubbleIcon,
  CheckCircleIcon,
  ClipboardListIcon,
  ClockIcon,
  EditIcon,
  FileSpreadsheetIcon,
  FilterIcon,
  GoogleMapsIcon,
  KeyIcon,
  MapPinIcon,
  PlusIcon,
  ReceiptIcon,
  RefreshCwIcon,
  SmartphoneIcon,
  StoreIcon,
  TrashIcon,
  TrendingUpIcon,
  WalletIcon,
  WhatsAppIcon,
} from "@/components/ui/Icons";
import { useClientTodayKey } from "@/lib/use-client-clock";
import {
  buildWhatsAppUrl,
  enrichBranchWithUnits,
  enrichIphoneUnit,
  formatRupiah,
  getBranchDisplayName,
  getCatalogGroupKey,
  getColorHex,
  getDisplayOrderRank,
  isBranchArchived,
} from "@/lib/public-data";
import {
  AdminProfile,
  Branch,
  CustomerRecord,
  ExpenseRecord,
  extractRentalFine,
  formatShortDateId,
  formatTimeShort,
  getInitials,
  getPaidFineAmount,
  getRemainingCancelRefund,
  getRentalCancellationBreakdown,
  getRentalRecognizedIncome,
  getRentalRemainingInfo,
  IphoneUnit,
  normalizeProofAttachments,
  PriceVariant,
  ProofAttachment,
  RentalTransaction,
} from "@/lib/admin-types";
import { ProofGalleryModal } from "@/components/admin/ProofUploadField";
import {
  BranchModal,
  ExpenseModal,
  IphoneCatalogDetailModal,
  IphoneUnitModal,
  RentalModal,
} from "@/components/admin/AdminModals";
import {
  AdminKatalogTab,
  AdminKeuanganTab,
  AdminLiveChatTab,
  AdminProfilTab,
} from "@/components/admin/AdminTabsSecondary";
import { AdminMonthlyStatsSection } from "@/components/admin/AdminMonthlyStatsSection";
import { exportTransactionsToExcel } from "@/lib/excel-export";
import { broadcastCatalogUpdate } from "@/lib/use-catalog-realtime";

type AdminTabId =
  | "dashboard"
  | "cabang-unit"
  | "katalog"
  | "transaksi"
  | "keuangan"
  | "live-chat"
  | "profil";

const VALID_ADMIN_TABS: AdminTabId[] = [
  "dashboard",
  "cabang-unit",
  "katalog",
  "transaksi",
  "keuangan",
  "live-chat",
  "profil",
];

function isValidAdminTab(value: string | null): value is AdminTabId {
  return Boolean(value && VALID_ADMIN_TABS.includes(value as AdminTabId));
}

function AdminConsoleContent() {
  const searchParams = useSearchParams();

  // Auth States
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Navigation & UI States (persist activeTab across page refresh via URL ?tab= + sessionStorage)
  const [activeTab, setActiveTabState] = useState<AdminTabId>(() => {
    const paramTab = searchParams.get("tab");
    if (isValidAdminTab(paramTab)) return paramTab;
    return "dashboard";
  });

  const setActiveTab = useCallback((nextTab: AdminTabId) => {
    setActiveTabState(nextTab);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("sewa-iphone-admin-tab", nextTab);
      } catch {
        // Ignore storage error
      }
      const url = new URL(window.location.href);
      if (nextTab === "dashboard") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", nextTab);
      }
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (isValidAdminTab(paramTab)) {
      const timer = setTimeout(() => {
        setActiveTabState((prev) => (prev === paramTab ? prev : paramTab));
      }, 0);
      return () => clearTimeout(timer);
    }
    try {
      const saved = sessionStorage.getItem("sewa-iphone-admin-tab");
      if (isValidAdminTab(saved) && saved !== "dashboard") {
        const timer = setTimeout(() => {
          setActiveTabState(saved);
          const url = new URL(window.location.href);
          url.searchParams.set("tab", saved);
          window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
        }, 0);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignore
    }
  }, [searchParams]);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Core Database States
  const [loadingData, setLoadingData] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [iphones, setIphones] = useState<IphoneUnit[]>([]);
  const [priceVariants, setPriceVariants] = useState<PriceVariant[]>([]);
  const [rentals, setRentals] = useState<RentalTransaction[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);

  // Cabang & Unit Tab States
  const [selectedHubBranchId, setSelectedHubBranchId] = useState<string>("all");
  const [unitStatusFilter, setUnitStatusFilter] = useState<string>("all");
  const [unitSearch, setUnitSearch] = useState<string>("");
  const [unitPage, setUnitPage] = useState<number>(1);
  const [unitPageSize, setUnitPageSize] = useState<string>("10");
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);

  // Transaksi Tab States
  const [txBranchFilter, setTxBranchFilter] = useState<string>("all");
  const [txStatusFilter, setTxStatusFilter] = useState<string>("all");
  const [txSearch, setTxSearch] = useState<string>("");
  const [txPage, setTxPage] = useState<number>(1);
  const [txPageSize, setTxPageSize] = useState<string>("10");
  const [timelineStartOffset, setTimelineStartOffset] = useState<number>(0);

  // Modal States
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<IphoneUnit | null>(null);
  const [cloningUnit, setCloningUnit] = useState<IphoneUnit | null>(null);
  const [viewingCatalogUnit, setViewingCatalogUnit] =
    useState<IphoneUnit | null>(null);
  const [viewingRentalProofs, setViewingRentalProofs] = useState<{
    title: string;
    subtitle: string;
    proofs: ProofAttachment[];
  } | null>(null);

  const [rentalModalOpen, setRentalModalOpen] = useState(false);
  const [editingRental, setEditingRental] = useState<RentalTransaction | null>(
    null
  );
  const [rentalChatConvId, setRentalChatConvId] = useState<string | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(
    null
  );

  // Unified Action Confirmation Modal State
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    description: React.ReactNode;
    confirmText: string;
    variant: "primary" | "warning" | "danger" | "logout";
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  async function runConfirmedAction() {
    if (!confirmDialog) return;
    setConfirmLoading(true);
    try {
      await confirmDialog.onConfirm();
    } finally {
      setConfirmLoading(false);
      setConfirmDialog(null);
    }
  }

  function showToast(msg: string) {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }

  // 1. Check Admin Auth Session
  const checkAdminSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setAdmin(json.data);
        } else {
          setAdmin(null);
        }
      } else {
        setAdmin(null);
      }
    } catch {
      setAdmin(null);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void checkAdminSession();
    }, 0);
    return () => clearTimeout(timer);
  }, [checkAdminSession]);

  // 2. Load All Admin Database Entities
  const fetchAllAdminData = useCallback(async () => {
    if (!admin) return;
    setLoadingData(true);
    try {
      const [
        branchesRes,
        iphonesRes,
        variantsRes,
        rentalsRes,
        expensesRes,
        customersRes,
      ] = await Promise.all([
        fetch("/api/branches?include_archived=1", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/iphones", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/price-variants", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/rentals", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/expenses", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
        fetch("/api/customers", { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : null
        ),
      ]);

      const rawBranches: Branch[] = Array.isArray(branchesRes?.data)
        ? branchesRes.data
        : [];
      const rawIphones: IphoneUnit[] = Array.isArray(iphonesRes?.data)
        ? iphonesRes.data
        : [];
      const rawVariants: PriceVariant[] = Array.isArray(variantsRes?.data)
        ? variantsRes.data
        : [];
      const rawRentals: RentalTransaction[] = Array.isArray(rentalsRes?.data)
        ? rentalsRes.data
        : [];
      const rawExpenses: ExpenseRecord[] = Array.isArray(expensesRes?.data)
        ? expensesRes.data
        : [];
      const rawCustomers: CustomerRecord[] = Array.isArray(customersRes?.data)
        ? customersRes.data
        : [];

      const enrichedIphones = rawIphones.map((u) =>
        enrichIphoneUnit(u, rawVariants)
      );
      const enrichedBranches = rawBranches.map((b) =>
        enrichBranchWithUnits(b, enrichedIphones)
      );

      setBranches(enrichedBranches);
      setIphones(enrichedIphones);
      setPriceVariants(rawVariants);
      setRentals(rawRentals);
      setExpenses(rawExpenses);
      setCustomers(rawCustomers);

      if (
        selectedHubBranchId === "all" &&
        enrichedBranches.length > 0
      ) {
        const firstActive =
          enrichedBranches.find((b) => !isBranchArchived(b)) ||
          enrichedBranches[0];
        setSelectedHubBranchId(firstActive.id);
      }
    } catch (err) {
      console.error("Failed to fetch admin console data:", err);
    } finally {
      setLoadingData(false);
    }
  }, [admin, selectedHubBranchId]);

  useEffect(() => {
    if (!admin) return;
    const timer = setTimeout(() => {
      void fetchAllAdminData();
    }, 0);
    return () => clearTimeout(timer);
  }, [admin, fetchAllAdminData]);

  // Global Unread Chat Watcher & Sound/Toast Notification across all Admin Tabs
  useEffect(() => {
    if (!admin) return;
    const supabase = createClient();
    let mounted = true;

    async function syncUnreadCount() {
      try {
        const { data } = await supabase
          .from("chat_messages")
          .select("conversation_id")
          .eq("sender_type", "visitor")
          .eq("is_read", false);
        if (!mounted || !Array.isArray(data)) return;
        const distinctConvs = new Set(
          data.map((r) => r.conversation_id).filter(Boolean)
        );
        setUnreadChatCount(distinctConvs.size);
      } catch {
        // Ignore
      }
    }

    syncUnreadCount();

    const channel = supabase
      .channel("admin-global-unread-chat")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
        },
        (payload) => {
          const nextRow = payload.new as {
            sender_type?: string;
            is_read?: boolean;
          } | null;
          if (nextRow?.sender_type === "visitor") {
            syncUnreadCount();
            if (activeTab !== "live-chat") {
              playChatNotificationSound();
              showToast("Pesan baru masuk di Live Chat pengunjung.");
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_messages",
        },
        () => {
          syncUnreadCount();
        }
      )
      .subscribe();

    const interval = setInterval(syncUnreadCount, 8000);

    return () => {
      mounted = false;
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [admin, activeTab]);

  // Handle Admin Login
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    setLoggingIn(true);
    setLoginError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setLoginError(json.message || "Email atau password admin tidak valid.");
        return;
      }
      // Login ulang selalu masuk ke Dashboard sebagai halaman awal
      setActiveTab("dashboard");
      await checkAdminSession();
    } catch {
      setLoginError("Gagal menghubungi server autentikasi.");
    } finally {
      setLoggingIn(false);
    }
  }

  // Handle Admin Logout (with Confirmation Modal)
  function handleLogout() {
    setConfirmDialog({
      title: "Konfirmasi Keluar Sesi Admin",
      description:
        "Apakah Anda yakin ingin keluar (logout) dari sesi Admin Portal Sewa iPhone?",
      confirmText: "Ya, Keluar Sesi",
      variant: "logout",
      onConfirm: async () => {
        try {
          await fetch("/api/auth/logout", { method: "POST" });
          setAdmin(null);
          setLoginPassword("");
          setActiveTab("dashboard");
          try {
            sessionStorage.removeItem("sewa-iphone-admin-tab");
          } catch {
            // Ignore
          }
          showToast("✓ Anda telah keluar dari sesi Admin.");
        } catch {
          showToast("⚠️ Gagal keluar dari sesi Admin.");
        }
      },
    });
  }

  // Delete / Archive Handlers (with Confirmation Modals)
  function handleRestoreBranch(branch: Branch) {
    const cleanName = getBranchDisplayName(branch);
    setConfirmDialog({
      title: "Pulihkan Cabang dari Arsip",
      description: `Aktifkan kembali cabang "${cleanName}" (${branch.kota})? Seluruh unit iPhone yang sebelumnya dinonaktifkan di cabang ini akan otomatis aktif kembali dan tampil di website publik.`,
      confirmText: "Ya, Pulihkan Cabang",
      variant: "primary",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/branches/${branch.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ archived: false }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            showToast(`⚠️ ${json.message || "Gagal memulihkan cabang."}`);
            return;
          }
          showToast(
            `✓ Cabang "${cleanName}" & seluruh unit di dalamnya berhasil diaktifkan kembali.`
          );
          broadcastCatalogUpdate("branch-restored");
          fetchAllAdminData();
        } catch {
          showToast("⚠️ Gagal memulihkan cabang.");
        }
      },
    });
  }

  function handleDeleteBranchPermanent(branch: Branch) {
    const cleanName = getBranchDisplayName(branch);
    const unitCount = iphones.filter((u) => u.branch_id === branch.id).length;
    const rentalCount = rentals.filter((r) => r.branch_id === branch.id).length;
    const expenseCount = expenses.filter(
      (e) => e.branch_id === branch.id
    ).length;

    setConfirmDialog({
      title: "Hapus Permanen Cabang & Seluruh Datanya?",
      description: (
        <div className="space-y-3">
          <p>
            Menghapus cabang{" "}
            <strong className="text-[#1D1D1F]">
              &ldquo;{cleanName}&rdquo; ({branch.kota})
            </strong>{" "}
            akan menghapus permanen seluruh data yang terhubung dengannya:{" "}
            <strong className="text-[#1D1D1F]">{unitCount} unit iPhone</strong>{" "}
            (beserta varian harganya),{" "}
            <strong className="text-[#1D1D1F]">
              {rentalCount} transaksi sewa
            </strong>
            , dan{" "}
            <strong className="text-[#1D1D1F]">
              {expenseCount} catatan pengeluaran
            </strong>
            .
          </p>
          <div className="flex items-start gap-2.5 rounded-2xl bg-red-500/12 border border-red-500/35 px-3.5 py-2.5 text-[12px] leading-snug text-red-600">
            <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <p className="font-semibold text-red-600">
              <span className="font-bold">
                Tindakan ini tidak dapat dibatalkan!
              </span>{" "}
              Jika hanya ingin menyembunyikan cabang tanpa menghapus riwayat,
              gunakan tombol <span className="underline">Arsipkan</span>.
            </p>
          </div>
        </div>
      ),
      confirmText: "Ya, Hapus Semuanya",
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/branches/${branch.id}`, {
            method: "DELETE",
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            showToast(`⚠️ ${json.message || "Gagal menghapus cabang."}`);
            return;
          }
          if (selectedHubBranchId === branch.id) {
            setSelectedHubBranchId("all");
          }
          showToast(
            `✓ Cabang "${cleanName}" beserta seluruh data terkait berhasil dihapus permanen.`
          );
          broadcastCatalogUpdate("branch-deleted");
          fetchAllAdminData();
        } catch {
          showToast("⚠️ Gagal menghapus cabang.");
        }
      },
    });
  }

  function handleArchiveBranch(branch: Branch) {
    const cleanName = getBranchDisplayName(branch);
    const unitCount = iphones.filter((u) => u.branch_id === branch.id).length;
    const activeRentalsCount = rentals.filter(
      (r) =>
        r.branch_id === branch.id &&
        (r.status_sewa === "terjadwal" || r.status_sewa === "sedang_disewa")
    ).length;

    setConfirmDialog({
      title: "Arsipkan Cabang Ini?",
      description: (
        <div className="space-y-3">
          <p>
            Anda akan mengarsipkan cabang{" "}
            <strong className="text-[#1D1D1F]">
              &ldquo;{cleanName}&rdquo; ({branch.kota})
            </strong>
            {unitCount > 0 ? (
              <>
                {" "}
                beserta{" "}
                <strong className="text-[#1D1D1F]">
                  {unitCount} unit iPhone
                </strong>{" "}
                di dalamnya.
              </>
            ) : (
              "."
            )}
          </p>

          {activeRentalsCount > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-amber-500/12 border border-amber-500/35 px-3.5 py-2.5 text-[12px] leading-snug text-amber-700">
              <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <p className="font-medium">
                Masih ada{" "}
                <strong className="font-bold">
                  {activeRentalsCount} transaksi berjalan / reservasi
                </strong>{" "}
                di cabang ini. Seluruhnya tetap berjalan normal dan masih bisa
                diedit hingga selesai.
              </p>
            </div>
          )}

          <div className="rounded-2xl bg-[#F5F5F7] border border-[#D2D2D7]/60 px-3.5 py-3 space-y-2 text-[12px] leading-snug">
            <div className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
              <span>
                Cabang &amp; seluruh unitnya{" "}
                <strong className="text-[#1D1D1F]">
                  disembunyikan dari website publik
                </strong>{" "}
                dan tidak dapat menerima transaksi baru.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
              <span>
                Seluruh{" "}
                <strong className="text-[#1D1D1F]">
                  riwayat transaksi &amp; laporan keuangan
                </strong>{" "}
                tetap tersimpan aman tanpa ada data yang hilang.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
              <span>
                Cabang masih bisa diedit dan{" "}
                <strong className="text-[#1D1D1F]">
                  dipulihkan kapan saja
                </strong>{" "}
                (unit di dalamnya akan otomatis aktif kembali).
              </span>
            </div>
          </div>
        </div>
      ),
      confirmText: "Ya, Arsipkan Cabang",
      variant: "warning",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/branches/${branch.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ archived: true }),
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            showToast(`⚠️ ${json.message || "Gagal mengarsipkan cabang."}`);
            return;
          }
          showToast(
            `✓ Cabang "${cleanName}" berhasil diarsipkan. Disembunyikan dari publik, riwayat & transaksi berjalan tetap aman.`
          );
          broadcastCatalogUpdate("branch-archived");
          fetchAllAdminData();
        } catch {
          showToast("⚠️ Gagal mengarsipkan cabang.");
        }
      },
    });
  }

  function handleDeleteUnit(unit: IphoneUnit) {
    setConfirmDialog({
      title: "Konfirmasi Hapus Unit iPhone",
      description: `Apakah Anda yakin ingin menghapus unit "${unit.nama_unit}" (${unit.storage} • ${unit.warna}) dari database?`,
      confirmText: "Ya, Hapus Unit",
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/iphones/${unit.id}`, {
            method: "DELETE",
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            // Jika unit punya riwayat transaksi selesai/dibatalkan (bukan aktif), tawarkan arsipkan/nonaktifkan langsung
            if (
              res.status === 409 &&
              json.has_rentals &&
              (!json.active_rentals || json.active_rentals === 0) &&
              unit.status !== "nonaktif"
            ) {
              setTimeout(() => {
                setConfirmDialog({
                  title: "Unit Memiliki Riwayat Transaksi",
                  description: `Unit "${unit.nama_unit}" (${unit.storage} • ${unit.warna}) pernah digunakan pada ${json.total_rentals || "beberapa"} riwayat transaksi sehingga tidak dapat dihapus permanen demi keutuhan laporan keuangan. Apakah Anda ingin menonaktifkan (mengarsipkan) unit ini agar hilang dari katalog publik?`,
                  confirmText: "Ya, Nonaktifkan (Arsipkan)",
                  variant: "primary",
                  onConfirm: async () => {
                    try {
                      const patchRes = await fetch(`/api/iphones/${unit.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "nonaktif" }),
                      });
                      const patchJson = await patchRes.json();
                      if (!patchRes.ok || !patchJson.success) {
                        showToast(
                          `⚠️ ${patchJson.message || "Gagal menonaktifkan unit."}`
                        );
                        return;
                      }
                      showToast(
                        "✓ Unit berhasil dinonaktifkan (diarsipkan) dan disembunyikan dari katalog publik."
                      );
                      broadcastCatalogUpdate("unit-archived");
                      fetchAllAdminData();
                    } catch {
                      showToast("⚠️ Gagal menonaktifkan unit.");
                    }
                  },
                });
              }, 50);
              return;
            }

            showToast(`⚠️ ${json.message || "Gagal menghapus unit iPhone."}`);
            return;
          }
          showToast("✓ Unit iPhone berhasil dihapus.");
          broadcastCatalogUpdate("unit-deleted");
          fetchAllAdminData();
        } catch {
          showToast("⚠️ Gagal menghapus unit iPhone.");
        }
      },
    });
  }

  function handleCancelRental(rental: RentalTransaction) {
    const cancelInfo = getRentalCancellationBreakdown(rental);
    const feeNote =
      cancelInfo.paidAmount > 0
        ? ` Potongan pembatalan 25% (${formatRupiah(
            cancelInfo.retainedFee
          )}) akan dicatat sebagai pendapatan potongan (non-kas), dan hak refund ${formatRupiah(
            cancelInfo.refundAmount
          )} akan masuk ke Kewajiban Refund Belum Bayar sampai Anda mencatat transfer refund aktualnya di detail transaksi.`
        : " Belum ada dana masuk (Rp 0), sehingga potongan dan hak refund Rp 0.";

    setConfirmDialog({
      title: "Konfirmasi Batalkan Reservasi Sewa",
      description: `Apakah Anda yakin ingin membatalkan reservasi sewa unit "${
        rental.iphones?.nama_unit || "iPhone"
      }" untuk pelanggan "${rental.customers?.nama || "-"}"?${feeNote}`,
      confirmText: "Ya, Batalkan Reservasi",
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/rentals/${rental.id}`, {
            method: "DELETE",
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            showToast(`⚠️ ${json.message || "Gagal membatalkan transaksi."}`);
            return;
          }
          showToast(
            cancelInfo.refundAmount > 0
              ? `✓ Dibatalkan • Potongan 25%: ${formatRupiah(
                  cancelInfo.retainedFee
                )}. Catat refund ${formatRupiah(
                  cancelInfo.refundAmount
                )} saat dana sudah ditransfer.`
              : cancelInfo.retainedFee > 0
              ? `✓ Dibatalkan • Potongan 25% (${formatRupiah(
                  cancelInfo.retainedFee
                )}) tercatat (tanpa refund).`
              : "✓ Transaksi penyewaan berhasil dibatalkan."
          );
          broadcastCatalogUpdate("rental-cancelled");
          fetchAllAdminData();
        } catch {
          showToast("⚠️ Gagal membatalkan transaksi.");
        }
      },
    });
  }

  function handleDeleteExpense(expenseId: string) {
    setConfirmDialog({
      title: "Konfirmasi Hapus Catatan Pengeluaran",
      description:
        "Apakah Anda yakin ingin menghapus catatan pengeluaran ini dari jurnal kas keuangan?",
      confirmText: "Ya, Hapus Pengeluaran",
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/expenses/${expenseId}`, {
            method: "DELETE",
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            showToast(`⚠️ ${json.message || "Gagal menghapus pengeluaran."}`);
            return;
          }
          showToast("✓ Catatan pengeluaran berhasil dihapus.");
          fetchAllAdminData();
        } catch {
          showToast("⚠️ Gagal menghapus pengeluaran.");
        }
      },
    });
  }

  // ======================================================
  // COMPUTED METRICS FROM REAL DATABASE
  // ======================================================
  const activeRentedIphoneIds = useMemo(() => {
    const ids = new Set<string>();
    rentals.forEach((r) => {
      if (r.status_sewa === "sedang_disewa") {
        ids.add(r.iphone_id);
      }
    });
    return ids;
  }, [rentals]);

  const dashboardMetrics = useMemo(() => {
    const totalUnits = iphones.length;
    const rentedCount = activeRentedIphoneIds.size;
    const availableCount = iphones.filter(
      (u) => u.status === "aktif" && !activeRentedIphoneIds.has(u.id)
    ).length;
    const utilizationPct =
      totalUnits > 0 ? ((rentedCount / totalUnits) * 100).toFixed(1) : "0.0";

    const validRentals = rentals.filter((r) => r.status_sewa !== "dibatalkan");
    const grossIncome = rentals.reduce(
      (sum, r) => sum + getRentalRecognizedIncome(r),
      0
    );
    const totalExpense = expenses.reduce(
      (sum, e) => sum + (Number(e.nominal) || 0),
      0
    );
    const netMarginPct =
      grossIncome > 0
        ? (((grossIncome - totalExpense) / grossIncome) * 100).toFixed(1)
        : "100.0";
    const validRentalIncome = validRentals.reduce(
      (sum, r) => sum + getRentalRecognizedIncome(r),
      0
    );
    const avgTransaction =
      validRentals.length > 0
        ? Math.round(validRentalIncome / validRentals.length)
        : 0;

    return {
      totalBranches: branches.length,
      totalUnits,
      rentedCount,
      availableCount,
      utilizationPct,
      grossIncome,
      totalExpense,
      netMarginPct,
      totalTransactions: rentals.length,
      avgTransaction,
    };
  }, [branches, iphones, rentals, expenses, activeRentedIphoneIds]);

  // Filtered units for Cabang & Unit tab (display_order 1 paling atas, 0 otomatis di bawah)
  const filteredInventoryUnits = useMemo(() => {
    return iphones
      .filter((u) => {
        if (
          selectedHubBranchId !== "all" &&
          u.branch_id !== selectedHubBranchId
        ) {
          return false;
        }
        if (unitStatusFilter !== "all" && u.status !== unitStatusFilter) {
          return false;
        }
        const q = (unitSearch || globalSearch).trim().toLowerCase();
        if (q) {
          const hay =
            `${u.nama_unit} ${u.tipe} ${u.storage} ${u.warna}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          getDisplayOrderRank(a.display_order) -
          getDisplayOrderRank(b.display_order)
      );
  }, [
    iphones,
    selectedHubBranchId,
    unitStatusFilter,
    unitSearch,
    globalSearch,
  ]);

  const showAllUnits = unitPageSize === "all";
  const inventoryPageSize = showAllUnits
    ? Math.max(1, filteredInventoryUnits.length)
    : Math.max(1, Number(unitPageSize) || 10);
  const totalUnitPages = showAllUnits
    ? 1
    : Math.max(
        1,
        Math.ceil(filteredInventoryUnits.length / inventoryPageSize)
      );
  const safeUnitPage = Math.min(unitPage, totalUnitPages);
  const paginatedUnits = showAllUnits
    ? filteredInventoryUnits
    : filteredInventoryUnits.slice(
        (safeUnitPage - 1) * inventoryPageSize,
        safeUnitPage * inventoryPageSize
      );

  const selectedHubBranch =
    branches.find((b) => b.id === selectedHubBranchId) || branches[0] || null;

  // Filtered & paginated transactions for Transaksi tab
  const filteredRentals = useMemo(() => {
    return rentals.filter((r) => {
      if (txBranchFilter !== "all" && r.branch_id !== txBranchFilter) {
        return false;
      }
      const rem = getRentalRemainingInfo(r);
      if (txStatusFilter === "sedang_disewa") {
        if (r.status_sewa !== "sedang_disewa") return false;
      } else if (txStatusFilter === "terjadwal") {
        if (r.status_sewa !== "terjadwal") return false;
      } else if (txStatusFilter === "selesai") {
        if (r.status_sewa !== "selesai") return false;
      } else if (txStatusFilter === "dibatalkan") {
        if (r.status_sewa !== "dibatalkan") return false;
      } else if (txStatusFilter === "overdue") {
        if (!rem.isOverdue) return false;
      }

      const q = (txSearch || globalSearch).trim().toLowerCase();
      if (q) {
        const hay = `${r.customers?.nama || ""} ${
          r.customers?.no_whatsapp || ""
        } ${r.iphones?.nama_unit || ""} ${
          r.branches?.kota || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rentals, txBranchFilter, txStatusFilter, txSearch, globalSearch]);

  const showAllTx = txPageSize === "all";
  const txNumericPageSize = showAllTx
    ? Math.max(1, filteredRentals.length)
    : Math.max(1, Number(txPageSize) || 10);
  const totalTxPages = showAllTx
    ? 1
    : Math.max(1, Math.ceil(filteredRentals.length / txNumericPageSize));
  const safeTxPage = Math.min(txPage, totalTxPages);
  const paginatedRentals = showAllTx
    ? filteredRentals
    : filteredRentals.slice(
        (safeTxPage - 1) * txNumericPageSize,
        safeTxPage * txNumericPageSize
      );

  // 7-Day Visual Timeline Days for Transaksi Tab (Safe for Next.js 16 Cache Components via useSyncExternalStore)
  const clientTodayStr = useClientTodayKey();

  const timelineDays = useMemo(() => {
    if (!clientTodayStr) return [];
    const [by, bm, bd] = clientTodayStr.split("-").map(Number);
    const base = new Date(by, (bm || 1) - 1, bd || 1);
    base.setDate(base.getDate() + timelineStartOffset);

    const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
    const monthNames = [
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

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      const dateStr = `${y}-${m}-${day}`;
      return {
        dateStr,
        label: `${d.getDate()} ${monthNames[d.getMonth()]} (${
          dayNames[d.getDay()]
        })`,
        isToday: i === 0 && timelineStartOffset === 0,
      };
    });
  }, [clientTodayStr, timelineStartOffset]);

  // ======================================================
  // AUTH LOADING OR LOGIN SCREEN
  // ======================================================
  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] p-6">
        <div className="apple-card rounded-3xl bg-white p-10 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F2FF] p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Sewa iPhone"
              className="h-full w-full object-contain animate-pulse"
            />
          </div>
          <p className="text-[14px] font-bold text-[#1D1D1F]">
            Memverifikasi Otoritas Admin...
          </p>
        </div>
      </div>
    );
  }

  if (!admin) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#F5F5F7] px-4 py-12">
        <div className="fixed top-5 right-5 z-20">
          <ThemeToggle showLabel />
        </div>
        <div className="w-full max-w-md rounded-[32px] bg-white p-8 sm:p-10 shadow-xl border border-[#D2D2D7]/70 space-y-6">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5F5F7] p-2 border border-[#D2D2D7]/60 shadow-2xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Sewa iPhone Admin"
                className="h-full w-full object-contain"
              />
            </div>
            <p className="text-[10.5px] font-bold uppercase tracking-widest text-[#0071E3] pt-1">
              SEWA IPHONE ADMIN PORTAL
            </p>
            <h1 className="text-2xl font-bold text-[#1D1D1F]">
              Selamat Datang Admin
            </h1>
            <p className="text-[12.5px] text-[#6E6E73]">
              Akses khusus manajemen operasional Sewa iPhone.
            </p>
          </div>

          {searchParams.get("reset") === "success" && !loginError && (
            <div className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-[12.5px] text-emerald-700 text-center">
              <CheckCircleIcon className="h-4 w-4 shrink-0" />
              <span>
                Password berhasil diperbarui. Silakan masuk dengan password baru
                Anda.
              </span>
            </div>
          )}

          {loginError && (
            <div className="flex items-center justify-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-red-700 text-center">
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                Email Administrator
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@sewaiphone.id"
                className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5">
                Kata Sandi
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-2xl bg-[#F5F5F7] px-4 py-3 text-[13.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none transition-all"
              />
              <div className="mt-1.5 flex justify-end">
                <Link
                  href="/forgot-password"
                  className="text-[12px] font-semibold text-[#0071E3] hover:text-[#0077ED] transition-colors"
                >
                  Lupa Password?
                </Link>
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 py-3.5 text-[13.5px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all"
            >
              {loggingIn ? "Memverifikasi Sesi..." : "Masuk ke Admin Portal →"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Sidebar menu items
  const sidebarItems: Array<{
    id: AdminTabId;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "dashboard",
      label: "Dashboard",
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="3" width="7" height="9" rx="1" />
          <rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" />
          <rect x="3" y="16" width="7" height="5" rx="1" />
        </svg>
      ),
    },
    {
      id: "cabang-unit",
      label: "Cabang & Unit",
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      ),
    },
    {
      id: "katalog",
      label: "Katalog",
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        </svg>
      ),
    },
    {
      id: "transaksi",
      label: "Transaksi",
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      ),
    },
    {
      id: "keuangan",
      label: "Keuangan",
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      ),
    },
    {
      id: "live-chat",
      label: "Live Chat & Survei",
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      ),
    },
    {
      id: "profil",
      label: "Profil",
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="flex min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Mobile Sidebar Backdrop Overlay (Identik dengan smooth drawer Daftar Pengunjung) */}
      <button
        type="button"
        tabIndex={mobileSidebarOpen ? 0 : -1}
        aria-hidden={!mobileSidebarOpen}
        aria-label="Tutup menu navigasi admin"
        onClick={() => setMobileSidebarOpen(false)}
        className={`fixed inset-0 z-40 lg:hidden bg-black/45 backdrop-blur-xs transition-opacity duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileSidebarOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      />

      {/* ======================================================
          LEFT SIDEBAR NAVIGATION (PERMANENTLY FIXED)
         ====================================================== */}
      <aside
        style={{
          transition:
            "transform 400ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 400ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`fixed inset-y-0 left-0 z-50 lg:z-40 w-64 h-screen overflow-hidden bg-[#F5F5F7] border-r border-[#D2D2D7]/70 flex flex-col p-4 lg:translate-x-0 will-change-transform ${
          mobileSidebarOpen
            ? "translate-x-0 shadow-2xl"
            : "-translate-x-full shadow-none"
        }`}
      >
        <div>
          {/* Brand Logo */}
          <div className="flex items-center justify-between px-2 py-2 mb-6">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Sewa iPhone"
                className="h-9 w-9 rounded-xl object-contain bg-white p-1 border border-[#D2D2D7]/60 shadow-2xs"
              />
              <div>
                <p className="text-[15px] font-bold leading-none text-[#1D1D1F]">
                  Sewa iPhone
                </p>
                <p className="text-[9.5px] font-bold uppercase tracking-widest text-[#86868B] mt-1">
                  ADMIN CONSOLE
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Tutup menu"
              className="lg:hidden flex h-8 w-8 items-center justify-center rounded-full bg-white hover:bg-[#E8F2FF] text-[#6E6E73] hover:text-[#0071E3] text-xs font-bold transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Menu Links */}
          <nav className="space-y-1.5">
            {sidebarItems.map((item) => {
              const active = activeTab === item.id;
              const showUnreadDot =
                item.id === "live-chat" && unreadChatCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[13px] font-semibold transition-all cursor-pointer ${
                    active
                      ? "bg-[#0071E3] text-white shadow-sm shadow-[#0071E3]/25"
                      : "text-[#6E6E73] hover:bg-white hover:text-[#1D1D1F]"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {showUnreadDot && (
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span
                        className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                          active ? "bg-white" : "bg-[#0071E3]"
                        }`}
                      />
                      <span
                        className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                          active ? "bg-white" : "bg-[#0071E3]"
                        }`}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* ======================================================
          RIGHT MAIN WORKSPACE
         ====================================================== */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* TOP HEADER BAR */}
        <header className="sticky top-0 z-30 h-16 bg-white/85 backdrop-blur-xl border-b border-[#D2D2D7]/60 px-4 sm:px-8 flex items-center justify-between gap-4 transition-colors duration-300">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((prev) => !prev)}
              aria-expanded={mobileSidebarOpen}
              aria-label="Toggle Menu Admin"
              className="lg:hidden flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] text-[#1D1D1F] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
            >
              <span className="relative flex h-3.5 w-4 flex-col items-center justify-between">
                <span
                  className={`block h-[1.8px] w-4 rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
                    mobileSidebarOpen ? "translate-y-[6px] rotate-45" : ""
                  }`}
                />
                <span
                  className={`block h-[1.8px] w-4 rounded-full bg-current transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileSidebarOpen
                      ? "opacity-0 scale-x-0"
                      : "opacity-100 scale-x-100"
                  }`}
                />
                <span
                  className={`block h-[1.8px] w-4 rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
                    mobileSidebarOpen ? "-translate-y-[6px] -rotate-45" : ""
                  }`}
                />
              </span>
            </button>
            {loadingData && (
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#0071E3] animate-pulse">
                <RefreshCwIcon className="h-3.5 w-3.5 animate-spin" />
                <span>Menyinkronkan database...</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Search commands bar */}
            <div className="relative hidden sm:block w-64">
              <svg
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#86868B]"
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
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search commands..."
                className="w-full rounded-full bg-[#F5F5F7] pl-9 pr-10 py-1.5 text-[12px] text-[#1D1D1F] placeholder:text-[#86868B] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-[#86868B] border border-[#D2D2D7]/60">
                ⌘K
              </span>
            </div>

            {/* Theme Toggle Button */}
            <ThemeToggle />

            {/* Live Chat Shortcut Button */}
            <button
              type="button"
              onClick={() => setActiveTab("live-chat")}
              title="Buka Inbox Live Chat"
              className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] text-[#0071E3] hover:text-white transition-colors cursor-pointer"
            >
              <ChatBubbleIcon className="h-4 w-4" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0071E3] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#0071E3] ring-2 ring-white" />
                </span>
              )}
            </button>

            {/* Profile Avatar Button */}
            <button
              type="button"
              onClick={() => setActiveTab("profil")}
              title={admin.full_name || admin.email}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0071E3] text-white text-[12px] font-bold shadow-xs hover:bg-[#0077ED] transition-colors"
            >
              {getInitials(admin.full_name || admin.email)}
            </button>
          </div>
        </header>

        {/* FLOATING STYLED NOTIFICATION POPUP */}
        <NotificationPopup
          message={toastMsg}
          onClose={() => setToastMsg(null)}
        />

        {/* MAIN PAGE CONTENT */}
        <div
          className={
            activeTab === "live-chat"
              ? "p-2.5 sm:p-4 lg:p-6 max-w-7xl w-full mx-auto"
              : "p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-8"
          }
        >
          {/* ==================================================
              TAB 1: DASHBOARD IRENT (Reference Image 1)
             ================================================== */}
          {activeTab === "dashboard" && (
            <div className="space-y-8">
              <div className="flex items-center justify-between">
                <h1 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                  Dashboard Admin Sewa iPhone
                </h1>
                <button
                  type="button"
                  onClick={fetchAllAdminData}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#D2D2D7]/70 px-4 py-2 text-[12px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] shadow-2xs"
                >
                  <RefreshCwIcon className="h-3.5 w-3.5" />
                  <span>Refresh Data</span>
                </button>
              </div>

              {/* ROW 1: 4 OPERATIONAL KPI CARDS (2x2 on Mobile, 4-Column on Desktop) */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">Total Cabang</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <StoreIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {dashboardMetrics.totalBranches}
                    </span>
                    <span className="text-[11.5px] sm:text-[14px] text-[#86868B]">
                      Cabang
                    </span>
                  </div>
                </div>

                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">Total Unit iPhone</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <SmartphoneIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {dashboardMetrics.totalUnits}
                    </span>
                    <span className="text-[11.5px] sm:text-[14px] text-[#86868B]">
                      Unit
                    </span>
                  </div>
                </div>

                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">Unit Sedang Disewa</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <KeyIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#0071E3]">
                      {dashboardMetrics.rentedCount}
                    </span>
                    <span className="text-[11.5px] sm:text-[14px] text-[#86868B]">
                      Unit
                    </span>
                  </div>
                </div>

                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">Unit Tersedia</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <CheckCircleIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {dashboardMetrics.availableCount}
                    </span>
                    <span className="text-[11.5px] sm:text-[14px] text-[#86868B]">
                      Unit
                    </span>
                  </div>
                </div>
              </div>

              {/* ROW 2: FINANCIAL & TRANSACTION KPI CARDS */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-6 apple-card rounded-3xl bg-white p-6 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-bold uppercase text-[#0071E3]">
                        Total Pendapatan
                      </span>
                      <span className="rounded bg-[#E8F2FF] px-2 py-0.5 text-[9.5px] font-bold uppercase text-[#0071E3]">
                        GROSS
                      </span>
                    </div>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <TrendingUpIcon className="h-4 w-4" />
                    </span>
                  </div>

                  <div className="my-3 flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {formatRupiah(dashboardMetrics.grossIncome)}
                    </span>
                  </div>

                  <p className="text-[14px] text-[#86868B]">
                    Total dari {dashboardMetrics.totalBranches} cabang aktif
                  </p>
                </div>

                <div className="lg:col-span-3 apple-card rounded-3xl bg-white p-6 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[14px] font-bold uppercase text-[#0071E3]">
                    <span>Total Pengeluaran</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <WalletIcon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="my-3 text-2xl font-bold text-[#1D1D1F]">
                    {formatRupiah(dashboardMetrics.totalExpense)}
                  </p>
                  <p className="text-[14px] text-[#86868B]">
                    Margin Bersih {dashboardMetrics.netMarginPct}%
                  </p>
                </div>

                <div className="lg:col-span-3 apple-card rounded-3xl bg-white p-6 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[14px] font-bold uppercase text-[#0071E3]">
                    <span>Total Transaksi</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <ReceiptIcon className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="my-3 flex items-baseline gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {dashboardMetrics.totalTransactions}
                    </span>
                    <span className="text-[14px] text-[#86868B]">Sewa</span>
                  </div>
                  <p className="text-[14px] font-semibold text-[#1D1D1F]">
                    Avg {formatRupiah(dashboardMetrics.avgTransaction)}
                  </p>
                </div>
              </div>

              {/* ROW 2.5: STATISTIK & INSIGHT BULANAN */}
              <AdminMonthlyStatsSection
                branches={branches}
                rentals={rentals}
                expenses={expenses}
              />

              {/* ROW 3: RINGKASAN PER CABANG (Horizontal Swipe on Mobile, 4-Column on Desktop) */}
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[20px] font-bold text-[#1D1D1F]">
                    Ringkasan Per Cabang
                  </h2>
                  {branches.length > 1 && (
                    <span className="lg:hidden text-[11px] font-semibold text-[#86868B]">
                      Geser ke samping →
                    </span>
                  )}
                </div>

                {branches.length === 0 ? (
                  <div className="apple-card rounded-3xl bg-white p-8 text-center text-sm text-[#86868B]">
                    Belum ada cabang terdaftar di database.
                  </div>
                ) : (
                  <div className="flex lg:grid lg:grid-cols-4 gap-3.5 lg:gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 lg:mx-0 lg:px-0 pb-1.5">
                    {branches.map((b, idx) => {
                      const branchUnits = iphones.filter(
                        (u) => u.branch_id === b.id
                      );
                      const branchRented = branchUnits.filter((u) =>
                        activeRentedIphoneIds.has(u.id)
                      ).length;
                      const branchAvail = Math.max(
                        0,
                        branchUnits.length - branchRented
                      );
                      const branchRevenue = rentals
                        .filter((r) => r.branch_id === b.id)
                        .reduce(
                          (sum, r) => sum + getRentalRecognizedIncome(r),
                          0
                        );

                      return (
                        <div
                          key={b.id}
                          className="apple-card shrink-0 w-[78vw] sm:w-[46vw] lg:w-auto snap-center rounded-3xl bg-white p-5 flex flex-col justify-between space-y-4"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[10px] mb-2.5">
                              <span className="rounded-full bg-[#E8F2FF] px-2.5 py-0.5 font-bold uppercase text-[#0071E3]">
                                {idx === 0 ? "HQ SENTRAL" : "REGIONAL"}
                              </span>
                              <span className="text-[#86868B] font-medium">
                                Cabang #{String(idx + 1).padStart(2, "0")}
                              </span>
                            </div>

                            <h3 className="text-[17px] font-bold text-[#1D1D1F]">
                              {b.kota}
                            </h3>
                            <p className="text-[11.5px] text-[#86868B] truncate">
                              {b.nama_cabang}
                            </p>

                            <div className="mt-4 grid grid-cols-3 rounded-2xl bg-[#F5F5F7] p-3 text-center">
                              <div>
                                <p className="text-[9.5px] font-bold uppercase text-[#86868B]">
                                  TOTAL UNIT
                                </p>
                                <p className="mt-0.5 text-[15px] font-bold text-[#1D1D1F]">
                                  {branchUnits.length}
                                </p>
                              </div>
                              <div className="border-x border-[#D2D2D7]/60">
                                <p className="text-[9.5px] font-bold uppercase text-[#86868B]">
                                  TERSEDIA
                                </p>
                                <p className="mt-0.5 text-[15px] font-bold text-[#0071E3]">
                                  {branchAvail}
                                </p>
                              </div>
                              <div>
                                <p className="text-[9.5px] font-bold uppercase text-[#86868B]">
                                  DISEWA
                                </p>
                                <p className="mt-0.5 text-[15px] font-bold text-[#1D1D1F]">
                                  {branchRented}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-2xl bg-[#F5F5F7]/70 px-3.5 py-2.5 flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase text-[#86868B]">
                              OMSET
                            </span>
                            <span className="text-[14px] font-bold text-[#1D1D1F]">
                              {formatRupiah(branchRevenue)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ROW 4: 3 LIVE ACTIVITY COLUMNS */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Col 1: Transaksi Terkini */}
                <div className="apple-card rounded-3xl bg-white p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F2FF] text-[#0071E3]">
                        <ReceiptIcon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[14.5px] font-bold text-[#1D1D1F]">
                          Transaksi Terkini
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("transaksi")}
                      className="text-xs font-semibold text-[#0071E3] hover:underline"
                    >
                      Semua
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {rentals.slice(0, 4).length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#86868B]">
                        Belum ada transaksi rental.
                      </p>
                    ) : (
                      rentals.slice(0, 4).map((r) => (
                        <div
                          key={r.id}
                          className="rounded-2xl bg-[#F5F5F7]/80 p-3.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-bold text-[#1D1D1F]">
                              {r.customers?.nama || "Pelanggan"}
                            </span>
                            <span className="text-[12.5px] font-bold text-[#0071E3]">
                              {formatRupiah(r.total_bayar)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[#6E6E73]">
                            <span className="font-semibold text-[#1D1D1F] truncate">
                              {r.iphones?.nama_unit || "Unit iPhone"}
                            </span>
                            <span>{r.branches?.kota || "Aceh"}</span>
                          </div>
                          <p className="text-[10.5px] text-[#86868B]">
                            {formatShortDateId(r.tanggal_pengambilan)} • Paket{" "}
                            {r.price_variants?.nama_varian || "Harian"}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Col 2: Sewa Berjalan */}
                <div className="apple-card rounded-3xl bg-white p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F2FF] text-[#0071E3]">
                        <ClockIcon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[14.5px] font-bold text-[#1D1D1F]">
                          Sewa Berjalan
                        </h3>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {rentals.filter(
                      (r) =>
                        r.status_sewa === "sedang_disewa" ||
                        r.status_sewa === "terjadwal"
                    ).length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#86868B]">
                        Tidak ada sewa yang sedang berjalan.
                      </p>
                    ) : (
                      rentals
                        .filter(
                          (r) =>
                            r.status_sewa === "sedang_disewa" ||
                            r.status_sewa === "terjadwal"
                        )
                        .slice(0, 4)
                        .map((r) => {
                          const rem = getRentalRemainingInfo(r);
                          return (
                            <div
                              key={r.id}
                              className="rounded-2xl bg-[#F5F5F7]/80 p-3.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[12.5px] font-bold text-[#1D1D1F]">
                                  {r.customers?.nama || "Pelanggan"}
                                </span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                    rem.isOverdue
                                      ? "bg-red-100 text-red-700"
                                      : "bg-white text-[#0071E3] shadow-2xs"
                                  }`}
                                >
                                  ● {rem.label}
                                </span>
                              </div>
                              <p className="text-[11px] font-semibold text-[#1D1D1F]">
                                {r.iphones?.nama_unit} ({r.iphones?.storage})
                              </p>
                              <div className="flex items-center justify-between text-[10.5px] text-[#86868B]">
                                <span>
                                  Pickup:{" "}
                                  {formatShortDateId(r.tanggal_pengambilan)},{" "}
                                  {formatTimeShort(r.jam_pengambilan)}
                                </span>
                                <span>{r.branches?.kota}</span>
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>

                {/* Col 3: Pengeluaran Terkini */}
                <div className="apple-card rounded-3xl bg-white p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F2FF] text-[#0071E3]">
                        <WalletIcon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-[14.5px] font-bold text-[#1D1D1F]">
                          Pengeluaran Terkini
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("keuangan")}
                      className="text-xs font-semibold text-[#0071E3] hover:underline"
                    >
                      Semua
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {expenses.slice(0, 4).length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#86868B]">
                        Belum ada catatan pengeluaran.
                      </p>
                    ) : (
                      expenses.slice(0, 4).map((e) => (
                        <div
                          key={e.id}
                          className="rounded-2xl bg-[#F5F5F7]/80 p-3.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-bold text-[#1D1D1F] truncate">
                              {e.keterangan || "Beban Operasional"}
                            </span>
                            <span className="text-[12.5px] font-bold text-[#1D1D1F] shrink-0">
                              {formatRupiah(e.nominal)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10.5px] text-[#86868B]">
                            <span>{formatShortDateId(e.tanggal)}</span>
                            <span className="font-semibold text-[#1D1D1F]">
                              {e.branches?.kota || "Aceh"}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================================================
              TAB 2: MANAJEMEN CABANG & UNIT IPHONE (Image 2)
             ================================================== */}
          {activeTab === "cabang-unit" && (
            <div className="space-y-6">
              {/* Top Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <h1 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                  Manajemen Cabang &amp; Unit iPhone
                </h1>

                <div className="flex flex-wrap items-center gap-2.5">
                  <AdminDropdown
                    variant="pill"
                    value={unitStatusFilter}
                    icon={<FilterIcon className="h-3.5 w-3.5" />}
                    onChange={(val) => {
                      setUnitStatusFilter(val);
                      setUnitPage(1);
                    }}
                    options={[
                      { value: "all", label: "Filter Status: Semua" },
                      { value: "aktif", label: "Status: Aktif" },
                      { value: "perawatan", label: "Status: Perawatan" },
                      { value: "nonaktif", label: "Status: Nonaktif" },
                    ]}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      setEditingBranch(null);
                      setBranchModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-5 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all"
                  >
                    <PlusIcon className="h-3.5 w-3.5" />
                    <span>Tambah Cabang</span>
                  </button>
                </div>
              </div>

              {/* Section 1: Daftar Hub Cabang Aktif */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-2 text-[14px] font-bold text-[#1D1D1F]">
                      <StoreIcon className="h-4 w-4 text-[#0071E3]" />
                      <span>Daftar Cabang Aktif</span>
                    </span>
                    <span className="rounded-full bg-[#E8F2FF] px-2.5 py-0.5 text-[10.5px] font-bold text-[#0071E3]">
                      {branches.length} Cabang
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {branches.map((b) => {
                    const isSelected = selectedHubBranchId === b.id;
                    const branchUnits = iphones.filter(
                      (u) => u.branch_id === b.id
                    );
                    const rentedCount = branchUnits.filter((u) =>
                      activeRentedIphoneIds.has(u.id)
                    ).length;
                    const availCount = Math.max(
                      0,
                      branchUnits.length - rentedCount
                    );

                    return (
                      <div
                        key={b.id}
                        onClick={() => {
                          setSelectedHubBranchId(b.id);
                          setUnitPage(1);
                        }}
                        className={`rounded-3xl bg-white p-5 transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? "border-2 border-[#0071E3] shadow-[0_8px_28px_rgba(0,113,227,0.12)]"
                            : "apple-card"
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-3 mb-3">
                            <span
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                                isBranchArchived(b)
                                  ? "bg-[#F5F5F7] text-[#86868B]"
                                  : "bg-[#E8F2FF] text-[#0071E3]"
                              }`}
                            >
                              <StoreIcon className="h-4.5 w-4.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-[15.5px] font-bold text-[#1D1D1F] truncate">
                                {getBranchDisplayName(b)}
                              </h3>
                              {isBranchArchived(b) && (
                                <span className="mt-0.5 inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-amber-700">
                                  Diarsipkan
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 grid grid-cols-3 rounded-2xl bg-[#F5F5F7] p-2.5 text-center">
                            <div>
                              <p className="text-[9px] font-bold uppercase text-[#86868B]">
                                TOTAL UNIT
                              </p>
                              <p className="text-[15px] font-bold text-[#1D1D1F]">
                                {branchUnits.length}
                              </p>
                            </div>
                            <div className="border-x border-[#D2D2D7]/50">
                              <p className="text-[9px] font-bold uppercase text-[#86868B]">
                                TERSEDIA
                              </p>
                              <p className="text-[15px] font-bold text-[#0071E3]">
                                {availCount}
                              </p>
                            </div>
                            <div>
                              <p className="text-[9px] font-bold uppercase text-[#86868B]">
                                DISEWA
                              </p>
                              <p className="text-[15px] font-bold text-[#1D1D1F]">
                                {rentedCount}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3.5 pt-2.5 border-t border-[#F5F5F7] flex items-center justify-between text-[11px]">
                          <span
                            className={`font-semibold ${
                              isSelected ? "text-[#0071E3]" : "text-[#86868B]"
                            }`}
                          >
                          </span>

                          <div
                            className="flex flex-wrap items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBranch(b);
                                setBranchModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#E8F2FF] hover:bg-[#0071E3] px-2.5 py-1 text-[11px] font-semibold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                            >
                              <EditIcon className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                            {isBranchArchived(b) ? (
                              <button
                                type="button"
                                onClick={() => handleRestoreBranch(b)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:text-white transition-colors cursor-pointer"
                              >
                                <RefreshCwIcon className="h-3 w-3" />
                                <span>Pulihkan</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleArchiveBranch(b)}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-50 hover:bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:text-white transition-colors cursor-pointer"
                              >
                                <span>Arsipkan</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteBranchPermanent(b)}
                              title="Hapus permanen cabang beserta seluruh unit, transaksi, dan pengeluaran terkait"
                              className="inline-flex items-center gap-1 rounded-lg bg-red-50 hover:bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:text-white transition-colors cursor-pointer"
                            >
                              <TrashIcon className="h-3 w-3" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section 2: Selected Branch Detail Banner */}
              {selectedHubBranch && (
                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-4 sm:p-6 flex flex-row lg:items-center justify-between gap-4 sm:gap-6">
                  <div className="space-y-2.5 sm:space-y-3 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full bg-[#E8F2FF] px-2.5 sm:px-3 py-0.5 text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider text-[#0071E3]">
                        • {selectedHubBranch.kota.toUpperCase()}
                      </span>
                      {isBranchArchived(selectedHubBranch) && (
                        <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-amber-700">
                          Cabang Diarsipkan (Riwayat Tersimpan)
                        </span>
                      )}
                    </div>
                    <h2 className="text-[17px] sm:text-2xl font-bold text-[#1D1D1F] leading-snug">
                      {getBranchDisplayName(selectedHubBranch)}
                    </h2>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-5 pt-1">
                      <div className="flex flex-col items-start gap-1">
                        <p className="flex items-center gap-1.5 text-[10px] sm:text-[11.5px] font-bold uppercase text-[#86868B]">
                          <MapPinIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-[#0071E3] shrink-0" />
                          <span>ALAMAT LENGKAP</span>
                        </p>
                        <p className="font-medium text-[#1D1D1F] text-[12px] sm:text-[13.5px] leading-snug">
                          {selectedHubBranch.alamat ||
                            `Hub Resmi Sewa iPhone ${selectedHubBranch.kota}`}
                        </p>
                        {selectedHubBranch.google_maps_url ? (
                          <a
                            href={selectedHubBranch.google_maps_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#0071E3] hover:text-white transition-colors"
                          >
                            <GoogleMapsIcon className="h-3 w-3 shrink-0" />
                            <span>Buka Google Maps ↗</span>
                          </a>
                        ) : (
                          <p className="text-[10.5px] text-[#86868B]">
                            Google Maps: Pencarian otomatis
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-start gap-1">
                        <p className="flex items-center gap-1.5 text-[10px] sm:text-[11.5px] font-bold uppercase text-[#86868B]">
                          <WhatsAppIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                          <span>WHATSAPP CABANG</span>
                        </p>
                        {selectedHubBranch.no_whatsapp ? (
                          <a
                            href={
                              buildWhatsAppUrl(selectedHubBranch.no_whatsapp) ||
                              "#"
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block font-semibold text-[#0071E3] hover:underline text-[12px] sm:text-[13.5px] leading-snug"
                          >
                            {selectedHubBranch.no_whatsapp}
                          </a>
                        ) : (
                          <div className="space-y-0.5">
                            <p className="font-medium text-[#1D1D1F] text-[12px] sm:text-[13.5px] leading-snug">
                              Belum diatur
                            </p>
                            <p className="text-[10.5px] text-[#86868B]">
                              Catatan internal admin cabang
                            </p>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-start gap-1">
                        <p className="flex items-center gap-1.5 text-[10px] sm:text-[11.5px] font-bold uppercase text-[#86868B]">
                          <ClockIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-[#0071E3] shrink-0" />
                          <span>JAM OPERASIONAL</span>
                        </p>
                        <p className="font-medium text-[#1D1D1F] text-[12px] sm:text-[13.5px] leading-snug">
                          Setiap Hari (09:00 - 22:00 WIB)
                        </p>
                      </div>
                    </div>
                  </div>

                  {isBranchArchived(selectedHubBranch) ? (
                    <button
                      type="button"
                      onClick={() => handleRestoreBranch(selectedHubBranch)}
                      className="mt-2 lg:mt-0 self-start lg:self-center inline-flex items-center gap-1.5 lg:gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 px-4 lg:px-6 py-2 lg:py-3 text-[11px] lg:text-[13px] font-semibold text-white shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                    >
                      <RefreshCwIcon className="h-3 w-3 lg:h-4 lg:w-4" />
                      <span>Pulihkan Cabang</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUnit(null);
                        setCloningUnit(null);
                        setUnitModalOpen(true);
                      }}
                      className="mt-2 lg:mt-0 self-start lg:self-center inline-flex items-center gap-1 lg:gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-4 lg:px-6 py-2 lg:py-3 text-[11px] lg:text-[13px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all cursor-pointer"
                    >
                      <PlusIcon className="h-3 w-3 lg:h-4 lg:w-4" />
                      <span>Tambah Unit</span>
                    </button>
                  )}
                </div>
              )}

              {/* Section 3: Inventaris iPhone Terdaftar Table */}
              <div className="apple-card rounded-3xl bg-white">
                <div className="p-5 border-b border-[#F5F5F7] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-[15.5px] font-bold text-[#1D1D1F]">
                      Inventaris iPhone Terdaftar
                    </h3>
                    <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#6E6E73]">
                      {paginatedUnits.length} Ditampilkan dari{" "}
                      {filteredInventoryUnits.length}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <AdminDropdown
                      variant="pill"
                      align="right"
                      value={unitPageSize}
                      onChange={(val) => {
                        setUnitPageSize(val);
                        setUnitPage(1);
                      }}
                      options={[
                        { value: "5", label: "Tampilkan: 5 Unit" },
                        { value: "10", label: "Tampilkan: 10 Unit" },
                        { value: "20", label: "Tampilkan: 20 Unit" },
                        { value: "50", label: "Tampilkan: 50 Unit" },
                        { value: "all", label: "Tampilkan: Semua" },
                      ]}
                    />

                    <div className="relative flex-1 sm:flex-none sm:w-64">
                      <input
                        type="text"
                        value={unitSearch}
                        onChange={(e) => {
                          setUnitSearch(e.target.value);
                          setUnitPage(1);
                        }}
                        placeholder="Cari seri, kapasitas, atau warna..."
                        className="w-full rounded-full bg-[#F5F5F7] px-4 py-2 text-[12px] text-[#1D1D1F] placeholder:text-[#86868B] focus:bg-white focus:border focus:border-[#0071E3] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#F5F5F7] text-[10px] font-bold uppercase tracking-wider text-[#86868B]">
                        <th className="py-3.5 px-5">FOTO</th>
                        <th className="py-3.5 px-4">NAMA UNIT</th>
                        <th className="py-3.5 px-4">STORAGE</th>
                        <th className="py-3.5 px-4">WARNA</th>
                        <th className="py-3.5 px-4">BATTERY HEALTH</th>
                        <th className="py-3.5 px-4">STATUS</th>
                        <th className="py-3.5 px-4">HARGA / PROMO</th>
                        <th className="py-3.5 px-4">BADGE</th>
                        <th className="py-3.5 px-5 text-right">AKSI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5F5F7] text-[12.5px]">
                      {paginatedUnits.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="py-12 text-center text-[#86868B]"
                          >
                            Belum ada unit iPhone pada filter cabang ini.
                          </td>
                        </tr>
                      ) : (
                        paginatedUnits.map((u) => {
                          const isRented = activeRentedIphoneIds.has(u.id);
                          const sameModelUnits = iphones.filter(
                            (other) =>
                              getCatalogGroupKey(other) ===
                              getCatalogGroupKey(u)
                          );
                          const groupIndex =
                            sameModelUnits.findIndex((x) => x.id === u.id) + 1;
                          return (
                            <tr
                              key={u.id}
                              className="hover:bg-[#F5F5F7]/50 transition-colors"
                            >
                              <td className="py-3.5 px-5">
                                <div className="h-12 w-12 overflow-hidden rounded-xl bg-[#F5F5F7] p-0 flex items-center justify-center">
                                  <IphoneVisual
                                    model={u.tipe || u.nama_unit}
                                    colorName={u.warna}
                                    colorHex={u.color_hex}
                                    imageUrl={u.image_url}
                                    variant="card"
                                    className="h-full w-full"
                                  />
                                </div>
                              </td>

                              <td className="py-3.5 px-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-bold text-[#1D1D1F]">
                                    {u.nama_unit}
                                  </p>
                                  {sameModelUnits.length > 1 && (
                                    <span className="inline-flex items-center rounded-full bg-[#E8F2FF] px-2 py-0.5 text-[9.5px] font-bold text-[#0071E3]">
                                      Unit {groupIndex}/{sameModelUnits.length}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-3.5 px-4 font-medium text-[#6E6E73]">
                                {u.storage} NVMe
                              </td>

                              <td className="py-3.5 px-4">
                                <div className="inline-flex items-center gap-2">
                                  <span
                                    className="h-3 w-3 rounded-full border border-black/15"
                                    style={{
                                      backgroundColor:
                                        u.color_hex || getColorHex(u.warna),
                                    }}
                                  />
                                  <span className="font-medium text-[#1D1D1F]">
                                    {u.warna}
                                  </span>
                                </div>
                              </td>

                              <td className="py-3.5 px-4">
                                <span className="inline-flex items-center gap-1.5 font-bold text-[#1D1D1F]">
                                  <BatteryIcon className="h-4 w-4 text-[#0071E3]" />
                                  <span>{u.battery_health}</span>
                                </span>
                              </td>

                              <td className="py-3.5 px-4">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                                    isRented
                                      ? "bg-[#E8F2FF] text-[#0071E3] border-[#0071E3]/20"
                                      : u.status === "aktif"
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
                                      : u.status === "perawatan"
                                      ? "bg-amber-50 text-amber-700 border-amber-200/80"
                                      : "bg-red-50 text-red-700 border-red-200/80"
                                  }`}
                                >
                                  ●{" "}
                                  {isRented
                                    ? "Disewa"
                                    : u.status === "aktif"
                                    ? "Tersedia"
                                    : u.status === "perawatan"
                                    ? "Perawatan"
                                    : "Nonaktif"}
                                </span>
                              </td>

                              <td className="py-3.5 px-4">
                                {u.price_per_day ? (
                                  <div>
                                    <p className="font-bold text-[#1D1D1F]">
                                      {formatRupiah(u.price_per_day)}
                                    </p>
                                    {u.discount_percent && (
                                      <span className="rounded bg-[#E8F2FF] px-1.5 py-0.5 text-[10px] font-bold text-[#0071E3]">
                                        Diskon {u.discount_percent}%
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[#86868B]">-</span>
                                )}
                              </td>

                              <td className="py-3.5 px-4">
                                <span className="rounded-full bg-[#F5F5F7] px-2.5 py-1 text-[10.5px] font-semibold text-[#1D1D1F]">
                                  {u.highlight_badge || "Reguler"}
                                </span>
                              </td>

                              <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingUnit(null);
                                      setCloningUnit(u);
                                      setUnitModalOpen(true);
                                    }}
                                    title="Tambah Stok Unit Sama (Harga Sama, Spesifikasi Beda)"
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#E8F2FF] hover:bg-[#0071E3] px-2 py-1.5 text-[10.5px] font-bold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                                  >
                                    <PlusIcon className="h-3 w-3" />
                                    <span>Stok</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCloningUnit(null);
                                      setEditingUnit(u);
                                      setUnitModalOpen(true);
                                    }}
                                    title="Edit Unit & Varian Harga"
                                    className="inline-flex items-center justify-center rounded-lg bg-[#E8F2FF] hover:bg-[#0071E3] p-1.5 text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                                  >
                                    <EditIcon className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUnit(u)}
                                    title="Hapus Unit"
                                    className="inline-flex items-center justify-center rounded-lg bg-[#E8F2FF] hover:bg-red-500 p-1.5 text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                                  >
                                    <TrashIcon className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="px-5 py-4 border-t border-[#F5F5F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12px] text-[#6E6E73]">
                  <span>
                    {showAllUnits
                      ? `Menampilkan semua ${filteredInventoryUnits.length} unit terdaftar`
                      : `Menampilkan ${paginatedUnits.length} dari ${filteredInventoryUnits.length} unit terdaftar (Hal. ${safeUnitPage} / ${totalUnitPages})`}
                  </span>
                  {!showAllUnits && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeUnitPage <= 1}
                        onClick={() => setUnitPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg bg-[#F5F5F7] hover:bg-[#E8F2FF] hover:text-[#0071E3] px-3 py-1 text-[11.5px] font-semibold text-[#1D1D1F] disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        Sebelumnya
                      </button>
                      <span className="rounded-lg bg-[#0071E3] px-3 py-1 text-[11.5px] font-bold text-white">
                        {safeUnitPage}
                      </span>
                      <button
                        type="button"
                        disabled={safeUnitPage >= totalUnitPages}
                        onClick={() =>
                          setUnitPage((p) => Math.min(totalUnitPages, p + 1))
                        }
                        className="rounded-lg bg-[#F5F5F7] hover:bg-[#E8F2FF] hover:text-[#0071E3] px-3 py-1 text-[11.5px] font-semibold text-[#1D1D1F] disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        Berikutnya
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================================================
              TAB 3: KATALOG PERANGKAT (Reference Image 7)
             ================================================== */}
          {activeTab === "katalog" && (
            <AdminKatalogTab
              branches={branches}
              iphones={iphones}
              onRefresh={fetchAllAdminData}
              onSelectUnit={(unit) => {
                setViewingCatalogUnit(unit);
              }}
            />
          )}

          {/* ==================================================
              TAB 4: MANAJEMEN TRANSAKSI (Reference Image 5)
             ================================================== */}
          {activeTab === "transaksi" && (
            <div className="space-y-6">
              {/* Top Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                    Manajemen Transaksi
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
                  <button
                    type="button"
                    disabled={filteredRentals.length === 0}
                    onClick={async () => {
                      const activeBranchObj = branches.find(
                        (b) => b.id === txBranchFilter
                      );
                      const branchNameLabel =
                        txBranchFilter === "all"
                          ? "Semua Cabang"
                          : activeBranchObj?.nama_cabang ||
                            activeBranchObj?.kota ||
                            "Cabang";
                      const statusSuffix =
                        txStatusFilter !== "all" ? ` (${txStatusFilter})` : "";
                      showToast("Menyiapkan file Excel & tautan bukti...");
                      await exportTransactionsToExcel({
                        rentals: filteredRentals,
                        branches:
                          txBranchFilter === "all"
                            ? branches
                            : activeBranchObj
                            ? [activeBranchObj]
                            : branches,
                        filterLabel: `${branchNameLabel}${statusSuffix}`,
                      });
                      showToast(
                        `✓ Berhasil mengekspor ${filteredRentals.length} transaksi ke file Excel.`
                      );
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-white hover:bg-[#E8F2FF] border border-[#D2D2D7]/80 hover:border-[#0071E3]/40 disabled:opacity-45 disabled:cursor-not-allowed px-4 py-2.5 text-[12.5px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] shadow-2xs transition-all cursor-pointer"
                  >
                    <FileSpreadsheetIcon className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>Export Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingRental(null);
                      setRentalChatConvId(null);
                      setRentalModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-5 py-2.5 text-[12.5px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all cursor-pointer"
                  >
                    <PlusIcon className="h-3.5 w-3.5" />
                    <span>Tambah Transaksi</span>
                  </button>
                </div>
              </div>

              {/* Branch Filter Tabs (Compact on Mobile, Prominent on Desktop) */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setTxBranchFilter("all");
                    setTxPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 sm:gap-2 rounded-xl sm:rounded-2xl px-3 py-1.5 sm:px-5 sm:py-3 text-[11.5px] sm:text-[13px] font-bold transition-all cursor-pointer border ${
                    txBranchFilter === "all"
                      ? "bg-[#0071E3] text-white border-[#0071E3] shadow-sm shadow-[#0071E3]/25"
                      : "bg-white text-[#1D1D1F] border-[#D2D2D7]/70 hover:border-[#0071E3]/40 hover:bg-[#E8F2FF]/50"
                  }`}
                >
                  <span>Semua Cabang</span>
                  <span
                    className={`rounded-full px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[10.5px] font-bold ${
                      txBranchFilter === "all"
                        ? "bg-white/20 text-white"
                        : "bg-[#F5F5F7] text-[#6E6E73]"
                    }`}
                  >
                    {rentals.length}
                  </span>
                </button>
                {branches.map((b) => {
                  const active = txBranchFilter === b.id;
                  const archived = isBranchArchived(b);
                  const branchTxCount = rentals.filter(
                    (r) => r.branch_id === b.id
                  ).length;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setTxBranchFilter(active ? "all" : b.id);
                        setTxPage(1);
                      }}
                      className={`inline-flex items-center gap-1.5 sm:gap-2 rounded-xl sm:rounded-2xl px-3 py-1.5 sm:px-5 sm:py-3 text-[11.5px] sm:text-[13px] font-bold transition-all cursor-pointer border ${
                        active
                          ? "bg-[#0071E3] text-white border-[#0071E3] shadow-sm shadow-[#0071E3]/25"
                          : "bg-white text-[#1D1D1F] border-[#D2D2D7]/70 hover:border-[#0071E3]/40 hover:bg-[#E8F2FF]/50"
                      }`}
                    >
                      <span>
                        {getBranchDisplayName(b) || b.kota}
                        {archived ? " (Arsip)" : ""}
                      </span>
                      <span
                        className={`rounded-full px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[10.5px] font-bold ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-[#F5F5F7] text-[#6E6E73]"
                        }`}
                      >
                        {branchTxCount}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 4 KPI Cards for Transaksi (2x2 on Mobile, 4-Column on Desktop) */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[10.5px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">Unit Sedang Disewa</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <KeyIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {
                        filteredRentals.filter(
                          (r) => r.status_sewa === "sedang_disewa"
                        ).length
                      }
                    </span>
                    <span className="text-[11px] sm:text-[12.5px] text-[#86868B]">
                      Unit Aktif
                    </span>
                  </div>
                </div>

                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[10.5px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">PENDAPATAN CABANG</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <TrendingUpIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <p className="mt-2.5 sm:mt-3 text-[17px] sm:text-2xl lg:text-3xl font-bold text-[#1D1D1F] truncate">
                    {formatRupiah(
                      filteredRentals.reduce(
                        (s, r) => s + getRentalRecognizedIncome(r),
                        0
                      )
                    )}
                  </p>
                </div>

                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[10.5px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">JUMLAH TRANSAKSI</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <ReceiptIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {filteredRentals.length}
                    </span>
                    <span className="text-[11px] sm:text-[12.5px] text-[#86868B]">
                      Siklus Sewa
                    </span>
                  </div>
                </div>

                <div className="apple-card rounded-2xl sm:rounded-3xl bg-white p-3.5 sm:p-5">
                  <div className="flex items-center justify-between gap-1.5 text-[10.5px] sm:text-[14px] font-bold uppercase text-[#0071E3]">
                    <span className="leading-tight">UNIT TERSEDIA</span>
                    <span className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3]">
                      <CheckCircleIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-2xl sm:text-3xl font-bold text-[#1D1D1F]">
                      {
                        iphones.filter(
                          (u) =>
                            (txBranchFilter === "all" ||
                              u.branch_id === txBranchFilter) &&
                            u.status === "aktif" &&
                            !activeRentedIphoneIds.has(u.id)
                        ).length
                      }
                    </span>
                    <span className="text-[11px] sm:text-[12.5px] text-[#86868B]">
                      Siap Disewa
                    </span>
                  </div>
                </div>
              </div>

              {/* Search & Status Filter Dropdown */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    placeholder="Cari penyewa, WhatsApp, atau unit..."
                    className="w-full sm:w-72 rounded-full bg-white px-4 py-2.5 text-[12.5px] text-[#1D1D1F] border border-[#D2D2D7]/70 focus:border-[#0071E3] focus:outline-none"
                  />

                  <AdminDropdown
                    variant="pill"
                    value={txStatusFilter}
                    icon={<FilterIcon className="h-3.5 w-3.5" />}
                    onChange={(val) => setTxStatusFilter(val)}
                    options={[
                      { value: "all", label: "Filter Status: Semua" },
                      { value: "sedang_disewa", label: "Status: Sedang Disewa" },
                      {
                        value: "terjadwal",
                        label: "Status: Reservasi (Terjadwal)",
                      },
                      { value: "overdue", label: "Status: Terlambat" },
                      { value: "selesai", label: "Status: Selesai" },
                      { value: "dibatalkan", label: "Status: Dibatalkan" },
                    ]}
                  />
                </div>
              </div>

              {/* Table: Daftar Sewa Berjalan & Riwayat Transaksi */}
              <div className="apple-card rounded-3xl bg-white">
                <div className="p-5 border-b border-[#F5F5F7] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="inline-flex items-center gap-2 text-[15px] font-bold text-[#1D1D1F]">
                      <ClipboardListIcon className="h-4.5 w-4.5 text-[#0071E3]" />
                      <span>Daftar Sewa Berjalan &amp; Riwayat Transaksi</span>
                    </h3>
                    <span className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#6E6E73]">
                      {paginatedRentals.length} Ditampilkan dari{" "}
                      {filteredRentals.length}
                    </span>
                  </div>

                  <AdminDropdown
                    variant="pill"
                    align="right"
                    value={txPageSize}
                    onChange={(val) => {
                      setTxPageSize(val);
                      setTxPage(1);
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
                        <th className="py-3.5 px-5">CUSTOMER</th>
                        <th className="py-3.5 px-4">UNIT PERANGKAT</th>
                        <th className="py-3.5 px-4">DURASI &amp; TAGIHAN</th>
                        <th className="py-3.5 px-4">JADWAL PENGAMBILAN</th>
                        <th className="py-3.5 px-4">JADWAL PENGEMBALIAN</th>
                        <th className="py-3.5 px-4">STATUS</th>
                        <th className="py-3.5 px-4">SISA WAKTU</th>
                        <th className="py-3.5 px-5 text-right">AKSI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5F5F7] text-[12.5px]">
                      {paginatedRentals.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-12 text-center text-[#86868B]"
                          >
                            Tidak ada data transaksi yang ditemukan.
                          </td>
                        </tr>
                      ) : (
                        paginatedRentals.map((r) => {
                          const rem = getRentalRemainingInfo(r);
                          return (
                            <tr
                              key={r.id}
                              className="hover:bg-[#F5F5F7]/50 transition-colors"
                            >
                              <td className="py-4 px-5">
                                <div className="flex items-center gap-3">
                                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[11px] font-bold text-[#0071E3]">
                                    {getInitials(
                                      r.customers?.nama || "Customer"
                                    )}
                                  </span>
                                  <div>
                                    <p className="font-bold text-[#1D1D1F]">
                                      {r.customers?.nama || "-"}
                                    </p>
                                    <p className="text-[11px] text-[#86868B]">
                                      {r.customers?.no_whatsapp || "-"}
                                    </p>
                                  </div>
                                </div>
                              </td>

                              <td className="py-4 px-4">
                                <p className="font-bold text-[#1D1D1F]">
                                  {r.iphones?.nama_unit || "Unit iPhone"}
                                </p>
                                <p className="text-[11px] text-[#86868B]">
                                  {r.iphones?.storage} • {r.iphones?.warna} •{" "}
                                  {r.branches?.kota}
                                </p>
                              </td>

                              <td className="py-4 px-4">
                                {(() => {
                                  const { fineAmount } = extractRentalFine(r);
                                  const paidFine = getPaidFineAmount(r);
                                  const remainingFine = Math.max(
                                    0,
                                    fineAmount - paidFine
                                  );
                                  const cancelInfo =
                                    r.status_sewa === "dibatalkan"
                                      ? getRentalCancellationBreakdown(r)
                                      : null;
                                  const refundStatus =
                                    r.status_sewa === "dibatalkan"
                                      ? getRemainingCancelRefund(r)
                                      : null;
                                  const nominalDiskon =
                                    r.nominal_diskon !== null &&
                                    r.nominal_diskon !== undefined
                                      ? Number(r.nominal_diskon) || 0
                                      : 0;
                                  const rentalProofs = normalizeProofAttachments(
                                    r.bukti_pembayaran,
                                    "rental-proofs"
                                  );
                                  return (
                                    <>
                                      <p className="font-bold text-[#1D1D1F]">
                                        {r.price_variants?.nama_varian || "Paket"}
                                      </p>
                                      <p
                                        className={`text-[11px] font-semibold ${
                                          cancelInfo
                                            ? "text-[#86868B] line-through"
                                            : "text-[#0071E3]"
                                        }`}
                                      >
                                        {formatRupiah(r.total_bayar)} (
                                        {r.status_pembayaran.toUpperCase()})
                                      </p>
                                      {cancelInfo && cancelInfo.paidAmount > 0 && (
                                        <p className="mt-0.5 text-[10.5px] font-semibold text-emerald-700">
                                          Potongan 25%:{" "}
                                          {formatRupiah(cancelInfo.retainedFee)}
                                          {" • "}
                                          {refundStatus &&
                                          refundStatus.hakRefund > 0 ? (
                                            refundStatus.sisaRefund > 0 ? (
                                              <span className="text-red-600">
                                                Menunggu Refund{" "}
                                                {formatRupiah(
                                                  refundStatus.sisaRefund
                                                )}
                                              </span>
                                            ) : (
                                              <span className="text-teal-700">
                                                Refund Selesai (
                                                {formatRupiah(
                                                  refundStatus.sudahDirefund
                                                )}
                                                )
                                              </span>
                                            )
                                          ) : (
                                            <span className="text-[#86868B]">
                                              Tanpa Refund
                                            </span>
                                          )}
                                        </p>
                                      )}
                                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                        {nominalDiskon > 0 && !cancelInfo && (
                                          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                            Diskon {formatRupiah(nominalDiskon)}
                                          </span>
                                        )}
                                        {fineAmount > 0 && (
                                          <span
                                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                              remainingFine === 0
                                                ? "bg-teal-50 border-emerald-200 text-teal-700"
                                                : "bg-amber-50 border-amber-200 text-amber-800"
                                            }`}
                                          >
                                            + Denda {formatRupiah(fineAmount)}
                                            {remainingFine === 0
                                              ? " (Lunas)"
                                              : paidFine > 0
                                              ? ` (Sisa ${formatRupiah(remainingFine)})`
                                              : " (Belum Bayar)"}
                                          </span>
                                        )}
                                        {rentalProofs.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setViewingRentalProofs({
                                                title: `Bukti Pembayaran — ${
                                                  r.customers?.nama || "Penyewa"
                                                }`,
                                                subtitle: `${
                                                  r.iphones?.nama_unit || "Unit"
                                                } • ${formatRupiah(
                                                  r.total_bayar
                                                )} (${r.status_pembayaran.toUpperCase()})`,
                                                proofs: rentalProofs,
                                              })
                                            }
                                            className="inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-2 py-0.5 text-[10px] font-bold text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                                          >
                                            <CameraIcon className="h-3 w-3" />
                                            <span>
                                              {rentalProofs.length} Bukti
                                            </span>
                                          </button>
                                        )}
                                      </div>
                                    </>
                                  );
                                })()}
                              </td>

                              <td className="py-4 px-4 whitespace-nowrap">
                                <p className="font-semibold text-[#1D1D1F]">
                                  {formatShortDateId(r.tanggal_pengambilan)}
                                </p>
                                <p className="text-[11px] text-[#86868B]">
                                  {formatTimeShort(r.jam_pengambilan)}
                                </p>
                              </td>

                              <td className="py-4 px-4 whitespace-nowrap">
                                <p className="font-semibold text-[#1D1D1F]">
                                  {formatShortDateId(r.tanggal_pengembalian)}
                                </p>
                                <p className="text-[11px] text-[#86868B]">
                                  {formatTimeShort(r.jam_pengembalian)}
                                </p>
                              </td>

                              <td className="py-4 px-4">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold ${
                                    rem.isOverdue
                                      ? "bg-red-50 text-red-600"
                                      : r.status_sewa === "sedang_disewa"
                                      ? "bg-[#E8F2FF] text-[#0071E3]"
                                      : r.status_sewa === "terjadwal"
                                      ? "bg-amber-50 text-amber-700"
                                      : r.status_sewa === "selesai"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-gray-100 text-gray-500"
                                  }`}
                                >
                                  ●{" "}
                                  {rem.isOverdue
                                    ? "Terlambat"
                                    : r.status_sewa === "sedang_disewa"
                                    ? "Disewa"
                                    : r.status_sewa === "terjadwal"
                                    ? "Reservasi"
                                    : r.status_sewa === "selesai"
                                    ? "Selesai"
                                    : "Dibatalkan"}
                                </span>
                              </td>

                              <td className="py-4 px-4">
                                <p
                                  className={`text-[12px] font-bold ${
                                    rem.isOverdue
                                      ? "text-red-600"
                                      : "text-[#1D1D1F]"
                                  }`}
                                >
                                  {rem.label}
                                </p>
                                <p className="text-[10.5px] text-[#86868B]">
                                  {rem.subLabel}
                                </p>
                              </td>

                              <td className="py-4 px-5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRental(r);
                                      setRentalModalOpen(true);
                                    }}
                                    title="Detail & Update Transaksi"
                                    className="inline-flex items-center justify-center rounded-lg bg-[#E8F2FF] hover:bg-[#0071E3] p-1.5 text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                                  >
                                    <EditIcon className="h-3.5 w-3.5" />
                                  </button>
                                  {r.status_sewa === "terjadwal" && (
                                    <button
                                      type="button"
                                      onClick={() => handleCancelRental(r)}
                                      title="Batalkan Reservasi"
                                      className="inline-flex items-center justify-center rounded-lg bg-[#E8F2FF] hover:bg-red-500 p-1.5 text-[#0071E3] hover:text-white transition-colors cursor-pointer"
                                    >
                                      <TrashIcon className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                {filteredRentals.length > 0 && (
                  <div className="px-5 py-3.5 border-t border-[#F5F5F7] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#6E6E73]">
                    <span>
                      Menampilkan{" "}
                      <strong className="text-[#1D1D1F]">
                        {paginatedRentals.length}
                      </strong>{" "}
                      dari{" "}
                      <strong className="text-[#1D1D1F]">
                        {filteredRentals.length}
                      </strong>{" "}
                      riwayat transaksi
                    </span>

                    {!showAllTx && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeTxPage <= 1}
                          onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg bg-[#F5F5F7] px-3 py-1 text-[11.5px] font-semibold text-[#1D1D1F] disabled:opacity-40 cursor-pointer"
                        >
                          ‹
                        </button>
                        <span className="rounded-lg bg-[#0071E3] px-3 py-1 text-[11.5px] font-bold text-white">
                          {safeTxPage} / {totalTxPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeTxPage >= totalTxPages}
                          onClick={() =>
                            setTxPage((p) => Math.min(totalTxPages, p + 1))
                          }
                          className="rounded-lg bg-[#F5F5F7] px-3 py-1 text-[11.5px] font-semibold text-[#1D1D1F] disabled:opacity-40 cursor-pointer"
                        >
                          ›
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Section Bottom: Kalender Sewa Visual Unit (Reference Image 5) */}
              <div className="apple-card rounded-3xl bg-white p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
                      <CalendarIcon className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="text-[15.5px] font-bold text-[#1D1D1F]">
                        Kalender Sewa Visual Unit
                      </h3>
                    </div>
                  </div>

                  <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar max-w-full pb-0.5">
                    <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] px-2 sm:px-3 py-0.5 sm:py-1 text-[9.5px] sm:text-[10.5px] font-semibold text-[#0071E3]">
                      <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#0071E3]" />
                      Sedang Berjalan
                    </span>
                    <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] px-2 sm:px-3 py-0.5 sm:py-1 text-[9.5px] sm:text-[10.5px] font-semibold text-[#6E6E73]">
                      <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#86868B]" />
                      Reservasi
                    </span>
                    <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 sm:px-3 py-0.5 sm:py-1 text-[9.5px] sm:text-[10.5px] font-semibold text-emerald-700">
                      <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-emerald-600" />
                      Selesai
                    </span>
                    <div className="shrink-0 inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setTimelineStartOffset((o) => o - 7)}
                        className="rounded-lg bg-[#F5F5F7] hover:bg-[#E8F2FF] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10.5px] sm:text-xs font-bold cursor-pointer"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimelineStartOffset(0)}
                        className="whitespace-nowrap rounded-lg bg-[#F5F5F7] hover:bg-[#E8F2FF] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-semibold cursor-pointer"
                      >
                        Hari Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimelineStartOffset((o) => o + 7)}
                        className="rounded-lg bg-[#F5F5F7] hover:bg-[#E8F2FF] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10.5px] sm:text-xs font-bold cursor-pointer"
                      >
                        →
                      </button>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <div className="min-w-[820px] space-y-2.5">
                    {/* Header Row */}
                    <div className="grid grid-cols-[170px_1fr] gap-3 pb-2 border-b border-[#F5F5F7] text-[11px] font-semibold text-[#86868B] items-center">
                      <div>PERANGKAT</div>
                      <div className="grid grid-cols-7">
                        {timelineDays.map((d) => (
                          <div
                            key={d.dateStr}
                            className={`text-center ${
                              d.isToday ? "font-bold text-[#0071E3]" : ""
                            }`}
                          >
                            {d.label}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Rows for ALL Units in Branch + Moved Units with Historical Completed Rentals */}
                    <div className="max-h-[440px] overflow-y-auto custom-scrollbar space-y-2.5 pr-1">
                    {iphones
                      .filter((u) => {
                        const hasCalendarRentalInScope = rentals.some(
                          (r) =>
                            r.iphone_id === u.id &&
                            (txBranchFilter === "all" ||
                              r.branch_id === txBranchFilter) &&
                            (r.status_sewa === "sedang_disewa" ||
                              r.status_sewa === "terjadwal" ||
                              r.status_sewa === "selesai")
                        );
                        if (txBranchFilter === "all") {
                          return u.status !== "nonaktif" || hasCalendarRentalInScope;
                        }
                        if (u.branch_id === txBranchFilter) {
                          return u.status !== "nonaktif" || hasCalendarRentalInScope;
                        }
                        // Unit sudah dipindahkan ke cabang lain: tetap tampil sebagai arsip
                        // jika memiliki riwayat sewa yang tercatat di cabang ini
                        return hasCalendarRentalInScope;
                      })
                      .sort((a, b) => {
                        const aHas = rentals.some(
                          (r) =>
                            r.iphone_id === a.id &&
                            (txBranchFilter === "all" ||
                              r.branch_id === txBranchFilter) &&
                            (r.status_sewa === "sedang_disewa" ||
                              r.status_sewa === "terjadwal" ||
                              r.status_sewa === "selesai")
                        );
                        const bHas = rentals.some(
                          (r) =>
                            r.iphone_id === b.id &&
                            (txBranchFilter === "all" ||
                              r.branch_id === txBranchFilter) &&
                            (r.status_sewa === "sedang_disewa" ||
                              r.status_sewa === "terjadwal" ||
                              r.status_sewa === "selesai")
                        );
                        if (aHas !== bHas) return Number(bHas) - Number(aHas);
                        const aMoved =
                          txBranchFilter !== "all" && a.branch_id !== txBranchFilter;
                        const bMoved =
                          txBranchFilter !== "all" && b.branch_id !== txBranchFilter;
                        return Number(aMoved) - Number(bMoved);
                      })
                      .map((u) => {
                        const isMovedFromFilterBranch =
                          txBranchFilter !== "all" &&
                          u.branch_id !== txBranchFilter;
                        const movedDestinationKota = isMovedFromFilterBranch
                          ? branches.find((b) => b.id === u.branch_id)?.kota ||
                            "Cabang Lain"
                          : "";
                        const windowStart = timelineDays[0]?.dateStr || "";
                        const windowEnd =
                          timelineDays[timelineDays.length - 1]?.dateStr || "";

                        const parseDayDiff = (fromYmd: string, toYmd: string) => {
                          const [fy, fm, fd] = fromYmd.split("-").map(Number);
                          const [ty, tm, td] = toYmd.split("-").map(Number);
                          const fromUtc = Date.UTC(fy, (fm || 1) - 1, fd || 1);
                          const toUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
                          return (toUtc - fromUtc) / 86400000;
                        };

                        const parseHourFrac = (timeStr?: string | null) => {
                          if (!timeStr) return 0;
                          const [hh, mm] = timeStr.split(":").map(Number);
                          const h = Number.isFinite(hh)
                            ? Math.min(24, Math.max(0, hh))
                            : 0;
                          const m = Number.isFinite(mm)
                            ? Math.min(59, Math.max(0, mm))
                            : 0;
                          return (h + m / 60) / 24;
                        };

                        const rawBarItems = windowStart && windowEnd
                          ? rentals
                              .filter(
                                (r) =>
                                  r.iphone_id === u.id &&
                                  (txBranchFilter === "all" ||
                                    r.branch_id === txBranchFilter) &&
                                  (r.status_sewa === "sedang_disewa" ||
                                    r.status_sewa === "terjadwal" ||
                                    r.status_sewa === "selesai")
                              )
                              .map((r) => {
                                const start = String(
                                  r.tanggal_pengambilan
                                ).slice(0, 10);
                                const end = String(
                                  r.tanggal_pengembalian
                                ).slice(0, 10);
                                const startPos =
                                  parseDayDiff(windowStart, start) +
                                  parseHourFrac(r.jam_pengambilan);
                                const rawEndPos =
                                  parseDayDiff(windowStart, end) +
                                  parseHourFrac(r.jam_pengembalian);
                                const endPos =
                                  rawEndPos > startPos
                                    ? rawEndPos
                                    : startPos + 1 / 24;
                                const visStart = Math.max(0, startPos);
                                const visEnd = Math.min(7, endPos);
                                return {
                                  rental: r,
                                  start,
                                  end,
                                  startPos,
                                  endPos,
                                  visStart,
                                  visEnd,
                                  continuesLeft: startPos < 0,
                                  continuesRight: endPos > 7,
                                };
                              })
                              .filter((item) => item.visEnd > item.visStart)
                              .sort((a, b) => a.visStart - b.visStart)
                          : [];

                        // Greedy lane assignment: back-to-back non-overlapping rentals stay on lane 0 seamlessly;
                        // only genuinely overlapping intervals stack into separate lanes.
                        const laneEndTimes: number[] = [];
                        const unitRentals = rawBarItems.map((item) => {
                          let assignedLane = laneEndTimes.findIndex(
                            (laneEnd) => laneEnd <= item.visStart + 0.0001
                          );
                          if (assignedLane === -1) {
                            assignedLane = laneEndTimes.length;
                            laneEndTimes.push(item.visEnd);
                          } else {
                            laneEndTimes[assignedLane] = item.visEnd;
                          }
                          return { ...item, lane: assignedLane };
                        });
                        const totalLanes = Math.max(1, laneEndTimes.length);
                        const trackHeightPx =
                          totalLanes === 1 ? 48 : totalLanes * 44;

                        return (
                          <div
                            key={u.id}
                            className="grid grid-cols-[170px_1fr] gap-3 items-center py-1"
                          >
                            <div className="pr-2">
                              <p className="text-[12px] font-bold text-[#1D1D1F] truncate">
                                {u.nama_unit}
                              </p>
                              <p className="text-[10px] text-[#86868B] truncate">
                                {u.storage} • {u.warna}
                              </p>
                              {isMovedFromFilterBranch && (
                                <span
                                  title={`Unit saat ini berada di ${movedDestinationKota}. Riwayat sewa selesai tetap tercatat di cabang ini.`}
                                  className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[9px] font-bold text-amber-800 max-w-full truncate"
                                >
                                  ↪ Pindah ke {movedDestinationKota}
                                </span>
                              )}
                            </div>

                            {/* Unified Continuous 7-Day Track with Hour-Accurate Non-Overlapping Rental Bars */}
                            <div
                              style={{ height: `${trackHeightPx}px` }}
                              className="relative rounded-xl bg-[#F5F5F7]/70 border border-[#D2D2D7]/55 overflow-hidden"
                            >
                              {/* Continuous Backdrop Track (No Split Boxes) */}
                              <div className="grid grid-cols-7 h-full divide-x divide-[#D2D2D7]/40">
                                {timelineDays.map((day) => (
                                  <div
                                    key={day.dateStr}
                                    className={`h-full ${
                                      day.isToday ? "bg-[#E8F2FF]/35" : ""
                                    }`}
                                  />
                                ))}
                              </div>

                              {/* Hour-Accurate Continuous Rental Bars */}
                              {unitRentals.map((item) => {
                                const {
                                  rental,
                                  start,
                                  end,
                                  visStart,
                                  visEnd,
                                  continuesLeft,
                                  continuesRight,
                                  lane,
                                } = item;

                                const visSpan = visEnd - visStart;
                                const leftPct = (visStart / 7) * 100;
                                const widthPct = (visSpan / 7) * 100;
                                const isOngoing =
                                  rental.status_sewa === "sedang_disewa";
                                const isCompleted =
                                  rental.status_sewa === "selesai";

                                // Beri celah halus 3px jika ada sewa lain di lane sama tepat setelahnya
                                const hasAdjacentNext = unitRentals.some(
                                  (other) =>
                                    other.rental.id !== rental.id &&
                                    other.lane === lane &&
                                    other.visStart >= visEnd - 0.001 &&
                                    other.visStart - visEnd < 0.06
                                );

                                const laneHeightPct = 100 / totalLanes;
                                const topPct = lane * laneHeightPct;

                                return (
                                  <button
                                    key={rental.id}
                                    type="button"
                                    onClick={() => {
                                      setEditingRental(rental);
                                      setRentalModalOpen(true);
                                    }}
                                    title={`${
                                      rental.customers?.nama || "Penyewa"
                                    } (${
                                      isOngoing
                                        ? "Sedang Disewa"
                                        : isCompleted
                                        ? "Selesai"
                                        : "Reservasi"
                                    }) • ${formatShortDateId(
                                      start
                                    )} (${rental.jam_pengambilan.slice(
                                      0,
                                      5
                                    )}) – ${formatShortDateId(
                                      end
                                    )} (${rental.jam_pengembalian.slice(
                                      0,
                                      5
                                    )})`}
                                    style={{
                                      left: `${leftPct}%`,
                                      width: hasAdjacentNext
                                        ? `calc(${widthPct}% - 3px)`
                                        : `${widthPct}%`,
                                      top: `${topPct}%`,
                                      height:
                                        totalLanes > 1
                                          ? `calc(${laneHeightPct}% - 2px)`
                                          : "100%",
                                    }}
                                    className={`absolute z-10 px-2.5 py-1 flex items-center justify-between gap-1.5 text-left cursor-pointer transition-all hover:brightness-105 overflow-hidden ${
                                      continuesLeft
                                        ? "rounded-l-none"
                                        : "rounded-l-xl"
                                    } ${
                                      continuesRight
                                        ? "rounded-r-none"
                                        : "rounded-r-xl"
                                    } ${
                                      isOngoing
                                        ? "bg-[#0071E3] text-white"
                                        : isCompleted
                                        ? "bg-emerald-600 text-white"
                                        : "bg-[#E8F2FF] text-[#0071E3] ring-1 ring-inset ring-[#0071E3]/35"
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[10.5px] font-bold truncate leading-tight">
                                        {rental.customers?.nama || "Sewa"}
                                      </p>
                                      <p
                                        className={`text-[9px] truncate leading-tight mt-0.5 ${
                                          isOngoing || isCompleted
                                            ? "text-white/85"
                                            : "text-[#0071E3]/80"
                                        }`}
                                      >
                                        {rental.jam_pengambilan.slice(0, 5)} →{" "}
                                        {rental.jam_pengembalian.slice(0, 5)}
                                        {visSpan >= 1.4
                                          ? ` • ${
                                              isOngoing
                                                ? "Sedang Disewa"
                                                : isCompleted
                                                ? "Selesai"
                                                : "Reservasi"
                                            }`
                                          : ""}
                                      </p>
                                    </div>
                                    {visSpan >= 1.5 && (
                                      <span
                                        className={`shrink-0 rounded-full px-2 py-0.5 text-[8.5px] font-bold uppercase ${
                                          isOngoing || isCompleted
                                            ? "bg-white/20 text-white"
                                            : "bg-[#0071E3]/15 text-[#0071E3]"
                                        }`}
                                      >
                                        {formatShortDateId(start)} –{" "}
                                        {formatShortDateId(end)}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================================================
              TAB 5: ARUS KAS & LAPORAN KEUANGAN (Image 8)
             ================================================== */}
          {activeTab === "keuangan" && (
            <AdminKeuanganTab
              branches={branches}
              rentals={rentals}
              expenses={expenses}
              onAddExpense={() => {
                setEditingExpense(null);
                setExpenseModalOpen(true);
              }}
              onEditExpense={(exp) => {
                setEditingExpense(exp);
                setExpenseModalOpen(true);
              }}
              onDeleteExpense={handleDeleteExpense}
              onEditRental={(rental) => {
                setEditingRental(rental);
                setRentalChatConvId(null);
                setRentalModalOpen(true);
              }}
            />
          )}

          {/* ==================================================
              TAB 6: LIVE CHAT & SURVEI PENGUNJUNG
             ================================================== */}
          {activeTab === "live-chat" && (
            <AdminLiveChatTab
              adminPhone={admin.phone}
              onUnreadCountChange={setUnreadChatCount}
              onCreateRentalFromChat={(convId) => {
                setEditingRental(null);
                setRentalChatConvId(convId);
                setRentalModalOpen(true);
              }}
            />
          )}

          {/* ==================================================
              TAB 7: PROFIL ADMIN (Reference Image 10)
             ================================================== */}
          {activeTab === "profil" && (
            <AdminProfilTab
              admin={admin}
              branchesCount={branches.length}
              onProfileUpdated={(updated) => setAdmin(updated)}
              onLogout={handleLogout}
            />
          )}
        </div>
      </div>

      {/* ======================================================
          MODALS (CONNECTED DIRECTLY TO BACKEND APIs)
         ====================================================== */}
      <BranchModal
        open={branchModalOpen}
        initialBranch={editingBranch}
        existingBranches={branches}
        onClose={() => setBranchModalOpen(false)}
        onSaved={() => {
          showToast("✓ Data cabang berhasil disimpan ke database.");
          broadcastCatalogUpdate("branch-saved");
          fetchAllAdminData();
        }}
      />

      <IphoneUnitModal
        open={unitModalOpen}
        initialUnit={editingUnit}
        cloneFromUnit={cloningUnit}
        allUnits={iphones}
        branches={branches}
        defaultBranchId={
          selectedHubBranchId !== "all" ? selectedHubBranchId : undefined
        }
        existingVariants={priceVariants}
        onClose={() => {
          setUnitModalOpen(false);
          setCloningUnit(null);
        }}
        onSaved={() => {
          showToast("✓ Data unit iPhone & varian harga berhasil disimpan.");
          broadcastCatalogUpdate("unit-saved");
          fetchAllAdminData();
        }}
      />

      <RentalModal
        open={rentalModalOpen}
        initialRental={editingRental}
        branches={branches}
        iphones={iphones}
        priceVariants={priceVariants}
        customers={customers}
        defaultConversationId={rentalChatConvId}
        onClose={() => setRentalModalOpen(false)}
        onSaved={() => {
          showToast("✓ Data transaksi rental berhasil disimpan.");
          broadcastCatalogUpdate("rental-saved");
          fetchAllAdminData();
        }}
      />

      <ExpenseModal
        open={expenseModalOpen}
        initialExpense={editingExpense}
        branches={branches}
        onClose={() => setExpenseModalOpen(false)}
        onSaved={() => {
          showToast("✓ Catatan pengeluaran berhasil disimpan.");
          fetchAllAdminData();
        }}
      />

      <IphoneCatalogDetailModal
        open={Boolean(viewingCatalogUnit)}
        unit={viewingCatalogUnit}
        variants={priceVariants}
        onClose={() => setViewingCatalogUnit(null)}
      />

      <ProofGalleryModal
        open={Boolean(viewingRentalProofs)}
        title={viewingRentalProofs?.title || "Bukti Pembayaran"}
        subtitle={viewingRentalProofs?.subtitle}
        bucket="rental-proofs"
        proofs={viewingRentalProofs?.proofs || []}
        onClose={() => setViewingRentalProofs(null)}
      />

      <ConfirmActionModal
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title || ""}
        description={confirmDialog?.description || ""}
        confirmText={confirmDialog?.confirmText || "Ya, Lanjutkan"}
        variant={confirmDialog?.variant || "primary"}
        loading={confirmLoading}
        onConfirm={runConfirmedAction}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}

export default function AdminConsolePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] p-6">
          <div className="apple-card rounded-3xl bg-white p-10 text-center space-y-3">
            <p className="text-[14px] font-bold text-[#1D1D1F]">
              Memuat Admin Console Sewa iPhone...
            </p>
          </div>
        </div>
      }
    >
      <AdminConsoleContent />
    </Suspense>
  );
}
