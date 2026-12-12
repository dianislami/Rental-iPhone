"use client";

import React from "react";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CheckIcon,
  LogOutIcon,
  TrashIcon,
} from "@/components/ui/Icons";

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: "primary" | "warning" | "danger" | "logout";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmText = "Ya, Lanjutkan",
  cancelText = "Batal",
  variant = "primary",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  const isDanger = variant === "danger" || variant === "logout";
  const isWarning = variant === "warning";

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 backdrop-blur-sm p-4 overflow-hidden">
      <div className="relative w-full max-w-md rounded-[28px] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.2)] border border-[#D2D2D7]/70 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Top Fixed Bar with Close X */}
        <div className="px-6 pt-5 pb-3 flex items-start justify-between gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              variant === "danger"
                ? "bg-red-500/12 text-red-600"
                : isWarning
                ? "bg-amber-500/15 text-amber-600"
                : "bg-[#E8F2FF] text-[#0071E3]"
            }`}
          >
            {variant === "logout" ? (
              <LogOutIcon className="h-6 w-6" />
            ) : variant === "danger" ? (
              <TrashIcon className="h-6 w-6" />
            ) : isWarning ? (
              <AlertTriangleIcon className="h-6 w-6" />
            ) : (
              <CheckCircleIcon className="h-6 w-6" />
            )}
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Tutup konfirmasi"
            className="shrink-0 flex h-8 w-8 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="px-6 pb-5 space-y-2.5">
          <h3 className="text-lg font-bold text-[#1D1D1F]">{title}</h3>
          <div className="text-[13px] leading-relaxed text-[#6E6E73]">
            {description}
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="px-6 py-4 bg-[#F5F5F7]/70 border-t border-[#F5F5F7] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-full bg-white hover:bg-[#E5E5EA] border border-[#D2D2D7]/70 px-5 py-2.5 text-[12.5px] font-semibold text-[#1D1D1F] transition-colors cursor-pointer"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-[12.5px] font-semibold text-white shadow-sm transition-all cursor-pointer disabled:opacity-50 ${
              isDanger
                ? "bg-red-600 hover:bg-red-700 shadow-red-600/20"
                : isWarning
                ? "bg-amber-500 hover:bg-amber-600 shadow-amber-500/25"
                : "bg-[#0071E3] hover:bg-[#0077ED] shadow-[#0071E3]/25"
            }`}
          >
            {variant === "logout" ? (
              <LogOutIcon className="h-3.5 w-3.5" />
            ) : variant === "danger" ? (
              <TrashIcon className="h-3.5 w-3.5" />
            ) : (
              <CheckIcon className="h-3.5 w-3.5" />
            )}
            <span>{loading ? "Memproses..." : confirmText}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export interface NotificationPopupProps {
  message: string | null;
  type?: "success" | "error" | "info";
  onClose: () => void;
}

export function NotificationPopup({
  message,
  type,
  onClose,
}: NotificationPopupProps) {
  if (!message) return null;

  const isError =
    type === "error" ||
    message.toLowerCase().includes("gagal") ||
    message.includes("⚠️");

  const cleanText = message.replace(/^[✓⚠️]+\s*/, "");

  return (
    <div className="fixed top-5 right-5 z-[90] max-w-md w-[calc(100%-2.5rem)] sm:w-auto">
      <div
        className={`flex items-start gap-3.5 rounded-2xl bg-white/95 backdrop-blur-xl p-4 shadow-[0_16px_48px_rgba(0,0,0,0.14)] border ${
          isError ? "border-red-200" : "border-[#0071E3]/30"
        }`}
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            isError
              ? "bg-red-50 text-red-600"
              : "bg-[#E8F2FF] text-[#0071E3]"
          }`}
        >
          {isError ? (
            <AlertTriangleIcon className="h-4.5 w-4.5" />
          ) : (
            <CheckCircleIcon className="h-4.5 w-4.5" />
          )}
        </span>

        <div className="flex-1 min-w-0 pr-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0071E3]">
            {isError ? "Pemberitahuan Sistem" : "Berhasil"}
          </p>
          <p className="text-[13px] font-semibold text-[#1D1D1F] mt-0.5 leading-snug">
            {cleanText}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="shrink-0 flex h-7 w-7 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer text-xs"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
