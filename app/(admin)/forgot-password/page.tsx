"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  MailIcon,
} from "@/components/ui/Icons";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 15;

function getAdminLoginDestination(): string {
  if (
    typeof window !== "undefined" &&
    window.location.hostname === "admin.sewaiphoneaceh.com"
  ) {
    return "/";
  }
  return "/admin";
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(0);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || cooldownSec > 0) return;

    const trimmed = email.trim().toLowerCase();

    if (!trimmed) {
      setErrorMsg("Alamat email wajib diisi.");
      setErrorDetail(null);
      return;
    }

    if (!EMAIL_REGEX.test(trimmed)) {
      setErrorMsg("Format alamat email tidak valid.");
      setErrorDetail(null);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setErrorDetail(null);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: trimmed }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        setErrorMsg(
          json?.message ||
            "Gagal memproses permintaan reset password. Silakan coba lagi."
        );
        setErrorDetail(
          typeof json?.supabaseError === "string" ? json.supabaseError : null
        );
        if (res.status === 429) {
          setCooldownSec(10);
        }
        return;
      }

      setCooldownSec(RESEND_COOLDOWN_SECONDS);
      setSuccessMsg(
        json.message ||
          "Jika email tersebut terdaftar sebagai akun admin, tautan reset password telah dikirim. Silakan periksa kotak masuk atau folder spam Anda."
      );
    } catch {
      setErrorMsg("Gagal terhubung ke server. Periksa koneksi internet Anda.");
      setErrorDetail(null);
    } finally {
      setSubmitting(false);
    }
  }

  function handleBackToLogin(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    router.push(getAdminLoginDestination());
  }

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
            Lupa Password Admin
          </h1>
          <p className="text-[12.5px] text-[#6E6E73] leading-relaxed">
            Masukkan email administrator Anda. Kami akan mengirimkan tautan
            reset password ke alamat email tersebut.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[12.5px] text-red-700 space-y-1.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {errorDetail && (
              <p className="rounded-xl bg-white border border-red-200 px-3 py-1.5 text-[11px] font-mono text-red-700 break-words">
                Detail Supabase: {errorDetail}
              </p>
            )}
          </div>
        )}

        {successMsg ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
              <div className="flex items-start gap-2.5 text-[12.5px] text-emerald-700">
                <CheckCircleIcon className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                <p className="font-medium leading-relaxed">{successMsg}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#F5F5F7] border border-[#D2D2D7]/60 px-4 py-3 text-[11.5px] text-[#6E6E73] space-y-1.5 leading-relaxed">
              <p className="font-semibold text-[#1D1D1F]">Petunjuk Penting:</p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  Buka tautan reset password dari email pada{" "}
                  <strong>browser yang sama ini</strong> agar cookie PKCE
                  terverifikasi.
                </li>
                <li>
                  Gunakan tautan dari <strong>email terbaru</strong> jika Anda
                  meminta reset lebih dari satu kali.
                </li>
                <li>
                  Jika email belum masuk, periksa folder <strong>Spam</strong>{" "}
                  atau <strong>Promosi</strong>.
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                disabled={cooldownSec > 0}
                onClick={() => {
                  setSuccessMsg(null);
                  setErrorMsg(null);
                  setErrorDetail(null);
                }}
                className="w-full rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] disabled:opacity-50 py-3 text-[13px] font-semibold text-[#1D1D1F] hover:text-[#0071E3] transition-all cursor-pointer disabled:cursor-not-allowed"
              >
                {cooldownSec > 0
                  ? `Kirim Ulang Tersedia dalam ${cooldownSec} dtk`
                  : "Kirim Ulang / Ganti Email"}
              </button>

              <Link
                href="/admin"
                onClick={handleBackToLogin}
                className="w-full text-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] py-3.5 text-[13.5px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all"
              >
                ← Kembali ke Halaman Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="forgot-email"
                className="block text-[12px] font-semibold text-[#1D1D1F] mb-1.5"
              >
                Email Administrator
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#86868B]">
                  <MailIcon className="h-4 w-4" />
                </span>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) {
                      setErrorMsg(null);
                      setErrorDetail(null);
                    }
                  }}
                  placeholder="admin@sewaiphone.id"
                  className="w-full rounded-2xl bg-[#F5F5F7] pl-10 pr-4 py-3 text-[13.5px] text-[#1D1D1F] border border-transparent focus:border-[#0071E3] focus:bg-white focus:outline-none transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || cooldownSec > 0}
              className="w-full rounded-full bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-50 py-3.5 text-[13.5px] font-semibold text-white shadow-md shadow-[#0071E3]/25 transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting
                ? "Mengirim Tautan Reset..."
                : cooldownSec > 0
                ? `Tunggu ${cooldownSec} detik...`
                : "Kirim Tautan Reset Password"}
            </button>

            <div className="pt-1 text-center">
              <Link
                href="/admin"
                onClick={handleBackToLogin}
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0071E3] hover:text-[#0077ED] transition-colors"
              >
                ← Kembali ke Halaman Login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
