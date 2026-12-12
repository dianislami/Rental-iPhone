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
  /** Opsional: daftar ID unit (termasuk unit saudara) untuk pantau jadwal kalender via HTTP live-sync */
  unitIds?: string[];
  /** Ikut memantau tabel rentals (untuk ketersediaan & urutan terlaris) */
  includeRentals?: boolean;
  /** Interval fallback HTTP live-sync (ms) jika WebSocket Supabase terblokir ISP/TLS. Default 4000ms. */
  pollIntervalMs?: number;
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
    unitIds,
    includeRentals = true,
    pollIntervalMs = 4000,
    enabled = true,
  }: UseCatalogRealtimeOptions
) {
  const callbackRef = useRef(onUpdate);
  useEffect(() => {
    callbackRef.current = onUpdate;
  }, [onUpdate]);

  const unitIdsKey = (unitIds && unitIds.length > 0 ? unitIds : unitId ? [unitId] : [])
    .filter(Boolean)
    .join(",");

  useEffect(() => {
    if (!enabled) return;

    let isDisposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const instanceSuffix = Math.random().toString(36).slice(2, 8);

    const scheduleRefresh = () => {
      if (isDisposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!isDisposed) {
          callbackRef.current();
        }
      }, 220);
    };

    // 1 & 2. Supabase Realtime WebSocket (instan <100ms bila jaringan tidak memblokir wss://)
    let supabase: ReturnType<typeof createClient> | null = null;
    let broadcastChannel: ReturnType<
      ReturnType<typeof createClient>["channel"]
    > | null = null;
    let dbChannel: ReturnType<
      ReturnType<typeof createClient>["channel"]
    > | null = null;

    try {
      supabase = createClient();

      broadcastChannel = supabase
        .channel(CATALOG_BROADCAST_TOPIC, {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: CATALOG_BROADCAST_EVENT }, scheduleRefresh)
        .subscribe();

      let nextDbChannel = supabase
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
        nextDbChannel = nextDbChannel.on(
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

      nextDbChannel.subscribe();
      dbChannel = nextDbChannel;
    } catch {
      // Abaikan jika WebSocket gagal inisialisasi; HTTP live-sync fallback tetap berjalan
    }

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

    // 4. Server HTTP Live-Sync Fallback (/api/live-sync)
    // Menjamin sinkronisasi lintas perangkat (Laptop Admin -> HP Pengunjung)
    // tetap berjalan otomatis meski wss://*.supabase.co gagal handshake (ERR_SSL_VERSION_OR_CIPHER_MISMATCH).
    let lastVersion: string | null = null;
    let checkInFlight = false;

    const checkLiveVersion = async () => {
      if (
        isDisposed ||
        checkInFlight ||
        (typeof document !== "undefined" &&
          document.visibilityState !== "visible")
      ) {
        return;
      }
      checkInFlight = true;
      try {
        const qs = unitIdsKey
          ? `?unitIds=${encodeURIComponent(unitIdsKey)}`
          : "";
        const res = await fetch(`/api/live-sync${qs}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        const nextVersion =
          json?.success && typeof json.version === "string" ? json.version : "";
        if (!nextVersion) return;

        if (lastVersion === null) {
          lastVersion = nextVersion;
        } else if (nextVersion !== lastVersion) {
          lastVersion = nextVersion;
          scheduleRefresh();
        }
      } catch {
        // Abaikan error jaringan sementara; coba lagi pada siklus berikutnya
      } finally {
        checkInFlight = false;
      }
    };

    // Inisialisasi versi awal & jadwalkan pengecekan berkala selama tab aktif
    void checkLiveVersion();
    const pollTimer =
      pollIntervalMs > 0
        ? setInterval(() => {
            void checkLiveVersion();
          }, Math.max(2500, pollIntervalMs))
        : null;

    // 5. Sinkron ulang halus saat tab kembali aktif
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void checkLiveVersion();
        scheduleRefresh();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      isDisposed = true;
      if (timer) clearTimeout(timer);
      if (pollTimer) clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      if (localBc) {
        try {
          localBc.close();
        } catch {
          // Ignore
        }
      }
      if (supabase) {
        if (broadcastChannel) supabase.removeChannel(broadcastChannel);
        if (dbChannel) supabase.removeChannel(dbChannel);
      }
    };
  }, [channelName, unitId, unitIdsKey, includeRentals, pollIntervalMs, enabled]);
}
