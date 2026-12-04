# Dokumentasi Testing Supabase

## 1. Tujuan

File ini berisi dokumentasi kode yang sebelumnya digunakan untuk menguji koneksi antara aplikasi Next.js dengan database Supabase.

Pengujian dilakukan dengan mengambil data cabang dari tabel `branches` untuk memastikan koneksi database berjalan dengan baik.

## 2. Endpoint Sebelumnya

**Method:** GET

**URL:** `/api/test-supabase`

**Lokasi sebelumnya:** `app/api/test-supabase/route.ts`

## 3. Source Code

Kode berikut merupakan implementasi endpoint testing yang digunakan sebelumnya.

```typescript
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("branches")
      .select("id, nama_cabang, kota")
      .order("nama_cabang");

    if (error) {
      return NextResponse.json(
        {
          success: false,
          message: "Gagal mengambil data cabang",
          error: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Koneksi Supabase berhasil",
      total: data.length,
      data,
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server",
      },
      { status: 500 }
    );
  }
}
```

## 4. Keterangan

Endpoint ini digunakan selama tahap pengembangan untuk memeriksa koneksi aplikasi dengan Supabase serta memastikan data cabang dapat diambil.

Endpoint telah dipindahkan dari direktori API aplikasi dan disimpan sebagai dokumentasi pengembangan.

**Catatan:** Source code ini hanya untuk dokumentasi dan tidak digunakan sebagai endpoint aktif pada aplikasi production.