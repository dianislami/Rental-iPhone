"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  ShieldCheckIcon,
} from "@/components/ui/Icons";

const MIN_PASSWORD_LENGTH = 6;

interface VerifyResponsePayload {
  ok: boolean;
  email?: string;
  message?: string;
  supabaseError?: string;
}

// Deduplikasi request verifikasi recovery sekali pakai agar aman di React StrictMode
const recoveryVerifyCache = new Map<string, Promise<VerifyResponsePayload>>();

function getAdminLoginDestination(withResetSuccess = false): string {
  const suffix = withResetSuccess ? "?reset=success" : "";
  if (
    typeof window !== "undefined" &&
    window.location.hostname === "admin.sewaiphoneaceh.com"
  ) {
    return `/${suffix}`;
  }
  return `/admin${suffix}`;
}

function parseUrlHashParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  const raw = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  return new URLSearchParams(raw);
}

function mapRedirectErrorMessage(
  errorCode?: string | null,
  errorDesc?: string | null
): string {
  const combined = `${errorCode || ""} ${errorDesc || ""}`.toLowerCase();

  if (combined.includes("otp_expired") || combined.includes("expired")) {
    return "Tautan reset password sudah kedaluwarsa. Silakan minta tautan reset baru.";
  }

  if (combined.includes("access_denied")) {
    return "Akses tautan pemulihan ditolak atau tautan sudah pernah digunakan. Silakan minta tautan reset baru.";
  }

  return "Tautan pemulihan password tidak valid. Silakan minta tautan reset baru.";
}

function verifyRecoveryOnce(
  cacheKey: string,
  payload: Record<string, string>
): Promise<VerifyResponsePayload> {
  const cached = recoveryVerifyCache.get(cacheKey);
  if (cached) return cached;

  const task = (async (): Promise<VerifyResponsePayload> => {
    try {
      const res = await fetch("/api/auth/reset-password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        return {
          ok: false,
          message:
            json?.message ||
            "Sesi pemulihan tidak valid atau sudah kedaluwarsa. Silakan minta tautan reset baru.",
          supabaseError:
            typeof json?.supabaseError === "string"
              ? json.supabaseError
              : undefined,
        };
      }

      return {
        ok: true,
        email: json.data?.email || "",
      };
    } catch {
      return {
        ok: false,
        message:
          "Gagal terhubung ke server saat memverifikasi tautan pemulihan. Periksa koneksi internet Anda.",
      };
    }
  })();

  recoveryVerifyCache.set(cacheKey, task);
  return task;
}

type ResetStage = "verifying" | "ready" | "invalid" | "success";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [stage, setStage] = useState<ResetStage>("verifying");
  const [stageError, setStageError] = useState<string>(
    "Tautan reset password tidak valid atau sudah kedaluwarsa."
  );
  const [stageErrorDetail, setStageErrorDetail] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string>("");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorDetail, setFormErrorDetail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const codeParam = searchParams.get("code");
  const flowIdParam = searchParams.get("sb_flow_id");
  const tokenHashParam = searchParams.get("token_hash");
  const typeParam = searchParams.get("type");
  const queryError = searchParams.get("error");
  const queryErrorCode = searchParams.get("error_code");
  const queryErrorDescription = searchParams.get("error_description");

  useEffect(() => {
    let active = true;

    async function validateRecoveryFlow() {
      const hashParams = parseUrlHashParams();
      const hashError = hashParams.get("error");
      const hashErrorCode = hashParams.get("error_code");
      const hashErrorDesc = hashParams.get("error_description");

      // 1. Tangani error langsung dari Supabase redirect (misal otp_expired / access_denied)
      if (queryError || queryErrorCode || hashError || hashErrorCode) {
        if (!active) return;
        const rawCode =
          queryErrorCode || hashErrorCode || queryError || hashError || "";
        const rawDesc = queryErrorDescription || hashErrorDesc || "";
        setStageError(mapRedirectErrorMessage(rawCode, rawDesc));
        setStageErrorDetail(
          rawDesc ? `${rawCode}: ${rawDesc}` : rawCode || null
        );
        setStage("invalid");
        return;
      }

      // 2. Kumpulkan parameter recovery dari URL (PKCE code, token_hash, atau hash fragment)
      //    dan jalankan pertukaran SATU KALI di server tanpa memicu detectSessionInUrl di browser.
      const payload: Record<string, string> = {};
      let cacheKey = "session-check";
      let hasUrlRecoveryParams = false;

      if (codeParam) {
        payload.code = codeParam;
        if (flowIdParam) payload.flowId = flowIdParam;
        cacheKey = `code:${codeParam}`;
        hasUrlRecoveryParams = true;
      } else if (tokenHashParam && typeParam === "recovery") {
        payload.tokenHash = tokenHashParam;
        payload.type = "recovery";
        cacheKey = `token_hash:${tokenHashParam}`;
        hasUrlRecoveryParams = true;
      } else {
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");
        const hashType = hashParams.get("type");
        if (accessToken && refreshToken && hashType === "recovery") {
          payload.accessToken = accessToken;
          payload.refreshToken = refreshToken;
          payload.type = "recovery";
          cacheKey = `hash:${hashType}:${accessToken.slice(0, 12)}`;
          hasUrlRecoveryParams = true;
        }
      }

      const result = await verifyRecoveryOnce(cacheKey, payload);
      if (!active) return;

      if (!result.ok) {
        // Jika gagal saat session-check tanpa param, hapus cache agar retry/refresh bekerja bersih
        if (!hasUrlRecoveryParams) {
          recoveryVerifyCache.delete(cacheKey);
        }
        setStageError(
          result.message ||
            "Tautan reset password sudah kedaluwarsa atau tidak valid."
        );
        setStageErrorDetail(result.supabaseError || null);
        setStage("invalid");
        return;
      }

      // 3. Bersihkan parameter recovery dari address bar setelah cookie sesi recovery tersimpan
      if (hasUrlRecoveryParams && typeof window !== "undefined") {
        window.history.replaceState(null, "", "/reset-password");
      }

      setVerifiedEmail(result.email || "");
      setStageErrorDetail(null);
      setStage("ready");
    }

    validateRecoveryFlow();

    return () => {
      active = false;
    };
  }, [
    codeParam,
    flowIdParam,
    tokenHashParam,
    typeParam,
    queryError,
    queryErrorCode,
    queryErrorDescription,
  ]);

  useEffect(() => {
    if (stage !== "success") return;
    const timer = window.setTimeout(() => {
      router.replace(getAdminLoginDestination(true));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [stage, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!password || !confirmPassword) {
      setFormError("Password baru dan konfirmasi password wajib diisi.");
      setFormErrorDetail(null);
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setFormError(
        `Password baru minimal terdiri dari ${MIN_PASSWORD_LENGTH} karakter.`
      );
      setFormErrorDetail(null);
      return;
    }

    if (password !== confirmPassword) {
      setFormError("Konfirmasi password tidak cocok dengan password baru.");
      setFormErrorDetail(null);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setFormErrorDetail(null);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ password, confirmPassword }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        const errDetail =
          typeof json?.supabaseError === "string" ? json.supabaseError : null;

        if (
          res.status === 401 ||
          res.status === 403 ||
          json?.code === "NO_SESSION" ||
          json?.code === "NOT_RECOVERY_SESSION" ||
          json?.code === "NOT_ADMIN"
        ) {
          setStageError(
            json?.message ||
              "Sesi pemulihan sudah kedaluwarsa. Silakan minta tautan reset baru."
          );
          setStageErrorDetail(errDetail);
          setStage("invalid");
          return;
        }

        setFormError(
          json?.message || "Gagal memperbarui password. Silakan coba lagi."
        );
        setFormErrorDetail(errDetail);
        return;
      }

      // Bersihkan cache verifikasi di memori setelah sesi recovery diakhiri oleh server
      recoveryVerifyCache.clear();
      setStage("success");
    } catch {
      setFormError("Gagal terhubung ke server. Silakan coba lagi.");
      setFormErrorDetail(null);
    } finally {
      setSubmitting(false);
    }
  }

  function handleGoToLogin(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    router.replace(getAdminLoginDestination(stage === "success"));
  }

  const isPasswordLengthValid = password.length >= MIN_PASSWORD_LENGTH;
  const isPasswordMatched =
    confirmPassword.length > 0 && password === confirmPassword;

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
            Atur Ulang Password
          </h1>
          <p className="text-[12.5px] text-[#6E6E73]">
            {stage === "verifying"
              ? "Sedang memvalidasi tautan pemulihan dan hak akses admin..."
              : stage === "ready"
              ? "Buat kata sandi baru yang kuat untuk akun administrator Anda."
              : stage === "success"
              ? "Kata sandi admin berhasil diperbarui."
              : "Tautan pemulihan tidak dapat digunakan."}
          </p>
        </div>

        {stage === "verifying" && (
          <div className="rounded-2xl bg-[#F5F5F7] border border-[#D2D2D7]/60 p-6 text-center space-y-3">
            <div className="mx-auto h-8 w-8 rounded-full border-2 border-[#0071E3] border-t-transparent animate-spin" />
            <p className="text-[13px] font-semibold text-[#1D1D1F]">
              Memverifikasi Sesi Pemulihan...
            </p>
            <p className="text-[11.5px] text-[#6E6E73]">
              Mohon tunggu sebentar, kami sedang memeriksa keabsahan tautan
              reset Anda.
            </p>
          </div>
        )}

        {stage === "invalid" && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3.5 text-[12.5px] text-red-700 leading-relaxed space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangleIcon className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                <span>{stageError}</span>
              </div>
              {stageErrorDetail && (
                <p className="rounded-xl bg-white border border-red-200 px-3 py-1.5 text-[11px] font-mono text-red-700 break-words">
                  Detail Supabase: {stageErrorDetail}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5">
              <Link
                href="/forgot-password"
                className="w-full text-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] py-3.5 text-[13.5px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all"
              >
                Minta Tautan Reset Baru
              </Link>

              <Link
                href="/admin"
                onClick={handleGoToLogin}
                className="w-full text-center rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] py-3 text-[13px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] transition-all"
              >
                ← Kembali ke Halaman Login
              </Link>
            </div>
          </div>
        )}

        {stage === "success" && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3.5 text-[12.5px] text-emerald-700 leading-relaxed">
              <CheckCircleIcon className="h-4.5 w-4.5 shrink-0 mt-0.5" />
              <span>
                Password admin berhasil diubah dan sesi pemulihan telah
                diakhiri. Anda akan diarahkan ke halaman login...
              </span>
            </div>

            <Link
              href="/admin?reset=success"
              onClick={handleGoToLogin}
              className="block w-full text-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] py-3.5 text-[13.5px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all"
            >
              Masuk ke Admin Portal →
            </Link>
          </div>
        )}

        {stage === "ready" && (
          <>
            {verifiedEmail && (
              <div className="flex items-center justify-center gap-2 rounded-2xl bg-[#E8F2FF] px-3.5 py-2.5 text-[12px] font-semibold text-[#0071E3]">
                <ShieldCheckIcon className="h-4 w-4 shrink-0" />
                <span className="truncate">Akun Admin: {verifiedEmail}</span>
              </div>
            )}

            {formError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-red-700 space-y-1.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
                {formErrorDetail && (
                  <p className="rounded-xl bg-white border border-red-200 px-3 py-1.5 text-[11px] font-mono text-red-700 break-words">
                    Detail Supabase: {formErrorDetail}
                  </p>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="new-password"
                  className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5"
                >
                  Password Baru
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#86868B]">
                    <LockIcon className="h-4 w-4" />
                  </span>
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (formError) {
                        setFormError(null);
                        setFormErrorDetail(null);
                      }
                    }}
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-2xl bg-[#F5F5F7] pl-10 pr-11 py-3 text-[13.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? "Sembunyikan password baru"
                        : "Tampilkan password baru"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#86868B] hover:text-[#1D1D1F] transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p
                  className={`mt-1.5 text-[11px] font-medium ${
                    password.length === 0
                      ? "text-[#86868B]"
                      : isPasswordLengthValid
                      ? "text-emerald-600"
                      : "text-red-600"
                  }`}
                >
                  {password.length === 0
                    ? `Minimal ${MIN_PASSWORD_LENGTH} karakter.`
                    : isPasswordLengthValid
                    ? "✓ Panjang password memenuhi syarat."
                    : `Kurang ${
                        MIN_PASSWORD_LENGTH - password.length
                      } karakter lagi.`}
                </p>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5"
                >
                  Konfirmasi Password Baru
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#86868B]">
                    <LockIcon className="h-4 w-4" />
                  </span>
                  <input
                    id="confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (formError) {
                        setFormError(null);
                        setFormErrorDetail(null);
                      }
                    }}
                    placeholder="Ulangi password baru"
                    className="w-full rounded-2xl bg-[#F5F5F7] pl-10 pr-11 py-3 text-[13.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? "Sembunyikan konfirmasi password"
                        : "Tampilkan konfirmasi password"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#86868B] hover:text-[#1D1D1F] transition-colors cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {confirmPassword.length > 0 && (
                  <p
                    className={`mt-1.5 text-[11px] font-medium ${
                      isPasswordMatched ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {isPasswordMatched
                      ? "✓ Konfirmasi password cocok."
                      : "Konfirmasi password belum cocok."}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 py-3.5 text-[13.5px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all cursor-pointer"
              >
                {submitting
                  ? "Menyimpan Password Baru..."
                  : "Simpan Password Baru"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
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
              Memuat Halaman Reset Password...
            </p>
          </div>
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
