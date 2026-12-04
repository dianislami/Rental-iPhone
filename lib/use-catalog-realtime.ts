"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

interface UseCatalogRealtimeOptions {
  /** Nama channel unik agar tidak bentrok antar halaman */
  channelName: string;
  /** Opsional: filter perubahan spesifik satu unit iPhone (halaman detail) */
  unitId?: string;
  /** Ikut memantau tabel rentals (untuk ketersediaan & urutan terlaris) */
  includeRentals?: boolean;
  /** Aktif/nonaktif subscription */
  enabled?: boolean;
}

/**
 * Berlangganan Supabase Realtime (postgres_changes) untuk tabel katalog publik
 * (iphones, price_variants, branches, rentals) dengan debounce ringan sehingga
 * pengunjung langsung melihat perubahan data tanpa perlu refresh halaman.
 */
export function useCatalogRealtime(
  onUpdate: () => void,
  {
    channelName,
    unitId,
    includeRentals = true,
    enabled = true,
  }: UseCatalogRealtimeOptions
) {
  const callbackRef = useRef(onUpdate);
  useEffect(() => {
    callbackRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!enabled) return;

    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        callbackRef.current();
      }, 250);
    };

    let channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "iphones",
          ...(unitId ? { filter: `id=eq.${unitId}` } : {}),
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "price_variants",
          ...(unitId ? { filter: `iphone_id=eq.${unitId}` } : {}),
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "branches",
        },
        scheduleRefresh
      );

    if (includeRentals) {
      channel = channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rentals",
          ...(unitId ? { filter: `iphone_id=eq.${unitId}` } : {}),
        },
        scheduleRefresh
      );
    }

    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [channelName, unitId, includeRentals, enabled]);
}
