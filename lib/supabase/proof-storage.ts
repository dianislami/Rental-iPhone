import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import type { ProofAttachment, ProofBucket } from "@/lib/admin-types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const MAX_PROOF_FILE_SIZE = 5 * 1024 * 1024; // 5 MB per gambar
export const MAX_PROOFS_PER_RECORD = 20;

export const ALLOWED_PROOF_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export function isValidProofBucket(value: unknown): value is ProofBucket {
  return value === "rental-proofs" || value === "expense-proofs";
}

function getBucketPrefix(bucket: ProofBucket): string {
  return bucket === "rental-proofs" ? "rentals" : "expenses";
}

/**
 * Validasi magic bytes asli file gambar agar file non-gambar yang diganti ekstensinya tetap ditolak.
 */
function detectImageMimeFromBuffer(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

function sanitizeFileName(rawName: string): string {
  const base = rawName
    .split(/[\\/]/)
    .pop()
    ?.replace(/[^\w.\-\s()]/g, "_")
    .trim();
  if (!base) return "bukti.jpg";
  return base.slice(0, 120);
}

export async function uploadProofFile(
  supabase: SupabaseServerClient,
  bucket: ProofBucket,
  file: File
): Promise<ProofAttachment> {
  const rawType = (file.type || "").toLowerCase();
  if (!ALLOWED_PROOF_MIME_TYPES.has(rawType)) {
    throw new Error(
      "Format gambar tidak didukung. Hanya menerima JPEG, JPG, PNG, atau WebP."
    );
  }

  if (file.size <= 0) {
    throw new Error("File gambar kosong atau rusak.");
  }

  if (file.size > MAX_PROOF_FILE_SIZE) {
    throw new Error("Ukuran setiap gambar maksimal 5 MB.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length <= 0 || buffer.length > MAX_PROOF_FILE_SIZE) {
    throw new Error("Ukuran gambar tidak valid atau melebihi 5 MB.");
  }

  const detectedMime = detectImageMimeFromBuffer(buffer);
  if (!detectedMime) {
    throw new Error(
      "Isi file bukan gambar JPEG, PNG, atau WebP yang valid."
    );
  }

  const extension =
    detectedMime === "image/jpeg"
      ? "jpg"
      : detectedMime === "image/png"
      ? "png"
      : "webp";

  const prefix = getBucketPrefix(bucket);
  const filePath = `${prefix}/${randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(filePath, buffer, {
      contentType: detectedMime,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      `Gagal mengunggah gambar bukti ke Storage: ${uploadError.message}`
    );
  }

  return {
    path: filePath,
    bucket,
    name: sanitizeFileName(file.name || `bukti.${extension}`),
    mime_type: detectedMime,
    size: buffer.length,
    uploaded_at: new Date().toISOString(),
  };
}

export async function removeProofFiles(
  supabase: SupabaseServerClient,
  bucket: ProofBucket,
  paths: string[]
): Promise<void> {
  const prefix = `${getBucketPrefix(bucket)}/`;
  const validPaths = Array.from(
    new Set(
      paths
        .map((p) => (typeof p === "string" ? p.trim() : ""))
        .filter((p) => p.length > 0 && !p.includes("..") && p.startsWith(prefix))
    )
  );

  if (validPaths.length === 0) return;

  const { error } = await supabase.storage.from(bucket).remove(validPaths);
  if (error) {
    console.error(`REMOVE PROOF FILES ERROR (${bucket}):`, error.message);
  }
}

export async function createProofSignedUrls(
  supabase: SupabaseServerClient,
  bucket: ProofBucket,
  paths: string[],
  expiresInSeconds = 3600
): Promise<Record<string, string>> {
  const uniquePaths = Array.from(
    new Set(
      paths
        .map((p) => (typeof p === "string" ? p.trim() : ""))
        .filter((p) => p.length > 0 && !p.includes(".."))
    )
  ).slice(0, 50);

  if (uniquePaths.length === 0) return {};

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(uniquePaths, expiresInSeconds);

  if (error || !data) {
    throw new Error(
      `Gagal membuat tautan akses gambar bukti: ${
        error?.message || "Unknown error"
      }`
    );
  }

  const urlMap: Record<string, string> = {};
  for (const item of data) {
    if (item.path && item.signedUrl) {
      urlMap[item.path] = item.signedUrl;
    }
  }
  return urlMap;
}

/**
 * Memvalidasi & menormalisasi array JSONB bukti sebelum disimpan ke database.
 */
export function sanitizeProofAttachmentsPayload(
  raw: unknown,
  expectedBucket: ProofBucket
): { valid: true; data: ProofAttachment[] } | { valid: false; message: string } {
  if (raw === undefined || raw === null) {
    return { valid: true, data: [] };
  }

  if (!Array.isArray(raw)) {
    return {
      valid: false,
      message: "Data bukti harus berupa array gambar yang valid.",
    };
  }

  if (raw.length > MAX_PROOFS_PER_RECORD) {
    return {
      valid: false,
      message: `Maksimal ${MAX_PROOFS_PER_RECORD} gambar bukti per catatan.`,
    };
  }

  const prefix = `${getBucketPrefix(expectedBucket)}/`;
  const cleaned: ProofAttachment[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return {
        valid: false,
        message: "Format metadata gambar bukti tidak valid.",
      };
    }

    const obj = item as Record<string, unknown>;
    const path = typeof obj.path === "string" ? obj.path.trim() : "";
    if (!path || path.includes("..") || !path.startsWith(prefix)) {
      return {
        valid: false,
        message: "Storage path gambar bukti tidak valid.",
      };
    }

    if (seen.has(path)) continue;
    seen.add(path);

    const mimeRaw =
      typeof obj.mime_type === "string"
        ? obj.mime_type.trim().toLowerCase()
        : "image/jpeg";
    if (!ALLOWED_PROOF_MIME_TYPES.has(mimeRaw)) {
      return {
        valid: false,
        message: "Tipe gambar bukti tidak diizinkan.",
      };
    }

    const sizeNum =
      typeof obj.size === "number" && Number.isFinite(obj.size)
        ? Math.round(obj.size)
        : 0;
    if (sizeNum < 0 || sizeNum > MAX_PROOF_FILE_SIZE) {
      return {
        valid: false,
        message: "Ukuran file bukti tidak valid atau melebihi 5 MB.",
      };
    }

    cleaned.push({
      path,
      bucket: expectedBucket,
      name:
        typeof obj.name === "string" && obj.name.trim()
          ? sanitizeFileName(obj.name)
          : path.split("/").pop() || "bukti.jpg",
      mime_type: mimeRaw === "image/jpg" ? "image/jpeg" : mimeRaw,
      size: sizeNum,
      uploaded_at:
        typeof obj.uploaded_at === "string" && obj.uploaded_at.trim()
          ? obj.uploaded_at.trim()
          : new Date().toISOString(),
    });
  }

  return { valid: true, data: cleaned };
}
