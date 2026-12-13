import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/live-sync
 * Endpoint ringan untuk mendeteksi perubahan katalog, harga/promo, cabang,
 * dan jadwal kalender ketersediaan melalui HTTPS biasa (kebal terhadap blokir
 * WebSocket wss:// / ERR_SSL_VERSION_OR_CIPHER_MISMATCH di jaringan/ISP tertentu).
 */
export async function GET(request: NextRequest) {
  const unitIdsParam = request.nextUrl.searchParams.get("unitIds") || "";
  const requestedUnitIds = unitIdsParam
    .split(",")
    .map((s) => s.trim())
    .filter((s) => uuidRegex.test(s))
    .slice(0, 12);

  try {
    const supabase = await createClient();
    const serviceClient = createServiceRoleClient();
    const reader = serviceClient || supabase;

    const [iphonesRes, variantsRes, branchesRes, rentalCountsRes, slotsRes] =
      await Promise.all([
        supabase
          .from("iphones")
          .select(
            "id, branch_id, nama_unit, tipe, storage, warna, battery_health, status, deskripsi, image_url, display_order"
          )
          .order("id", { ascending: true }),
        supabase
          .from("price_variants")
          .select(
            "id, iphone_id, nama_varian, harga, harga_promo, badge, promo_start, promo_end, is_active"
          )
          .order("id", { ascending: true }),
        supabase
          .from("branches")
          .select("id, nama_cabang, kota, alamat, google_maps_url")
          .order("id", { ascending: true }),
        (async () => {
          if (serviceClient) {
            const { data } = await serviceClient
              .from("rentals")
              .select("id, iphone_id, status_sewa, tanggal_pengambilan, tanggal_pengembalian")
              .order("id", { ascending: true });
            return data || [];
          }
          const rpc = await supabase.rpc("get_iphone_rental_counts");
          if (!rpc.error && Array.isArray(rpc.data)) {
            return rpc.data;
          }
          const { data } = await supabase
            .from("rentals")
            .select("id, iphone_id, status_sewa, tanggal_pengambilan, tanggal_pengembalian")
            .order("id", { ascending: true });
          return data || [];
        })(),
        (async () => {
          if (requestedUnitIds.length === 0) return [];
          const perUnit = await Promise.all(
            requestedUnitIds.map(async (uid) => {
              if (!serviceClient) {
                const rpc = await supabase.rpc("get_iphone_booked_dates", {
                  p_iphone_id: uid,
                });
                if (!rpc.error && Array.isArray(rpc.data)) {
                  return [uid, rpc.data];
                }
              }
              const { data } = await reader
                .from("rentals")
                .select(
                  "id, tanggal_pengambilan, jam_pengambilan, tanggal_pengembalian, jam_pengembalian, status_sewa"
                )
                .eq("iphone_id", uid)
                .in("status_sewa", ["terjadwal", "sedang_disewa"])
                .order("tanggal_pengambilan", { ascending: true });
              return [uid, data || []];
            })
          );
          return perUnit;
        })(),
      ]);

    const payload = JSON.stringify({
      i: iphonesRes.data || [],
      v: variantsRes.data || [],
      b: branchesRes.data || [],
      r: rentalCountsRes || [],
      s: slotsRes || [],
    });

    const version = createHash("sha1")
      .update(payload)
      .digest("hex")
      .slice(0, 16);

    return NextResponse.json(
      { success: true, version },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("LIVE SYNC API ERROR:", error);
    return NextResponse.json(
      { success: false, version: "" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
