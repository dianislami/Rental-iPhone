import { NextRequest, NextResponse } from "next/server";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase/route-client";

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;
const RECOVERY_COOKIE_NAME = "sb_admin_recovery_verified";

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
      supabase: ReturnType<typeof createRouteHandlerSupabaseClient>["supabase"];
      applyCookies: ReturnType<
        typeof createRouteHandlerSupabaseClient
      >["applyCookies"];
    }
  | {
      ok: false;
      status: number;
      code:
        | "NO_SESSION"
        | "NOT_RECOVERY_SESSION"
        | "NOT_ADMIN"
        | "PROFILE_ERROR";
      supabaseError?: string;
      message: string;
      applyCookies?: ReturnType<
        typeof createRouteHandlerSupabaseClient
      >["applyCookies"];
    };

async function verifyRecoveryAdminSession(
  request: NextRequest
): Promise<VerifiedRecoveryAdmin> {
  const { supabase, applyCookies } = createRouteHandlerSupabaseClient(request);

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
      supabaseError: userError
        ? `${(userError as { code?: string }).code || userError.name}: ${
            userError.message
          }`
        : "no_session: Tidak ada sesi recovery aktif.",
      message:
        "Sesi pemulihan password tidak ditemukan atau sudah kedaluwarsa. Silakan minta tautan reset baru.",
    };
  }

  // 2. Pastikan sesi benar-benar berasal dari alur recovery (bukan login biasa)
  const { data: claimsData } = await supabase.auth.getClaims();
  const amrClaim = claimsData?.claims
    ? (claimsData.claims as Record<string, unknown>).amr
    : undefined;
  const hasVerifiedRecoveryCookie =
    request.cookies.get(RECOVERY_COOKIE_NAME)?.value === user.id;

  if (!isRecoverySessionClaims(amrClaim) && !hasVerifiedRecoveryCookie) {
    return {
      ok: false,
      status: 403,
      code: "NOT_RECOVERY_SESSION",
      supabaseError:
        "not_recovery_session: Sesi aktif bukan merupakan sesi password recovery.",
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
    console.error("RESET PASSWORD PROFILE CHECK ERROR:", {
      code: profileError.code,
      message: profileError.message,
    });
    return {
      ok: false,
      status: 500,
      code: "PROFILE_ERROR",
      supabaseError: `${profileError.code || "profile_error"}: ${
        profileError.message
      }`,
      message: "Gagal memverifikasi hak akses admin.",
    };
  }

  if (!profile) {
    await supabase.auth.signOut();
    return {
      ok: false,
      status: 403,
      code: "NOT_ADMIN",
      supabaseError: "not_admin: Akun tidak terdaftar pada tabel profiles.",
      message: "Akun ini tidak memiliki hak akses admin.",
      applyCookies,
    };
  }

  return {
    ok: true,
    userId: profile.id,
    email: user.email,
    fullName: profile.full_name ?? null,
    supabase,
    applyCookies,
  };
}

export async function GET(request: NextRequest) {
  try {
    const check = await verifyRecoveryAdminSession(request);
    if (!check.ok) {
      const errRes = NextResponse.json(
        {
          success: false,
          code: check.code,
          supabaseError: check.supabaseError,
          message: check.message,
        },
        { status: check.status }
      );
      return check.applyCookies ? check.applyCookies(errRes) : errRes;
    }

    const res = NextResponse.json(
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
    return check.applyCookies(res);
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
    const check = await verifyRecoveryAdminSession(request);
    if (!check.ok) {
      const errRes = NextResponse.json(
        {
          success: false,
          code: check.code,
          supabaseError: check.supabaseError,
          message: check.message,
        },
        { status: check.status }
      );
      return check.applyCookies ? check.applyCookies(errRes) : errRes;
    }

    // 3. Perbarui password menggunakan supabase.auth.updateUser()
    const { error: updateError } = await check.supabase.auth.updateUser({
      password,
    });

    if (updateError) {
      const updateCode =
        (updateError as { code?: string }).code || updateError.name || "update_error";
      const supabaseDetail = `${updateCode}: ${updateError.message}`;
      const msgLower = updateError.message.toLowerCase();

      if (
        updateCode === "same_password" ||
        msgLower.includes("same password") ||
        msgLower.includes("different from the old password")
      ) {
        return NextResponse.json(
          {
            success: false,
            code: updateCode,
            supabaseError: supabaseDetail,
            message: "Password baru harus berbeda dari password sebelumnya.",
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
            code: updateCode,
            supabaseError: supabaseDetail,
            message:
              "Sesi pemulihan sudah kedaluwarsa. Silakan minta tautan reset baru.",
          },
          { status: 401 }
        );
      }

      // Log hanya kode & pesan error aman (NEVER log password)
      console.error("RESET PASSWORD UPDATE ERROR:", {
        status: updateError.status,
        code: updateCode,
        message: updateError.message,
      });

      return NextResponse.json(
        {
          success: false,
          code: updateCode,
          supabaseError: supabaseDetail,
          message: "Gagal memperbarui password. Silakan coba lagi.",
        },
        { status: 400 }
      );
    }

    // 4. Akhiri sesi recovery agar admin login ulang menggunakan password baru
    const { error: signOutError } = await check.supabase.auth.signOut();
    if (signOutError) {
      console.error("RESET PASSWORD SIGNOUT ERROR:", {
        status: signOutError.status,
        code: (signOutError as { code?: string }).code,
        message: signOutError.message,
      });
    }

    const isHttps =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ===
        "https" || request.nextUrl.protocol === "https:";

    const response = NextResponse.json(
      {
        success: true,
        message:
          "Password admin berhasil diperbarui. Silakan login kembali menggunakan password baru Anda.",
      },
      { status: 200 }
    );

    check.applyCookies(response);
    response.cookies.set(RECOVERY_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/api/auth/reset-password",
      maxAge: 0,
    });

    return response;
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
