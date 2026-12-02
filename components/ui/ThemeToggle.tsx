"use client";

import React, { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "@/components/ui/Icons";

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

const STORAGE_KEY = "irent-theme";
const THEME_EVENT = "irent-theme-change";

function applyTheme(nextDark: boolean) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", nextDark);
  root.setAttribute("data-theme", nextDark ? "dark" : "light");
  root.style.colorScheme = nextDark ? "dark" : "light";
  try {
    localStorage.setItem(STORAGE_KEY, nextDark ? "dark" : "light");
  } catch {
    // Ignore storage restriction
  }
  window.dispatchEvent(
    new CustomEvent(THEME_EVENT, { detail: { isDark: nextDark } })
  );
}

export function ThemeToggle({
  className = "",
  showLabel = false,
}: ThemeToggleProps) {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initialDark =
      document.documentElement.classList.contains("dark") ||
      document.documentElement.getAttribute("data-theme") === "dark";
    setIsDark(initialDark);
    setMounted(true);

    function handleThemeSync(e: Event) {
      const custom = e as CustomEvent<{ isDark: boolean }>;
      if (typeof custom.detail?.isDark === "boolean") {
        setIsDark(custom.detail.isDark);
      } else {
        setIsDark(
          document.documentElement.classList.contains("dark") ||
            document.documentElement.getAttribute("data-theme") === "dark"
        );
      }
    }

    function handleStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEY) {
        const nextDark = e.newValue === "dark";
        const root = document.documentElement;
        root.classList.toggle("dark", nextDark);
        root.setAttribute("data-theme", nextDark ? "dark" : "light");
        root.style.colorScheme = nextDark ? "dark" : "light";
        setIsDark(nextDark);
      }
    }

    window.addEventListener(THEME_EVENT, handleThemeSync);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, handleThemeSync);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const activeDark = mounted && isDark;

  return (
    <div
      role="group"
      aria-label="Pilih tema tampilan"
      className={`inline-flex items-center rounded-full bg-[#F5F5F7] border border-[#D2D2D7]/70 p-0.5 shadow-2xs ${className}`}
    >
      <button
        type="button"
        onClick={() => {
          setIsDark(false);
          applyTheme(false);
        }}
        aria-label="Light Mode"
        aria-pressed={!activeDark}
        title="Light Mode"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full transition-all duration-200 cursor-pointer ${
          showLabel ? "px-2.5 py-1 text-[11.5px] font-semibold" : "h-7 w-7"
        } ${
          !activeDark
            ? "bg-[#0071E3] text-white shadow-xs"
            : "text-[#86868B] hover:text-[#1D1D1F]"
        }`}
      >
        <SunIcon className="h-3.5 w-3.5" />
        {showLabel && <span>Light</span>}
      </button>

      <button
        type="button"
        onClick={() => {
          setIsDark(true);
          applyTheme(true);
        }}
        aria-label="Dark Mode"
        aria-pressed={activeDark}
        title="Dark Mode"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full transition-all duration-200 cursor-pointer ${
          showLabel ? "px-2.5 py-1 text-[11.5px] font-semibold" : "h-7 w-7"
        } ${
          activeDark
            ? "bg-[#0071E3] text-white shadow-xs"
            : "text-[#86868B] hover:text-[#1D1D1F]"
        }`}
      >
        <MoonIcon className="h-3.5 w-3.5" />
        {showLabel && <span>Dark</span>}
      </button>
    </div>
  );
}
