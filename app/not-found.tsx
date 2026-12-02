import React from "react";
import Link from "next/link";
import { SmartphoneIcon } from "@/components/ui/Icons";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function NotFoundPage() {
  return (
    <div className="relative min-h-screen bg-[#F5F5F7] flex flex-col items-center justify-center px-4 py-16">
      <div className="fixed top-5 right-5 z-20">
        <ThemeToggle showLabel />
      </div>
      <div className="apple-card w-full max-w-lg rounded-[32px] bg-white p-8 sm:p-12 text-center space-y-6">
        {/* Top Blue Icon & 404 Badge */}
        <div className="space-y-3">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E8F2FF] text-[#0071E3] shadow-2xs">
            <SmartphoneIcon className="h-8 w-8" />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F2FF] px-3.5 py-1 text-[10.5px] font-bold uppercase tracking-widest text-[#0071E3]">
            HALAMAN TIDAK DITEMUKAN • 404
          </span>
        </div>

        {/* Title & Message */}
        <div className="space-y-2.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1D1D1F]">
            Mohon Maaf, Halaman yang Anda Tuju Tidak Tersedia.
          </h1>
        </div>

        {/* Navigation Actions */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-full bg-[#0071E3] hover:bg-[#0077ED] px-6 py-3 text-[13px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all duration-200 hover:scale-[1.02]"
          >
            Kembali ke Beranda
          </Link>
          <Link
            href="/katalog"
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-6 py-3 text-[13px] font-semibold text-[#0071E3] hover:text-white transition-all duration-200"
          >
            Lihat Katalog iPhone →
          </Link>
        </div>
      </div>
    </div>
  );
}
