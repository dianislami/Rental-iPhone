"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Branch, IphoneUnit } from "@/lib/public-data";
import { useContactPhone } from "@/lib/use-contact-phone";

export function Footer() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [fleetUnits, setFleetUnits] = useState<IphoneUnit[]>([]);
  const { displayPhone, waLink } = useContactPhone();

  useEffect(() => {
    let isMounted = true;

    async function loadFooterData() {
      try {
        const [branchesRes, iphonesRes] = await Promise.all([
          fetch("/api/branches").then((r) => (r.ok ? r.json() : null)),
          fetch("/api/iphones").then((r) => (r.ok ? r.json() : null)),
        ]);

        if (!isMounted) return;

        if (branchesRes?.success && Array.isArray(branchesRes.data)) {
          setBranches(branchesRes.data);
        }

        if (iphonesRes?.success && Array.isArray(iphonesRes.data)) {
          const active = iphonesRes.data.filter(
            (u: IphoneUnit) => u.status !== "nonaktif"
          );
          // Deduplicate by tipe or nama_unit for the fleet links
          const uniqueMap = new Map<string, IphoneUnit>();
          for (const item of active) {
            const key = (item.tipe || item.nama_unit).trim();
            if (!uniqueMap.has(key)) {
              uniqueMap.set(key, item);
            }
          }
          setFleetUnits(Array.from(uniqueMap.values()).slice(0, 6));
        }
      } catch {
        // Ignore network errors
      }
    }

    loadFooterData();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <footer className="sticky bottom-0 z-0 bg-[#FFFFFF] border-t border-[#D2D2D7]/60 text-[#1D1D1F]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-5 sm:pt-16 sm:pb-10">
        <div className="grid grid-cols-2 gap-x-5 gap-y-5 sm:gap-10 lg:grid-cols-4">
          {/* Column 1: Branches from Database */}
          <div>
            <h3 className="text-[11px] sm:text-[13px] font-semibold tracking-tight text-[#1D1D1F] mb-2 sm:mb-4">
              Cabang Resmi
            </h3>
            {branches.length === 0 ? (
              <p className="text-[10.5px] sm:text-[12px] text-[#86868B]">
                Memuat data cabang...
              </p>
            ) : (
              <ul className="space-y-1 sm:space-y-2 text-[10.5px] sm:text-[12px] leading-snug sm:leading-relaxed">
                {branches.map((b) => (
                  <li key={b.id}>
                    <Link
                      href={`/katalog?branch_id=${encodeURIComponent(b.id)}`}
                      className="font-semibold text-[#1D1D1F] hover:text-[#0071E3] transition-colors"
                    >
                      {b.nama_cabang}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Column 2: Device Fleet from Database */}
          <div>
            <h3 className="text-[11px] sm:text-[13px] font-semibold tracking-tight text-[#1D1D1F] mb-2 sm:mb-4">
              Pilihan Unit
            </h3>
            {fleetUnits.length === 0 ? (
              <p className="text-[10.5px] sm:text-[12px] text-[#86868B]">
                Memuat daftar unit iPhone...
              </p>
            ) : (
              <ul className="space-y-1 sm:space-y-2 text-[10.5px] sm:text-[12px] text-[#6E6E73]">
                {fleetUnits.slice(0, 3).map((u) => (
                  <li key={u.id} className="truncate">
                    <Link
                      href={`/katalog/${u.id}`}
                      className="hover:text-[#0071E3] transition-colors"
                    >
                      {u.nama_unit} ({u.storage})
                    </Link>
                  </li>
                ))}
                <li>
                  <Link
                    href="/katalog"
                    className="font-semibold text-[#0071E3] hover:underline"
                  >
                    Lihat Katalog →
                  </Link>
                </li>
              </ul>
            )}
          </div>

          {/* Column 3: Terms & Protection */}
          <div>
            <h3 className="text-[11px] sm:text-[13px] font-semibold tracking-tight text-[#1D1D1F] mb-2 sm:mb-4">
              Informasi Kami
            </h3>
            <ul className="space-y-1 sm:space-y-2 text-[10.5px] sm:text-[12px] text-[#6E6E73]">
              <li>
                <Link
                  href="/tentang-kami#proteksi"
                  className="hover:text-[#0071E3] transition-colors"
                >
                  Tentang Kami
                </Link>
              </li>
              <li>
                <Link
                  href="/tentang-kami#faq"
                  className="hover:text-[#0071E3] transition-colors"
                >
                  Cara Penyewaan
                </Link>
              </li>
              <li>
                <Link
                  href="/tentang-kami#faq"
                  className="hover:text-[#0071E3] transition-colors"
                >
                  Pertanyaan Umum (FAQ)
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Support */}
          <div>
            <h3 className="text-[11px] sm:text-[13px] font-semibold tracking-tight text-[#1D1D1F] mb-2 sm:mb-4">
              Hubungi Kami
            </h3>
            <div className="space-y-1.5 sm:space-y-2 text-[10.5px] sm:text-[12px]">
              <div>
                <p className="font-semibold text-[#1D1D1F]">
                  WhatsApp Admin Sewa iPhone
                </p>
                <a
                  href={waLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0071E3] hover:underline font-medium"
                >
                  {displayPhone}
                </a>
              </div>
              <div>
                <p className="font-semibold text-[#1D1D1F]">Jam Operasional</p>
                <p className="text-[#6E6E73]">
                  Setiap Hari: 09:00 - 22:00 WIB
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="mt-5 sm:mt-8 flex flex-col items-center justify-center gap-2 border-t border-[#D2D2D7]/50 pt-4 sm:pt-6 text-[9.5px] sm:text-[11px] text-[#86868B] text-center sm:flex-row">
          <p>
            © 2026 Sewa iPhone. Hak Cipta Dilindungi. Layanan rental iPhone resmi &amp; bergaransi.
          </p>
        </div>
      </div>
    </footer>
  );
}
