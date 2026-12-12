"use client";

import { useEffect, useState, type CSSProperties } from "react";

interface UseLockedChatViewportOptions {
  /** Jika diisi (misal 1023 untuk < lg), hanya menerapkan style fixed/height dinamis pada layar <= lebar ini */
  mobileOnlyMaxWidth?: number;
  /** Callback opsional setiap kali ukuran visualViewport berubah (misal keyboard HP muncul/hilang) */
  onViewportResize?: () => void;
}

/**
 * Mengunci scroll halaman luar (html & body) dan melacak tinggi visualViewport secara presisi
 * sehingga tampilan Live Chat selalu 100% pas layar di semua tipe HP (iOS Safari, Android Chrome, dll.)
 * tanpa bisa di-scroll keluar, dan otomatis menyesuaikan tinggi saat keyboard virtual HP muncul/hilang.
 */
export function useLockedChatViewport(
  active: boolean,
  headerOffsetPx: number,
  options: UseLockedChatViewportOptions = {}
): CSSProperties | undefined {
  const { mobileOnlyMaxWidth, onViewportResize } = options;
  const [viewportStyle, setViewportStyle] = useState<CSSProperties | undefined>(
    undefined
  );

  useEffect(() => {
    if (!active || typeof window === "undefined") {
      const clearTimer = setTimeout(() => setViewportStyle(undefined), 0);
      return () => clearTimeout(clearTimer);
    }

    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevHtmlHeight = html.style.height;
    const prevBodyHeight = body.style.height;

    const lockScroll = () => {
      html.style.overflow = "hidden";
      body.style.overflow = "hidden";
      html.style.overscrollBehavior = "none";
      body.style.overscrollBehavior = "none";
      html.style.height = "100%";
      body.style.height = "100%";
    };

    const restoreScroll = () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
      html.style.height = prevHtmlHeight;
      body.style.height = prevBodyHeight;
    };

    const syncViewport = () => {
      const matchesMobileOnly =
        mobileOnlyMaxWidth === undefined ||
        window.innerWidth <= mobileOnlyMaxWidth;

      if (!matchesMobileOnly) {
        restoreScroll();
        setViewportStyle(undefined);
        return;
      }

      lockScroll();

      // Pastikan window tidak ikut tergeser ke bawah saat keyboard iOS muncul
      if (window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }

      const vv = window.visualViewport;
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const offsetTop = vv ? Math.max(0, vv.offsetTop) : 0;
      const topPx = Math.round(headerOffsetPx + offsetTop);
      const heightPx = Math.max(220, Math.round(visibleHeight - headerOffsetPx));

      setViewportStyle({
        top: `${topPx}px`,
        height: `${heightPx}px`,
        bottom: "auto",
      });

      onViewportResize?.();
    };

    const initTimer = setTimeout(syncViewport, 0);

    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);

    return () => {
      clearTimeout(initTimer);
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
      restoreScroll();
    };
  }, [active, headerOffsetPx, mobileOnlyMaxWidth, onViewportResize]);

  return viewportStyle;
}
