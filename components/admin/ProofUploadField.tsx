"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangleIcon,
  CameraIcon,
  EyeIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/ui/Icons";
import type { ProofAttachment, ProofBucket } from "@/lib/admin-types";

export const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_PROOF_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export interface PendingProofFile {
  id: string;
  file: File;
  previewUrl: string;
}

export function formatFileSizeShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isAllowedImageFile(file: File): boolean {
  const mime = (file.type || "").toLowerCase();
  if (ALLOWED_PROOF_MIMES.has(mime)) return true;
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  return ["jpg", "jpeg", "png", "webp"].includes(ext);
}

/**
 * Menghapus file yang baru terunggah jika terjadi kegagalan agar tidak meninggalkan file yatim.
 */
export async function rollbackUploadedProofFiles(
  bucket: ProofBucket,
  paths: string[]
): Promise<void> {
  if (paths.length === 0) return;
  try {
    await fetch("/api/proofs", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket, paths }),
    });
  } catch {
    // Abaikan error jaringan sekunder saat rollback
  }
}

/**
 * Mengunggah beberapa file bukti secara berurutan ke bucket private dengan rollback otomatis
 * apabila salah satu file gagal diunggah.
 */
export async function uploadPendingProofFilesWithRollback(
  bucket: ProofBucket,
  pendingFiles: PendingProofFile[]
): Promise<ProofAttachment[]> {
  if (pendingFiles.length === 0) return [];

  const uploaded: ProofAttachment[] = [];

  for (const item of pendingFiles) {
    try {
      const formData = new FormData();
      formData.append("bucket", bucket);
      formData.append("file", item.file);

      const res = await fetch("/api/proofs", {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success || !json?.data) {
        await rollbackUploadedProofFiles(
          bucket,
          uploaded.map((u) => u.path)
        );
        throw new Error(
          json?.message ||
            `Gagal mengunggah gambar "${item.file.name}".`
        );
      }

      uploaded.push(json.data as ProofAttachment);
    } catch (err) {
      if (uploaded.length > 0) {
        await rollbackUploadedProofFiles(
          bucket,
          uploaded.map((u) => u.path)
        );
      }
      throw err instanceof Error
        ? err
        : new Error(`Gagal mengunggah gambar "${item.file.name}".`);
    }
  }

  return uploaded;
}

interface LightboxItem {
  key: string;
  src: string;
  name: string;
  size: number;
  isNew: boolean;
}

interface ProofUploadFieldProps {
  bucket: ProofBucket;
  label: string;
  helperText?: string;
  existingProofs: ProofAttachment[];
  onRemoveExisting: (path: string) => void;
  pendingFiles: PendingProofFile[];
  onAddFiles: (newFiles: PendingProofFile[]) => void;
  onRemovePending: (id: string) => void;
  disabled?: boolean;
}

export function ProofUploadField({
  bucket,
  label,
  helperText,
  existingProofs,
  onRemoveExisting,
  pendingFiles,
  onAddFiles,
  onRemovePending,
  disabled = false,
}: ProofUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loadingUrls, setLoadingUrls] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const existingPathsKey = useMemo(
    () => existingProofs.map((p) => p.path).join("|"),
    [existingProofs]
  );

  // Muat Signed URL untuk seluruh gambar bukti tersimpan dari bucket private
  useEffect(() => {
    const paths = existingPathsKey ? existingPathsKey.split("|") : [];
    if (paths.length === 0) return;

    let cancelled = false;

    async function fetchSigned() {
      setLoadingUrls(true);
      try {
        const res = await fetch("/api/proofs/signed-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bucket, paths }),
        });
        const json = await res.json().catch(() => null);
        if (!cancelled && res.ok && json?.success && json.urls) {
          setSignedUrls((prev) => ({ ...prev, ...json.urls }));
        }
      } catch {
        // Biarkan fallback placeholder tampil jika offline sementara
      } finally {
        if (!cancelled) setLoadingUrls(false);
      }
    }

    fetchSigned();
    return () => {
      cancelled = true;
    };
  }, [bucket, existingPathsKey]);

  const allPreviewItems: LightboxItem[] = useMemo(() => {
    const existingItems: LightboxItem[] = existingProofs.map((p) => ({
      key: `saved:${p.path}`,
      src: signedUrls[p.path] || "",
      name: p.name,
      size: p.size,
      isNew: false,
    }));
    const pendingItems: LightboxItem[] = pendingFiles.map((pf) => ({
      key: `pending:${pf.id}`,
      src: pf.previewUrl,
      name: pf.file.name,
      size: pf.file.size,
      isNew: true,
    }));
    return [...existingItems, ...pendingItems];
  }, [existingProofs, pendingFiles, signedUrls]);

  // Tutup lightbox dengan Escape & navigasi panah kiri/kanan
  useEffect(() => {
    if (lightboxIdx === null) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLightboxIdx(null);
      } else if (e.key === "ArrowRight") {
        setLightboxIdx((prev) =>
          prev === null
            ? null
            : (prev + 1) % Math.max(1, allPreviewItems.length)
        );
      } else if (e.key === "ArrowLeft") {
        setLightboxIdx((prev) =>
          prev === null
            ? null
            : (prev - 1 + Math.max(1, allPreviewItems.length)) %
              Math.max(1, allPreviewItems.length)
        );
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIdx, allPreviewItems.length]);

  function processFileList(files: FileList | File[]) {
    const arr = Array.from(files);
    if (arr.length === 0) return;

    const accepted: PendingProofFile[] = [];
    const rejectedReasons: string[] = [];

    for (const file of arr) {
      if (!isAllowedImageFile(file)) {
        rejectedReasons.push(
          `"${file.name}" ditolak (hanya JPEG, JPG, PNG, atau WebP).`
        );
        continue;
      }
      if (file.size <= 0) {
        rejectedReasons.push(`"${file.name}" kosong atau tidak valid.`);
        continue;
      }
      if (file.size > MAX_PROOF_BYTES) {
        rejectedReasons.push(
          `"${file.name}" melebihi batas 5 MB (${formatFileSizeShort(
            file.size
          )}).`
        );
        continue;
      }

      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      accepted.push({
        id,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (rejectedReasons.length > 0) {
      setLocalError(rejectedReasons.join(" "));
    } else {
      setLocalError(null);
    }

    if (accepted.length > 0) {
      onAddFiles(accepted);
    }
  }

  const totalCount = existingProofs.length + pendingFiles.length;
  const activeLightboxItem =
    lightboxIdx !== null ? allPreviewItems[lightboxIdx] || null : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-[10.5px] font-bold uppercase tracking-widest text-[#86868B]">
          {label}{" "}
          <span className="font-normal normal-case tracking-normal text-[#86868B]">
            (Opsional)
          </span>
        </label>
        {totalCount > 0 && (
          <span className="rounded-full bg-[#E8F2FF] px-2.5 py-0.5 text-[10.5px] font-bold text-[#0071E3]">
            {existingProofs.length > 0 && `${existingProofs.length} Tersimpan`}
            {existingProofs.length > 0 && pendingFiles.length > 0 && " • "}
            {pendingFiles.length > 0 && `${pendingFiles.length} Baru`}
          </span>
        )}
      </div>

      {/* Unified Dropzone Container (Preview gambar tampil langsung di dalam div ini) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (!disabled && e.dataTransfer.files?.length) {
            processFileList(e.dataTransfer.files);
          }
        }}
        onClick={() => {
          if (!disabled && totalCount === 0) inputRef.current?.click();
        }}
        className={`rounded-2xl border-2 border-dashed transition-all ${
          totalCount === 0 ? "px-4 py-5 text-center" : "p-3.5"
        } ${
          disabled
            ? "opacity-50 cursor-not-allowed bg-[#F5F5F7] border-[#D2D2D7]/60"
            : isDragOver
            ? "border-[#0071E3] bg-[#E8F2FF]/70"
            : totalCount === 0
            ? "border-[#D2D2D7]/80 bg-[#F5F5F7] hover:border-[#0071E3]/60 hover:bg-[#E8F2FF]/35 cursor-pointer"
            : "border-[#D2D2D7]/80 bg-[#F5F5F7]"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/jpg,image/png,image/webp"
          disabled={disabled}
          onChange={(e) => {
            if (e.target.files?.length) {
              processFileList(e.target.files);
            }
            e.target.value = "";
          }}
          className="hidden"
        />

        {totalCount === 0 ? (
          <div className="flex flex-col items-center gap-1.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F2FF] text-[#0071E3]">
              <CameraIcon className="h-4.5 w-4.5" />
            </span>
            <p className="text-[12.5px] font-semibold text-[#1D1D1F]">
              Pilih atau tarik gambar bukti
            </p>
            <p className="text-[11px] text-[#86868B]">
              {helperText ||
                "Format JPEG, JPG, PNG, atau WebP • Maksimal 5 MB per gambar"}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Grid Preview Gambar di dalam Container */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {existingProofs.map((proof, idx) => {
                const signedSrc = signedUrls[proof.path];
                return (
                  <div
                    key={proof.path}
                    className="group relative rounded-2xl bg-white border border-[#D2D2D7]/70 overflow-hidden shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxIdx(idx);
                      }}
                      className="block w-full aspect-square bg-[#F5F5F7] overflow-hidden cursor-pointer relative"
                      title="Klik untuk memperbesar gambar bukti"
                    >
                      {signedSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={signedSrc}
                          alt={proof.name}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="h-full w-full flex flex-col items-center justify-center gap-1 text-[10.5px] text-[#86868B] p-2">
                          <CameraIcon className="h-5 w-5 opacity-50" />
                          <span>{loadingUrls ? "Memuat..." : "Bukti"}</span>
                        </div>
                      )}
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[9px] font-bold text-white shadow-2xs">
                        Tersimpan
                      </span>
                    </button>

                    {!disabled && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveExisting(proof.path);
                        }}
                        title="Hapus gambar bukti ini"
                        aria-label={`Hapus ${proof.name}`}
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 hover:bg-red-600 text-white transition-colors cursor-pointer"
                      >
                        <TrashIcon className="h-3 w-3" />
                      </button>
                    )}

                    <div className="px-2 py-1.5 bg-white border-t border-[#D2D2D7]/50">
                      <p className="text-[10px] font-semibold text-[#1D1D1F] truncate">
                        {proof.name}
                      </p>
                      {proof.size > 0 && (
                        <p className="text-[9.5px] text-[#86868B]">
                          {formatFileSizeShort(proof.size)}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}

              {pendingFiles.map((pf, pIdx) => {
                const globalIdx = existingProofs.length + pIdx;
                return (
                  <div
                    key={pf.id}
                    className="group relative rounded-2xl bg-white border border-[#0071E3]/45 overflow-hidden shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxIdx(globalIdx);
                      }}
                      className="block w-full aspect-square bg-[#F5F5F7] overflow-hidden cursor-pointer relative"
                      title="Klik untuk memperbesar preview"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pf.previewUrl}
                        alt={pf.file.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-[#0071E3] px-2 py-0.5 text-[9px] font-bold text-white shadow-2xs">
                        Baru
                      </span>
                    </button>

                    {!disabled && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemovePending(pf.id);
                        }}
                        title="Batalkan gambar ini"
                        aria-label={`Hapus ${pf.file.name}`}
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 hover:bg-red-600 text-white transition-colors cursor-pointer"
                      >
                        <TrashIcon className="h-3 w-3" />
                      </button>
                    )}

                    <div className="px-2 py-1.5 bg-white border-t border-[#D2D2D7]/50">
                      <p className="text-[10px] font-semibold text-[#1D1D1F] truncate">
                        {pf.file.name}
                      </p>
                      <p className="text-[9.5px] text-[#86868B]">
                        {formatFileSizeShort(pf.file.size)}
                      </p>
                    </div>
                  </div>
                );
              })}

              {!disabled && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    inputRef.current?.click();
                  }}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#D2D2D7]/80 bg-white hover:border-[#0071E3] hover:bg-[#E8F2FF]/45 min-h-[118px] text-[#6E6E73] hover:text-[#0071E3] transition-all cursor-pointer"
                >
                  <PlusIcon className="h-4.5 w-4.5" />
                  <span className="text-[10.5px] font-semibold">
                    Tambah Foto
                  </span>
                </button>
              )}
            </div>

            <p className="text-[10.5px] text-[#86868B] text-center">
              Klik gambar untuk memperbesar
            </p>
          </div>
        )}
      </div>

      {localError && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[11.5px] text-red-700">
          <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{localError}</span>
        </div>
      )}

      {/* Lightbox Full-Size Preview */}
      {activeLightboxItem && lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setLightboxIdx(null)}
        >
          <div
            className="relative w-full max-w-3xl rounded-3xl bg-[#11131A] border border-white/15 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-white truncate">
                  {activeLightboxItem.name}
                </p>
                <p className="text-[11px] text-white/65">
                  Gambar {lightboxIdx + 1} dari {allPreviewItems.length}
                  {activeLightboxItem.size > 0
                    ? ` • ${formatFileSizeShort(activeLightboxItem.size)}`
                    : ""}
                  {activeLightboxItem.isNew ? " • Belum disimpan" : " • Tersimpan"}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeLightboxItem.src && (
                  <a
                    href={activeLightboxItem.src}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11.5px] font-semibold text-white transition-colors"
                  >
                    Buka Asli ↗
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxIdx(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="relative flex items-center justify-center bg-black/50 min-h-[280px] max-h-[72vh] p-4">
              {activeLightboxItem.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeLightboxItem.src}
                  alt={activeLightboxItem.name}
                  className="max-h-[66vh] max-w-full object-contain rounded-xl"
                />
              ) : (
                <p className="text-sm text-white/70">
                  Memuat gambar dari penyimpanan private...
                </p>
              )}

              {allPreviewItems.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIdx(
                        (lightboxIdx - 1 + allPreviewItems.length) %
                          allPreviewItems.length
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 hover:bg-black/85 text-white text-lg cursor-pointer"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIdx((lightboxIdx + 1) % allPreviewItems.length)
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 hover:bg-black/85 text-white text-lg cursor-pointer"
                  >
                    ›
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ======================================================
// STANDALONE GALLERY MODAL UNTUK MELIHAT BUKTI DARI TABEL
// ======================================================
interface ProofGalleryModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  bucket: ProofBucket;
  proofs: ProofAttachment[];
  onClose: () => void;
}

export function ProofGalleryModal({
  open,
  title,
  subtitle,
  bucket,
  proofs,
  onClose,
}: ProofGalleryModalProps) {
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const pathsKey = useMemo(() => proofs.map((p) => p.path).join("|"), [proofs]);

  useEffect(() => {
    if (!open || !pathsKey) return;
    let cancelled = false;
    const paths = pathsKey.split("|");

    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/proofs/signed-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bucket, paths }),
        });
        const json = await res.json().catch(() => null);
        if (!cancelled) {
          if (res.ok && json?.success && json.urls) {
            setSignedUrls(json.urls);
          } else {
            setErrorMsg(json?.message || "Gagal memuat gambar bukti.");
          }
        }
      } catch {
        if (!cancelled) {
          setErrorMsg("Gagal terhubung ke server untuk memuat bukti.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [open, bucket, pathsKey]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && proofs.length > 1) {
        setActiveIdx((prev) => (prev + 1) % proofs.length);
      } else if (e.key === "ArrowLeft" && proofs.length > 1) {
        setActiveIdx((prev) => (prev - 1 + proofs.length) % proofs.length);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, proofs.length]);

  if (!open) return null;

  const safeIdx = Math.min(activeIdx, Math.max(0, proofs.length - 1));
  const currentProof = proofs[safeIdx] || null;
  const currentUrl = currentProof ? signedUrls[currentProof.path] : "";

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[28px] bg-white shadow-2xl border border-[#D2D2D7]/70 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-6 py-4 border-b border-[#F5F5F7] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3]">
              <EyeIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[15.5px] font-bold text-[#1D1D1F] truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="text-[11.5px] text-[#6E6E73] truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup galeri bukti"
            className="shrink-0 flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8F2FF] hover:text-[#0071E3] transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-red-700">
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {proofs.length === 0 ? (
            <div className="rounded-2xl bg-[#F5F5F7] p-8 text-center text-[13px] text-[#86868B]">
              Belum ada gambar bukti yang dilampirkan.
            </div>
          ) : (
            <>
              <div className="relative rounded-2xl bg-[#0F1117] border border-[#D2D2D7]/40 flex items-center justify-center min-h-[260px] max-h-[54vh] overflow-hidden p-3">
                {loading && !currentUrl ? (
                  <div className="flex flex-col items-center gap-2 text-white/75 text-[12.5px]">
                    <div className="h-7 w-7 rounded-full border-2 border-[#0071E3] border-t-transparent animate-spin" />
                    <span>Memuat gambar bukti...</span>
                  </div>
                ) : currentUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentUrl}
                    alt={currentProof?.name || "Bukti"}
                    className="max-h-[48vh] max-w-full object-contain rounded-xl"
                  />
                ) : (
                  <p className="text-[12.5px] text-white/65">
                    Gambar tidak dapat dimuat.
                  </p>
                )}

                {proofs.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveIdx(
                          (safeIdx - 1 + proofs.length) % proofs.length
                        )
                      }
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 hover:bg-black/85 text-white text-lg cursor-pointer"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveIdx((safeIdx + 1) % proofs.length)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 hover:bg-black/85 text-white text-lg cursor-pointer"
                    >
                      ›
                    </button>
                  </>
                )}
              </div>

              {currentProof && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="min-w-0">
                    <p className="font-bold text-[#1D1D1F] truncate">
                      {currentProof.name}
                    </p>
                    <p className="text-[11px] text-[#86868B]">
                      Bukti {safeIdx + 1} dari {proofs.length}
                      {currentProof.size > 0
                        ? ` • ${formatFileSizeShort(currentProof.size)}`
                        : ""}
                    </p>
                  </div>
                  {currentUrl && (
                    <a
                      href={currentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#0071E3] hover:text-white transition-colors"
                    >
                      Buka Ukuran Penuh ↗
                    </a>
                  )}
                </div>
              )}

              {proofs.length > 1 && (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 pt-1">
                  {proofs.map((p, idx) => {
                    const active = idx === safeIdx;
                    const thumbUrl = signedUrls[p.path];
                    return (
                      <button
                        key={p.path}
                        type="button"
                        onClick={() => setActiveIdx(idx)}
                        className={`aspect-square rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-[#F5F5F7] ${
                          active
                            ? "border-[#0071E3] ring-2 ring-[#0071E3]/25"
                            : "border-transparent opacity-70 hover:opacity-100"
                        }`}
                      >
                        {thumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbUrl}
                            alt={p.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-[10px] text-[#86868B]">
                            #{idx + 1}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
