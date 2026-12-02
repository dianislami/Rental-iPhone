import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BookedSlot {
  id: string;
  tanggal_pengambilan: string;
  tanggal_pengembalian: string;
  status_sewa: "terjadwal" | "sedang_disewa";
}

// GET: Mengambil jadwal sewa aktif/terjadwal milik satu unit iPhone (tanpa data pribadi pelanggan)
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { id } = await params;

    if (!uuidRegex.test(id)) {
      return NextResponse.json(
        { success: false, message: "ID unit iPhone tidak valid." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 1. Coba RPC publik (jika sudah dibuat di Supabase agar aman dengan RLS ketat)
    const rpcRes = await supabase.rpc("get_iphone_booked_dates", {
      p_iphone_id: id,
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      const normalized: BookedSlot[] = rpcRes.data.map(
        (row: Record<string, unknown>, idx: number) => ({
          id: String(row.id || `slot-${idx}`),
          tanggal_pengambilan: String(row.tanggal_pengambilan || "").slice(
            0,
            10
          ),
          tanggal_pengembalian: String(row.tanggal_pengembalian || "").slice(
            0,
            10
          ),
          status_sewa:
            row.status_sewa === "sedang_disewa"
              ? "sedang_disewa"
              : "terjadwal",
        })
      );

      return NextResponse.json(
        {
          success: true,
          data: normalized,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    // 2. Fallback: Query langsung kolom tanggal saja dari tabel rentals (hanya terjadwal & sedang_disewa)
    const { data, error } = await supabase
      .from("rentals")
      .select("id, tanggal_pengambilan, tanggal_pengembalian, status_sewa")
      .eq("iphone_id", id)
      .in("status_sewa", ["terjadwal", "sedang_disewa"])
      .order("tanggal_pengambilan", { ascending: true });

    if (error) {
      console.error("GET IPHONE AVAILABILITY ERROR:", error);
      return NextResponse.json(
        {
          success: true,
          data: [],
          rls_restricted: true,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const slots: BookedSlot[] = (data || []).map((row) => ({
      id: String(row.id),
      tanggal_pengambilan: String(row.tanggal_pengambilan || "").slice(0, 10),
      tanggal_pengembalian: String(row.tanggal_pengembalian || "").slice(0, 10),
      status_sewa:
        row.status_sewa === "sedang_disewa" ? "sedang_disewa" : "terjadwal",
    }));

    return NextResponse.json(
      {
        success: true,
        data: slots,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("GET IPHONE AVAILABILITY API ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan saat memeriksa kalender ketersediaan.",
        data: [],
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
