"use client";

import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};

function getClientTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getClientMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Mengembalikan tanggal lokal klien ("YYYY-MM-DD") secara aman
 * untuk Next.js 16 Cache Components tanpa memanggil setState di useEffect.
 */
export function useClientTodayKey(): string {
  return useSyncExternalStore(emptySubscribe, getClientTodayKey, () => "");
}

/**
 * Mengembalikan bulan lokal klien ("YYYY-MM") secara aman
 * untuk Next.js 16 Cache Components tanpa memanggil setState di useEffect.
 */
export function useClientMonthKey(): string {
  return useSyncExternalStore(emptySubscribe, getClientMonthKey, () => "");
}
