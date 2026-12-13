import { NextRequest, NextResponse } from "next/server";
import { createRouteHandlerSupabaseClient } from "@/lib/supabase/route-client";

const RECOVERY_COOKIE_NAME = "sb_admin_recovery_verified";
const RECOVERY_COOKIE_MAX_AGE = 15 * 60; // 15 menit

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

function formatSupabaseErrorDetail(err: {
  code?: string;
  name?: string;
  message?: string;
}): string {
  const code = err.code || err.name || "auth_error";
  const msg = err.message || "Unknown Supabase authentication error";
  return `${code}: ${msg}`;
}

function mapSupabaseRecoveryMessage(
  err: { code?: string; name?: string; message?: string },
  hasVerifierCookie: boolean
): string {
  const combined = `${err.code || ""} ${err.name || ""} ${
    err.message || ""
  }`.toLowerCase();

  if (
    combined.includes("pkce") ||
    combined.includes("code verifier") ||
    combined.includes("code_verifier")
  ) {
    return hasVerifierCookie
      ? "PKCE code verifier tidak cocok dengan tautan reset ini (kemungkinan ada permintaan reset yang lebih baru). Gunakan tautan dari email terbaru atau minta tautan baru."
      : "Cookie PKCE code verifier tidak ditemukan di browser ini. Pastikan Anda membuka tautan dari email pada browser yang sama saat meminta reset password (bukan browser in-app email / mode incognito berbeda).";
  }

  if (
    combined.includes("flow_state_expired") ||
    combined.includes("otp_expired") ||
    combined.includes("expired")
  ) {
    return "Tautan reset password sudah kedaluwarsa. Silakan minta tautan reset baru.";
  }

  if (
    combined.includes("flow_state_not_found") ||
    combined.includes("invalid_grant") ||
    combined.includes("invalid flow state") ||
    combined.includes("bad_code_verifier")
  ) {
    return "Kode pemulihan sudah pernah digunakan, tidak valid, atau tidak cocok dengan sesi permintaan awal. Silakan minta tautan reset baru.";
  }

  return "Gagal memverifikasi tautan reset password dari Supabase. Silakan minta tautan reset baru.";
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const code =
      typeof body?.code === "string" ? body.code.trim() : "";
    const flowId =
      typeof body?.flowId === "string" ? body.flowId.trim() : "";
    const tokenHash =
      typeof body?.tokenHash === "string" ? body.tokenHash.trim() : "";
    const type =
      typeof body?.type === "string" ? body.type.trim().toLowerCase() : "";
    const accessToken =
      typeof body?.accessToken === "string" ? body.accessToken.trim() : "";
    const refreshToken =
      typeof body?.refreshToken === "string" ? body.refreshToken.trim() : "";

    const hasVerifierCookie = request.cookies
      .getAll()
      .some((c) => c.name.includes("code-verifier"));

    const { supabase, applyCookies } =
      createRouteHandlerSupabaseClient(request);

    let exchangeConfirmedRecovery = false;
    let performedExchange = false;

    // 1. Jalankan pertukaran sesi SATU KALI di server (detectSessionInUrl: false)
    if (code) {
      performedExchange = true;
      const { data, error } = await supabase.auth.exchangeCodeForSession(
        code,
        flowId ? { flowId } : undefined
      );

      if (error || !data?.session || !data?.user) {
        const safeErr = {
          status: error?.status,
          code: (error as { code?: string } | null)?.code,
          name: error?.name,
          message: error?.message,
        };
        // Log hanya metadata error aman (NEVER log recovery code atau token)
        console.error("RESET PASSWORD EXCHANGE ERROR:", {
          ...safeErr,
          hasVerifierCookie,
        });

        const detail = error
          ? formatSupabaseErrorDetail(safeErr)
          : "empty_session: Supabase tidak mengembalikan sesi recovery.";

        return NextResponse.json(
          {
            success: false,
            code: safeErr.code || safeErr.name || "EXCHANGE_FAILED",
            supabaseError: detail,
            message: mapSupabaseRecoveryMessage(safeErr, hasVerifierCookie),
          },
          { status: 400 }
        );
      }

      if (
        (data as { redirectType?: string | null }).redirectType === "recovery"
      ) {
        exchangeConfirmedRecovery = true;
      }
    } else if (tokenHash && type === "recovery") {
      performedExchange = true;
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: "recovery",
      });

      if (error || !data?.session || !data?.user) {
        const safeErr = {
          status: error?.status,
          code: (error as { code?: string } | null)?.code,
          name: error?.name,
          message: error?.message,
        };
        console.error("RESET PASSWORD VERIFY OTP ERROR:", safeErr);

        const detail = error
          ? formatSupabaseErrorDetail(safeErr)
          : "empty_session: Supabase tidak mengembalikan sesi recovery.";

        return NextResponse.json(
          {
            success: false,
            code: safeErr.code || safeErr.name || "VERIFY_OTP_FAILED",
            supabaseError: detail,
            message: mapSupabaseRecoveryMessage(safeErr, hasVerifierCookie),
          },
          { status: 400 }
        );
      }

      exchangeConfirmedRecovery = true;
    } else if (accessToken && refreshToken && type === "recovery") {
      performedExchange = true;
      const { data, error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (error || !data?.session || !data?.user) {
        const safeErr = {
          status: error?.status,
          code: (error as { code?: string } | null)?.code,
          name: error?.name,
          message: error?.message,
        };
        console.error("RESET PASSWORD SET SESSION ERROR:", safeErr);

        const detail = error
          ? formatSupabaseErrorDetail(safeErr)
          : "empty_session: Supabase tidak mengembalikan sesi recovery.";

        return NextResponse.json(
          {
            success: false,
            code: safeErr.code || safeErr.name || "SET_SESSION_FAILED",
            supabaseError: detail,
            message: mapSupabaseRecoveryMessage(safeErr, hasVerifierCookie),
          },
          { status: 400 }
        );
      }

      exchangeConfirmedRecovery = true;
    }

    // 2. Verifikasi user aktif ke server Supabase Auth
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user || user.is_anonymous || !user.email) {
      const detail = userError
        ? formatSupabaseErrorDetail({
            code: (userError as { code?: string }).code,
            name: userError.name,
            message: userError.message,
          })
        : "no_recovery_session: Tidak ada sesi pemulihan aktif.";

      return NextResponse.json(
        {
          success: false,
          code: "NO_SESSION",
          supabaseError: detail,
          message:
            "Sesi pemulihan password tidak ditemukan atau sudah kedaluwarsa. Silakan minta tautan reset baru.",
        },
        { status: 401 }
      );
    }

    // 3. Pastikan sesi benar-benar berasal dari alur recovery
    const { data: claimsData } = await supabase.auth.getClaims();
    const amrClaim = claimsData?.claims
      ? (claimsData.claims as Record<string, unknown>).amr
      : undefined;
    const hasVerifiedRecoveryCookie =
      request.cookies.get(RECOVERY_COOKIE_NAME)?.value === user.id;

    const isRecoveryValid =
      exchangeConfirmedRecovery ||
      isRecoverySessionClaims(amrClaim) ||
      hasVerifiedRecoveryCookie;

    if (!isRecoveryValid) {
      return NextResponse.json(
        {
          success: false,
          code: "NOT_RECOVERY_SESSION",
          supabaseError:
            "not_recovery_session: Sesi aktif bukan merupakan sesi password recovery.",
          message:
            "Halaman ini hanya dapat diakses melalui tautan reset password resmi yang dikirim ke email admin.",
        },
        { status: 403 }
      );
    }

    // 4. Validasi hak akses admin pada tabel profiles
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("RESET VERIFY PROFILE CHECK ERROR:", {
        code: profileError.code,
        message: profileError.message,
      });

      return NextResponse.json(
        {
          success: false,
          code: "PROFILE_ERROR",
          supabaseError: `${profileError.code || "profile_error"}: ${
            profileError.message
          }`,
          message: "Gagal memverifikasi hak akses admin.",
        },
        { status: 500 }
      );
    }

    if (!profile) {
      if (performedExchange) {
        await supabase.auth.signOut();
      }
      const forbiddenRes = NextResponse.json(
        {
          success: false,
          code: "NOT_ADMIN",
          supabaseError: "not_admin: Akun tidak terdaftar pada tabel profiles.",
          message: "Akun ini tidak memiliki hak akses admin.",
        },
        { status: 403 }
      );
      return performedExchange ? applyCookies(forbiddenRes) : forbiddenRes;
    }

    // 5. Terapkan seluruh cookie sesi recovery ke browser secara eksplisit sebelum form ditampilkan
    const isHttps =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ===
        "https" || request.nextUrl.protocol === "https:";

    const response = NextResponse.json(
      {
        success: true,
        message: "Sesi pemulihan admin berhasil diverifikasi.",
        data: {
          id: profile.id,
          email: user.email,
          full_name: profile.full_name ?? null,
        },
      },
      { status: 200 }
    );

    applyCookies(response);
    response.cookies.set(RECOVERY_COOKIE_NAME, user.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/api/auth/reset-password",
      maxAge: RECOVERY_COOKIE_MAX_AGE,
    });

    return response;
  } catch (error) {
    console.error("RESET PASSWORD VERIFY API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        code: "SERVER_ERROR",
        message: "Terjadi kesalahan pada server saat memverifikasi tautan.",
      },
      { status: 500 }
    );
  }
}
