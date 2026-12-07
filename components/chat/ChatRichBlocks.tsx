"use client";

import React from "react";
import Link from "next/link";
import { SparklesIcon, WhatsAppIcon } from "@/components/ui/Icons";
import {
  AutoReplyResult,
  buildWaLink,
  formatPhoneDisplay,
  WaCtaPayload,
} from "@/lib/chat-autoreply";

// ======================================================
// Bubble jawaban otomatis (FAQ Bot)
// ======================================================
interface AutoReplyBubbleProps {
  reply: AutoReplyResult;
  /** Link WhatsApp admin (dipakai bila jawaban menyarankan hubungi admin) */
  waHref?: string;
  /** "visitor" = tampilan publik, "admin" = tampilan konsol admin */
  variant?: "visitor" | "admin";
  timeLabel?: string;
}

export function AutoReplyBubble({
  reply,
  waHref,
  variant = "visitor",
  timeLabel,
}: AutoReplyBubbleProps) {
  const isAdminView = variant === "admin";

  return (
    <div
      className={`flex flex-col ${isAdminView ? "items-end" : "items-start"}`}
    >
      <div
        className={`flex items-start gap-2.5 max-w-[88%] sm:max-w-[70%] ${
          isAdminView ? "flex-row-reverse" : ""
        }`}
      >
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3] border border-[#0071E3]/15">
          <SparklesIcon className="h-3.5 w-3.5" />
        </div>

        <div
          className={`chat-bot-bubble relative overflow-hidden rounded-2xl ${
            isAdminView ? "rounded-tr-xs" : "rounded-tl-xs"
          } bg-white border border-[#0071E3]/20 px-4 py-3 text-[13px] leading-relaxed text-[#1D1D1F] shadow-2xs`}
        >
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-[#0071E3]">
              <SparklesIcon className="h-3 w-3" />
              Jawaban Otomatis
            </span>
            {isAdminView && (
              <span className="text-[10px] font-medium text-[#86868B]">
                dikirim asisten Sewa iPhone ke pengunjung
              </span>
            )}
          </div>

          <div className="space-y-3">
            {reply.blocks.map((block) => (
              <div key={block.intent}>
                <p className="text-[12.5px] font-bold text-[#0071E3]">
                  {block.title}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-[#1D1D1F]">
                  {block.body}
                </p>
              </div>
            ))}
          </div>

          {(reply.links.length > 0 || (reply.showWaCta && waHref)) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {reply.links.map((l) =>
                isAdminView ? (
                  <span
                    key={l.href}
                    className="inline-flex items-center rounded-full bg-[#F5F5F7] px-3 py-1 text-[11px] font-semibold text-[#0071E3]"
                  >
                    {l.label}
                  </span>
                ) : (
                  <Link
                    key={l.href}
                    href={l.href}
                    className="inline-flex items-center gap-1 rounded-full bg-[#E8F2FF] hover:bg-[#0071E3] px-3 py-1 text-[11px] font-semibold text-[#0071E3] hover:text-white transition-colors"
                  >
                    {l.label} →
                  </Link>
                )
              )}
              {reply.showWaCta && waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] hover:bg-[#1EBE5A] px-3 py-1 text-[11px] font-semibold text-white shadow-2xs transition-colors"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 fill-white" />
                  Hubungi Admin via WhatsApp
                </a>
              )}
            </div>
          )}

          {reply.showAdminFollowUp && (
            <p className="mt-3 pt-2 border-t border-[#F5F5F7] text-[10.5px] text-[#86868B]">
              Belum terjawab? Tulis pertanyaanmu, Admin akan membalas di sini.
            </p>
          )}
        </div>
      </div>
      {timeLabel && (
        <span
          className={`mt-1 text-[10px] text-[#86868B] ${
            isAdminView ? "pr-10" : "pl-10"
          }`}
        >
          Asisten Otomatis • {timeLabel}
        </span>
      )}
    </div>
  );
}

// ======================================================
// Bubble "asisten sedang mengetik"
// ======================================================
export function BotTypingBubble() {
  return (
    <div className="flex items-start gap-2.5">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E8F2FF] text-[#0071E3] border border-[#0071E3]/15">
        <SparklesIcon className="h-3.5 w-3.5" />
      </div>
      <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-xs bg-white border border-[#0071E3]/20 px-4 py-3">
        <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#0071E3] animate-bounce" />
      </div>
    </div>
  );
}

// ======================================================
// Kartu tombol WhatsApp yang dikirim Admin
// ======================================================
interface WaCtaCardProps {
  cta: WaCtaPayload;
  /** "visitor" = tombol aktif, "admin" = pratinjau di konsol admin */
  variant?: "visitor" | "admin";
}

export function WaCtaCard({ cta, variant = "visitor" }: WaCtaCardProps) {
  const href = buildWaLink(cta.phone, cta.text);
  const phoneLabel = formatPhoneDisplay(cta.phone);

  return (
    <div className="wa-cta-card rounded-2xl bg-white border border-emerald-200/70 p-3.5 text-[#1D1D1F] shadow-2xs min-w-[230px]">
      <div className="flex items-center gap-3">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50">
          <span className="absolute inset-0 rounded-full bg-[#25D366]/20 animate-ping [animation-duration:2.4s]" />
          <WhatsAppIcon className="relative h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-[#1D1D1F]">
            {cta.label || "Lanjutkan via WhatsApp"}
          </p>
          <p className="text-[11px] text-[#6E6E73] truncate">
            Admin Sewa iPhone{phoneLabel ? ` • ${phoneLabel}` : ""}
          </p>
        </div>
      </div>

      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] hover:bg-[#1EBE5A] px-4 py-2.5 text-[12.5px] font-semibold text-white shadow-xs shadow-[#25D366]/30 transition-all hover:scale-[1.01]"
      >
        <WhatsAppIcon className="h-4 w-4 shrink-0 fill-white" />
        {variant === "admin" ? "Uji Tombol WhatsApp" : "Chat Admin di WhatsApp"}
      </a>

      {variant === "admin" && (
        <p className="mt-2 text-center text-[10px] text-[#86868B]">
          Tombol ini tampil di chat pengunjung
        </p>
      )}
    </div>
  );
}
