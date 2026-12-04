"use client";

import { useCallback, useEffect, useState } from "react";

const DEFAULT_DISPLAY_PHONE = "+62 821-6273-4684";
const CONTACT_EVENT = "irent-contact-updated";
const STORAGE_KEY = "irent-admin-contact-phone";

export function toWaNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "6282162734684";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  return `62${digits}`;
}

export function broadcastContactPhoneUpdate(nextPhone: string) {
  if (typeof window === "undefined") return;
  const cleaned = nextPhone.trim();
  try {
    if (cleaned) {
      localStorage.setItem(STORAGE_KEY, cleaned);
    }
  } catch {
    // Ignore storage error
  }
  window.dispatchEvent(
    new CustomEvent(CONTACT_EVENT, { detail: { phone: cleaned } })
  );
}

export function useContactPhone() {
  const [displayPhone, setDisplayPhone] = useState<string>(
    DEFAULT_DISPLAY_PHONE
  );

  const loadContact = useCallback(async () => {
    try {
      const res = await fetch("/api/contact", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && typeof json.phone === "string" && json.phone.trim()) {
          setDisplayPhone(json.phone.trim());
          try {
            localStorage.setItem(STORAGE_KEY, json.phone.trim());
          } catch {
            // Ignore
          }
          return;
        }
      }
    } catch {
      // Fallback to cached/default
    }

    try {
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached && cached.trim()) {
        setDisplayPhone(cached.trim());
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (cached && cached.trim()) {
          setDisplayPhone(cached.trim());
        }
      } catch {
        // Ignore
      }
      void loadContact();
    }, 0);

    function handleUpdate(e: Event) {
      const custom = e as CustomEvent<{ phone?: string }>;
      if (custom.detail?.phone) {
        setDisplayPhone(custom.detail.phone);
      } else {
        void loadContact();
      }
    }

    window.addEventListener(CONTACT_EVENT, handleUpdate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CONTACT_EVENT, handleUpdate);
    };
  }, [loadContact]);

  const waNumber = toWaNumber(displayPhone);

  const waLink = useCallback(
    (text?: string) =>
      text
        ? `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`
        : `https://wa.me/${waNumber}`,
    [waNumber]
  );

  return { displayPhone, waNumber, waLink };
}
