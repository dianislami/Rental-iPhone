"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useContactPhone } from "@/lib/use-contact-phone";

export function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { waLink } = useContactPhone();

  // Tutup dengan tombol Escape & kunci scroll layar belakang saat menu overlay terbuka
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const navLinks = [
    { href: "/", label: "Beranda" },
    { href: "/katalog", label: "Katalog" },
    { href: "/tentang-kami", label: "Tentang Kami" },
  ];

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <>
      <header className="sticky top-0 z-50 w-full apple-glass border-b border-[#D2D2D7]/60">
        <div className="relative mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Brand Logo */}
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 group focus:outline-none shrink-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Sewa iPhone Logo"
              className="h-8 w-8 rounded-lg object-contain transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
            />
            <span className="text-[17px] font-semibold tracking-tight text-[#1D1D1F] whitespace-nowrap">
              Sewa iPhone
            </span>
          </Link>

          {/* Center Desktop Links — Mathematically dead-center regardless of left/right widths */}
          <nav className="hidden md:flex items-center gap-7 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap">
            {navLinks.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative flex items-center gap-1.5 text-[13px] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active
                      ? "font-semibold text-[#0071E3]"
                      : "font-medium text-[#6E6E73] hover:text-[#1D1D1F]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />

            <a
              href={waLink(
                "Halo Admin Sewa iPhone, saya ingin bertanya ketersediaan unit iPhone."
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-2 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] border border-[#0071E3]/25 px-3.5 py-1.5 text-[12px] font-semibold text-[#0071E3] hover:text-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            >
              <WhatsAppIcon className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </a>

            {/* Smooth Animated Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle Menu"
              className="relative flex md:hidden h-9 w-9 items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-[#E8F2FF] text-[#1D1D1F] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
            >
              <span className="relative flex h-3.5 w-4 flex-col items-center justify-between">
                <span
                  className={`block h-[1.8px] w-4 rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
                    mobileMenuOpen ? "translate-y-[6px] rotate-45" : ""
                  }`}
                />
                <span
                  className={`block h-[1.8px] w-4 rounded-full bg-current transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileMenuOpen
                      ? "opacity-0 scale-x-0"
                      : "opacity-100 scale-x-100"
                  }`}
                />
                <span
                  className={`block h-[1.8px] w-4 rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
                    mobileMenuOpen ? "-translate-y-[6px] -rotate-45" : ""
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Overlay Backdrop (Menimpa Halaman, Tidak Mendorong Konten Turun) */}
      <div
        aria-hidden={!mobileMenuOpen}
        onClick={() => setMobileMenuOpen(false)}
        className={`fixed inset-0 top-14 z-40 md:hidden bg-black/35 backdrop-blur-xs transition-opacity duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileMenuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Mobile Floating Overlay Drawer */}
      <div
        aria-hidden={!mobileMenuOpen}
        className={`fixed top-14 inset-x-0 z-50 md:hidden border-b border-[#D2D2D7]/60 bg-white/95 backdrop-blur-2xl shadow-[0_24px_60px_rgba(0,0,0,0.16)] px-4 pt-4 pb-5 space-y-2 rounded-b-3xl transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] origin-top ${
          mobileMenuOpen
            ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
            : "opacity-0 -translate-y-3 scale-[0.98] pointer-events-none"
        }`}
      >
        {navLinks.map((item, idx) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              style={{
                transitionDelay: mobileMenuOpen ? `${idx * 45}ms` : "0ms",
              }}
              className={`flex items-center justify-between rounded-2xl px-4 py-3 text-[14px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mobileMenuOpen
                  ? "opacity-100 translate-y-0"
                  : "opacity-0 -translate-y-1.5"
              } ${
                active
                  ? "bg-[#E8F2FF] font-semibold text-[#0071E3]"
                  : "font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
              }`}
            >
              <span className="flex items-center gap-2">{item.label}</span>
              <span className="text-xs text-[#86868B]">→</span>
            </Link>
          );
        })}
        <div
          style={{
            transitionDelay: mobileMenuOpen ? "140ms" : "0ms",
          }}
          className={`pt-2 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileMenuOpen
              ? "opacity-100 translate-y-0"
              : "opacity-0 -translate-y-1.5"
          }`}
        >
          <a
            href={waLink(
              "Halo Admin Sewa iPhone, saya ingin bertanya ketersediaan unit iPhone."
            )}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileMenuOpen(false)}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] py-3 text-[13px] font-semibold text-white shadow-sm shadow-[#0071E3]/25 transition-all duration-300"
          >
            <WhatsAppIcon className="h-4 w-4 fill-white" />
            <span>Hubungi WhatsApp</span>
          </a>
        </div>
      </div>
    </>
  );
}
