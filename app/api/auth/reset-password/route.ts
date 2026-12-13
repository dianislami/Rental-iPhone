import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

function extractAmrMethods(amrClaim: unknown): string[] {
  if (!Array.isArray(amrClaim)) return [];
  const methods: string[] = [];
  for (const entry of amrClaim) {
    if (typeof entry === "string") {
      methods.push(entry.toLowerCase());
    } else if (
      entry &&
      typeof entry === "object" &&
      "method" in entry &&
      typeof (entry as { method?: unknown }).method === "string"
    ) {
      methods.push((entry as { method: string }).method.toLowerCase());
    }
  }
  return methods;
}

function isRecoverySessionClaims(amrClaim: unknown): boolean {
  const methods = extractAmrMethods(amrClaim);
  if (methods.length === 0) return false;
  return methods.some(
    (m) => m.includes("recovery") || m === "otp" || m === "magiclink"
  );
}

type VerifiedRecoveryAdmin =
  | {
      ok: true;
      userId: string;
      email: string;
      fullName: string | null;
      supabase: Awaited<ReturnType<typeof createClient>>;
    }
  | {
      ok: false;
      status: number;
      code:
        | "NO_SESSION"
        | "NOT_RECOVERY_SESSION"
        | "NOT_ADMIN"
        | "PROFILE_ERROR";
      message: string;
    };

async function verifyRecoveryAdminSession(): Promise<VerifiedRecoveryAdmin> {
  const supabase = await createClient();

  // 1. Verifikasi user aktif ke server Supabase Auth
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || user.is_anonymous || !user.email) {
    return {
      ok: false,
      status: 401,
      code: "NO_SESSION",
      message:
        "Sesi pemulihan password tidak ditemukan atau sudah kedaluwarsa. Silakan minta tautan reset baru.",
    };
  }

  // 2. Pastikan sesi benar-benar berasal dari alur recovery (bukan login biasa)
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return {
      ok: false,
      status: 401,
      code: "NO_SESSION",
      message:
        "Sesi pemulihan tidak valid atau sudah kedaluwarsa. Silakan minta tautan reset baru.",
    };
  }

  const amrClaim = (claimsData.claims as Record<string, unknown>).amr;
  if (!isRecoverySessionClaims(amrClaim)) {
    return {
      ok: false,
      status: 403,
      code: "NOT_RECOVERY_SESSION",
      message:
        "Halaman ini hanya dapat diakses melalui tautan reset password resmi yang dikirim ke email admin.",
    };
  }

  // 3. Validasi hak akses admin pada tabel profiles (mengikuti mekanisme login & /api/auth/me)
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("RESET PASSWORD PROFILE CHECK ERROR:", profileError);
    return {
      ok: false,
      status: 500,
      code: "PROFILE_ERROR",
      message: "Gagal memverifikasi hak akses admin.",
    };
  }

  if (!profile) {
    // Akhiri sesi recovery jika akun bukan admin
    await supabase.auth.signOut();
    return {
      ok: false,
      status: 403,
      code: "NOT_ADMIN",
      message: "Akun ini tidak memiliki hak akses admin.",
    };
  }

  return {
    ok: true,
    userId: profile.id,
    email: user.email,
    fullName: profile.full_name ?? null,
    supabase,
  };
}

export async function GET() {
  try {
    const check = await verifyRecoveryAdminSession();
    if (!check.ok) {
      return NextResponse.json(
        {
          success: false,
          code: check.code,
          message: check.message,
        },
        { status: check.status }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Sesi pemulihan admin valid.",
        data: {
          id: check.userId,
          email: check.email,
          full_name: check.fullName,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("RESET PASSWORD SESSION CHECK ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server saat memverifikasi sesi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";
    const confirmPassword =
      typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    // 1. Validasi password & konfirmasi password
    if (!password || !confirmPassword) {
      return NextResponse.json(
        {
          success: false,
          message: "Password baru dan konfirmasi password wajib diisi.",
        },
        { status: 400 }
      );
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          message: `Password baru minimal terdiri dari ${MIN_PASSWORD_LENGTH} karakter.`,
        },
        { status: 400 }
      );
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          message: `Password baru maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
        },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json(
        {
          success: false,
          message: "Konfirmasi password tidak cocok dengan password baru.",
        },
        { status: 400 }
      );
    }

    // 2. Validasi sesi recovery & hak akses admin
    const check = await verifyRecoveryAdminSession();
    if (!check.ok) {
      return NextResponse.json(
        {
          success: false,
          code: check.code,
          message: check.message,
        },
        { status: check.status }
      );
    }

    // 3. Perbarui password menggunakan supabase.auth.updateUser()
    const { error: updateError } = await check.supabase.auth.updateUser({
      password,
    });

    if (updateError) {
      const msgLower = updateError.message.toLowerCase();
      if (
        msgLower.includes("same password") ||
        msgLower.includes("different from the old password")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Password baru harus berbeda dari password sebelumnya.",
          },
          { status: 400 }
        );
      }

      if (
        msgLower.includes("expired") ||
        msgLower.includes("session") ||
        msgLower.includes("jwt")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Sesi pemulihan sudah kedaluwarsa. Silakan minta tautan reset baru.",
          },
          { status: 401 }
        );
      }

      console.error("RESET PASSWORD UPDATE ERROR:", updateError);
      return NextResponse.json(
        {
          success: false,
          message: "Gagal memperbarui password. Silakan coba lagi.",
        },
        { status: 400 }
      );
    }

    // 4. Akhiri sesi recovery agar admin login ulang menggunakan password baru
    const { error: signOutError } = await check.supabase.auth.signOut();
    if (signOutError) {
      console.error("RESET PASSWORD SIGNOUT ERROR:", signOutError);
    }

    return NextResponse.json(
      {
        success: true,
        message:
          "Password admin berhasil diperbarui. Silakan login kembali menggunakan password baru Anda.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("RESET PASSWORD API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server.",
      },
      { status: 500 }
    );
  }
}
