"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function ScrollAnimator() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined") return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReducedMotion) return;

    const observedElements = new WeakSet<Element>();
    const pendingAnims = new Map<Element, Animation>();

    function revealElement(el: Element) {
      const anim = pendingAnims.get(el);
      if (anim) {
        pendingAnims.delete(el);
        anim.play();
      }
      io.unobserve(el);
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            revealElement(entry.target);
          }
        });
      },
      {
        threshold: 0.01,
        rootMargin: "80px 0px 80px 0px",
      }
    );

    // Failsafe scroll checker: pastikan elemen yang sudah masuk/melewati viewport tidak pernah tertahan
    function flushVisibleOnScroll() {
      if (pendingAnims.size === 0) return;
      const vh = window.innerHeight || 900;
      pendingAnims.forEach((_anim, el) => {
        if (!el.isConnected) {
          pendingAnims.delete(el);
          return;
        }
        const rect = el.getBoundingClientRect();
        if (rect.top <= vh + 60) {
          revealElement(el);
        }
      });
    }

    function registerElements() {
      const main = document.querySelector("main");
      if (!main) return;

      // Hanya animasikan kartu/banner individual (jangan menyembunyikan wrapper section > div besar)
      const targets = main.querySelectorAll(
        ".apple-card, .apple-card-promo, .apple-deep-blue-banner, [data-reveal]"
      );

      const vh = window.innerHeight || 900;

      targets.forEach((el) => {
        if (observedElements.has(el)) return;
        if (el.classList.contains("animate-pulse")) return;
        if (el.hasAttribute("data-no-reveal") || el.closest("[data-no-reveal]")) {
          return;
        }
        if (typeof el.animate !== "function") return;

        observedElements.add(el);

        const rect = el.getBoundingClientRect();

        // Hanya tunda animasi untuk kartu yang BENAR-BENAR masih di bawah viewport.
        // Elemen yang sudah terlihat atau berada di atas viewport langsung tampil normal!
        if (rect.top < vh + 20) {
          return;
        }

        let staggerMs = 0;
        const parent = el.parentElement;
        if (parent && parent.classList.contains("grid")) {
          const siblings = Array.from(parent.children);
          const index = siblings.indexOf(el);
          if (index >= 0) {
            staggerMs = (index % 4) * 55;
          }
        }

        const anim = el.animate(
          [
            {
              opacity: 0,
              transform: "translate3d(0, 16px, 0) scale(0.99)",
            },
            {
              opacity: 1,
              transform: "translate3d(0, 0, 0) scale(1)",
            },
          ],
          {
            duration: 600,
            delay: staggerMs,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "backwards",
          }
        );

        anim.pause();
        pendingAnims.set(el, anim);
        io.observe(el);
      });
    }

    const timerId = window.setTimeout(() => {
      registerElements();
    }, 60);

    const mainEl = document.querySelector("main");
    const mo = new MutationObserver(() => {
      registerElements();
    });

    if (mainEl) {
      mo.observe(mainEl, {
        childList: true,
        subtree: true,
      });
    }

    window.addEventListener("scroll", flushVisibleOnScroll, { passive: true });
    window.addEventListener("resize", flushVisibleOnScroll, { passive: true });

    return () => {
      window.clearTimeout(timerId);
      io.disconnect();
      mo.disconnect();
      window.removeEventListener("scroll", flushVisibleOnScroll);
      window.removeEventListener("resize", flushVisibleOnScroll);
      // Pastikan tidak ada satu pun elemen yang tertinggal di opacity: 0 saat unmount/pindah halaman
      pendingAnims.forEach((anim) => anim.cancel());
      pendingAnims.clear();
    };
  }, [pathname]);

  return null;
}
