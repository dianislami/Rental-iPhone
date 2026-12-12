
import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { uploadIphoneImage } from "@/lib/supabase/iphone-storage";

// GET: Mengambil seluruh data iPhone
export async function GET() {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("iphones")
      .select(`
        id,
        branch_id,
        nama_unit,
        tipe,
        storage,
        warna,
        battery_health,
        status,
        deskripsi,
        image_url,
        display_order,
        created_at,
        branches (
          nama_cabang,
          kota
        )
      `)
      .order("display_order", { ascending: true });

    if (error) {
      console.error("GET IPHONES ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil data iPhone.",
        },
        { status: 500 }
      );
    }

    // Ambil jumlah pemesanan (transaksi non-dibatalkan)
    // per unit untuk urutan laris/populer
    const rentalCountMap = new Map<string, number>();

    try {
      const serviceClient = createServiceRoleClient();
      if (serviceClient) {
        const { data: svcRentals, error: svcErr } = await serviceClient
          .from("rentals")
          .select("iphone_id")
          .neq("status_sewa", "dibatalkan");

        if (!svcErr && Array.isArray(svcRentals)) {
          svcRentals.forEach((row) => {
            if (row.iphone_id) {
              rentalCountMap.set(
                row.iphone_id,
                (rentalCountMap.get(row.iphone_id) || 0) + 1
              );
            }
          });
        }
      } else {
        const rpcRes = await supabase.rpc(
          "get_iphone_rental_counts"
        );

        if (!rpcRes.error && Array.isArray(rpcRes.data)) {
          rpcRes.data.forEach(
            (row: Record<string, unknown>) => {
              const id =
                typeof row.iphone_id === "string"
                  ? row.iphone_id
                  : "";

              const count = Number(row.rental_count) || 0;

              if (id) rentalCountMap.set(id, count);
            }
          );
        } else {
          const { data: rentalRows, error: rentalErr } =
            await supabase
              .from("rentals")
              .select("iphone_id")
              .neq("status_sewa", "dibatalkan");

          if (!rentalErr && Array.isArray(rentalRows)) {
            rentalRows.forEach((row) => {
              if (row.iphone_id) {
                rentalCountMap.set(
                  row.iphone_id,
                  (rentalCountMap.get(row.iphone_id) || 0) + 1
                );
              }
            });
          }
        }
      }
    } catch {
      // Fallback aman bila RLS membatasi akses tabel rentals
      // untuk publik
    }

    const enrichedData = data.map((unit) => ({
      ...unit,
      rental_count: rentalCountMap.get(unit.id) || 0,
    }));

    return NextResponse.json(
      {
        success: true,
        message: "Data iPhone berhasil diambil.",
        total: enrichedData.length,
        data: enrichedData,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("GET IPHONES API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}

// POST: Menambahkan unit iPhone (khusus admin)
export async function POST(request: NextRequest) {
  try {
    // 1. Memeriksa hak akses admin
    const { admin, response } = await requireAdmin();

    if (response) return response;

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses admin diperlukan.",
        },
        { status: 403 }
      );
    }

    // 2. Membaca request body
    let body;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Request body harus berupa JSON yang valid.",
        },
        { status: 400 }
      );
    }

    // 3. Validasi data wajib
    const requiredFields = [
      "branch_id",
      "nama_unit",
      "tipe",
      "storage",
      "warna",
      "battery_health",
    ];

    for (const field of requiredFields) {
      if (
        typeof body[field] !== "string" ||
        !body[field].trim()
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${field} wajib diisi.`,
          },
          { status: 400 }
        );
      }
    }

    // Validasi Battery Health wajib angka 0 - 100%
    const bhRaw = body.battery_health.trim();
    const bhMatch = bhRaw.match(/^(\d{1,3})%?$/);
    const bhNum = bhMatch ? Number(bhMatch[1]) : NaN;
    if (!bhMatch || !Number.isInteger(bhNum) || bhNum < 0 || bhNum > 100) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Battery Health wajib berupa angka antara 0% sampai 100% (tanpa huruf atau tanda minus).",
        },
        { status: 400 }
      );
    }
    body.battery_health = `${bhNum}%`;

    // 4. Validasi UUID branch_id
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidRegex.test(body.branch_id.trim())) {
      return NextResponse.json(
        {
          success: false,
          message: "Format branch_id tidak valid.",
        },
        { status: 400 }
      );
    }

    // 5. Validasi status
    const allowedStatus = [
      "aktif",
      "perawatan",
      "nonaktif",
    ];

    const status = body.status ?? "aktif";

    if (
      typeof status !== "string" ||
      !allowedStatus.includes(status)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Status harus aktif, perawatan, atau nonaktif.",
        },
        { status: 400 }
      );
    }

    // 6. Validasi display_order
    const displayOrder = body.display_order ?? 0;

    if (
      !Number.isInteger(displayOrder) ||
      displayOrder < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "display_order harus berupa bilangan bulat nonnegatif.",
        },
        { status: 400 }
      );
    }

    // 7. Validasi kolom opsional
    for (const field of ["deskripsi", "image_url"]) {
      if (
        body[field] !== undefined &&
        body[field] !== null &&
        typeof body[field] !== "string"
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${field} harus berupa string atau null.`,
          },
          { status: 400 }
        );
      }
    }

    // 8. Menyimpan data
    const supabase = await createClient();

    let imageUrl = body.image_url?.trim() || null;
    let uploadedFilePath: string | null = null;

    // Upload gambar Base64 ke Supabase Storage
    if (imageUrl?.startsWith("data:")) {
      if (!imageUrl.startsWith("data:image/")) {
        return NextResponse.json(
          {
            success: false,
            message: "Format gambar tidak valid.",
          },
          { status: 400 }
        );
      }

      try {
        const uploaded = await uploadIphoneImage(
          supabase,
          imageUrl
        );

        imageUrl = uploaded.publicUrl;
        uploadedFilePath = uploaded.filePath;
      } catch (error) {
        console.error("UPLOAD IPHONE IMAGE ERROR:", error);

        return NextResponse.json(
          {
            success: false,
            message:
              error instanceof Error
                ? error.message
                : "Gagal mengunggah gambar.",
          },
          { status: 400 }
        );
      }
    }

    // Simpan data unit dengan URL Storage
    const { data, error } = await supabase
      .from("iphones")
      .insert({
        branch_id: body.branch_id.trim(),
        nama_unit: body.nama_unit.trim(),
        tipe: body.tipe.trim(),
        storage: body.storage.trim(),
        warna: body.warna.trim(),
        battery_health: body.battery_health.trim(),
        status,
        deskripsi: body.deskripsi?.trim() || null,
        image_url: imageUrl,
        display_order: displayOrder,
      })
      .select()
      .single();

    if (error) {
      // Hapus file baru jika penyimpanan database gagal
      if (uploadedFilePath) {
        const { error: cleanupError } = await supabase.storage
          .from("iphone-images")
          .remove([uploadedFilePath]);

        if (cleanupError) {
          console.error(
            "CLEANUP IMAGE ERROR:",
            cleanupError
          );
        }
      }

      console.error("CREATE IPHONE ERROR:", error);

      return NextResponse.json(
        {
          success: false,
          message: "Gagal menambahkan unit iPhone.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Unit iPhone berhasil ditambahkan.",
        data,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("CREATE IPHONE API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
