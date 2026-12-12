import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";

const FALLBACK_PHONE = "+62 821-6273-4684";

export function normalizeWaNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "6282162734684";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  return `62${digits}`;
}

export async function GET() {
  try {
    // 0. Jika SUPABASE_SERVICE_ROLE_KEY tersedia, baca nomor admin utama langsung dari tabel profiles
    const serviceClient = createServiceRoleClient();
    if (serviceClient) {
      const { data: svcProfile, error: svcErr } = await serviceClient
        .from("profiles")
        .select("phone")
        .eq("role", "admin")
        .not("phone", "is", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (!svcErr && svcProfile?.phone && String(svcProfile.phone).trim()) {
        const phone = String(svcProfile.phone).trim();
        return NextResponse.json(
          {
            success: true,
            phone,
            wa_number: normalizeWaNumber(phone),
          },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    const supabase = await createClient();

    // 1. Coba RPC publik (jika sudah dibuat di Supabase untuk bypass RLS profiles)
    const rpcRes = await supabase.rpc("get_admin_contact_phone");
    if (!rpcRes.error && typeof rpcRes.data === "string" && rpcRes.data.trim()) {
      const phone = rpcRes.data.trim();
      return NextResponse.json(
        {
          success: true,
          phone,
          wa_number: normalizeWaNumber(phone),
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    // 2. Fallback query langsung ke tabel profiles untuk akun admin yang memiliki phone
    const { data, error } = await supabase
      .from("profiles")
      .select("phone")
      .eq("role", "admin")
      .not("phone", "is", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    const phone =
      !error && data?.phone && String(data.phone).trim()
        ? String(data.phone).trim()
        : FALLBACK_PHONE;

    return NextResponse.json(
      {
        success: true,
        phone,
        wa_number: normalizeWaNumber(phone),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      {
        success: true,
        phone: FALLBACK_PHONE,
        wa_number: normalizeWaNumber(FALLBACK_PHONE),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}
