"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

const CATALOG_BROADCAST_TOPIC = "sewa-iphone-catalog-live-sync";
const CATALOG_BROADCAST_EVENT = "catalog-updated";
const LOCAL_BC_NAME = "sewa-iphone-catalog-bc";

interface UseCatalogRealtimeOptions {
  /** Nama channel dasar untuk identifikasi halaman */
  channelName: string;
  /** Opsional: filter perubahan spesifik satu unit iPhone (halaman detail) */
  unitId?: string;
  /** Ikut memantau tabel rentals (untuk ketersediaan & urutan terlaris) */
  includeRentals?: boolean;
  /** Aktif/nonaktif subscription */
  enabled?: boolean;
}

/**
 * Mengirim sinyal Supabase Realtime Broadcast (dan BroadcastChannel lokal)
 * setiap kali Admin mengubah unit, harga/promo, cabang, atau transaksi.
 * Bekerja lintas perangkat & pengunjung anonim tanpa terblokir RLS/publication.
 */
export function broadcastCatalogUpdate(reason = "admin-update") {
  if (typeof window === "undefined") return;

  const payload = { reason, ts: Date.now() };

  // 1. Sinkronisasi instan lintas tab di browser yang sama
  try {
    if ("BroadcastChannel" in window) {
      const bc = new BroadcastChannel(LOCAL_BC_NAME);
      bc.postMessage(payload);
      bc.close();
    }
  } catch {
    // Ignore
  }

  // 2. Sinkronisasi lintas perangkat via Supabase Realtime Broadcast WebSocket
  try {
    const supabase = createClient();
    const senderChannel = supabase.channel(CATALOG_BROADCAST_TOPIC, {
      config: { broadcast: { self: false, ack: false } },
    });

    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      setTimeout(() => {
        try {
          supabase.removeChannel(senderChannel);
        } catch {
          // Ignore
        }
      }, 400);
    };

    senderChannel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void senderChannel
          .send({
            type: "broadcast",
            event: CATALOG_BROADCAST_EVENT,
            payload,
          })
          .finally(cleanup);
      } else if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        cleanup();
      }
    });

    // Failsafe cleanup agar tidak bocor jika jaringan lambat
    setTimeout(cleanup, 6000);
  } catch {
    // Ignore
  }
}

/**
 * Berlangganan pembaruan katalog publik secara realtime melalui:
 * 1. Supabase Realtime Broadcast (lintas perangkat/pengunjung anonim, instan)
 * 2. Supabase Realtime postgres_changes (iphones, price_variants, branches, rentals)
 * 3. Browser BroadcastChannel (lintas tab di browser yang sama)
 * 4. Visibility/focus sync saat pengguna kembali ke tab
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
    const instanceSuffix = Math.random().toString(36).slice(2, 8);

    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        callbackRef.current();
      }, 220);
    };

    // 1. Channel Broadcast publik bersama (bekerja untuk anon & lintas perangkat)
    const broadcastChannel = supabase
      .channel(CATALOG_BROADCAST_TOPIC, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: CATALOG_BROADCAST_EVENT }, scheduleRefresh)
      .subscribe();

    // 2. Channel postgres_changes unik per mount (aman dari konflik React StrictMode)
    let dbChannel = supabase
      .channel(`${channelName}-${instanceSuffix}`)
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
      dbChannel = dbChannel.on(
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

    dbChannel.subscribe();

    // 3. Browser BroadcastChannel (instan lintas tab di perangkat yang sama)
    let localBc: BroadcastChannel | null = null;
    try {
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        localBc = new BroadcastChannel(LOCAL_BC_NAME);
        localBc.onmessage = scheduleRefresh;
      }
    } catch {
      localBc = null;
    }

    // 4. Sinkron ulang halus saat tab kembali aktif
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        scheduleRefresh();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      if (localBc) {
        try {
          localBc.close();
        } catch {
          // Ignore
        }
      }
      supabase.removeChannel(broadcastChannel);
      supabase.removeChannel(dbChannel);
    };
  }, [channelName, unitId, includeRentals, enabled]);
}
