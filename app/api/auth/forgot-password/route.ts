import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const NEUTRAL_SUCCESS_MESSAGE =
  "Jika email tersebut terdaftar sebagai akun admin, tautan reset password telah dikirim. Silakan periksa kotak masuk atau folder spam Anda.";

function resolveResetPasswordRedirectUrl(request: NextRequest): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const host = (
    forwardedHost ||
    request.headers.get("host") ||
    request.nextUrl.host ||
    ""
  )
    .trim()
    .toLowerCase();

  if (host === "admin.sewaiphoneaceh.com") {
    return "https://admin.sewaiphoneaceh.com/reset-password";
  }

  if (host === "localhost:3000" || host === "127.0.0.1:3000") {
    return "http://localhost:3000/reset-password";
  }

  const envAdminUrl = process.env.NEXT_PUBLIC_ADMIN_URL?.trim();
  if (envAdminUrl) {
    return `${envAdminUrl.replace(/\/+$/, "")}/reset-password`;
  }

  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const proto =
    forwardedProto ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https");

  if (host) {
    return `${proto}://${host}/reset-password`;
  }

  return `${request.nextUrl.origin}/reset-password`;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email) {
      return NextResponse.json(
        {
          success: false,
          message: "Alamat email wajib diisi.",
        },
        { status: 400 }
      );
    }

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      return NextResponse.json(
        {
          success: false,
          message: "Format alamat email tidak valid.",
        },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const redirectTo = resolveResetPasswordRedirectUrl(request);

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    });

    if (error) {
      const errorStatus = typeof error.status === "number" ? error.status : 0;
      const errorCode =
        typeof (error as { code?: unknown }).code === "string"
          ? (error as { code?: string }).code
          : "";

      if (
        errorStatus === 429 ||
        errorCode === "over_email_send_rate_limit" ||
        error.message.toLowerCase().includes("rate limit")
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Terlalu banyak permintaan reset password. Silakan tunggu beberapa menit sebelum mencoba lagi.",
          },
          { status: 429 }
        );
      }

      // Log di server tanpa membocorkan apakah akun terdaftar atau tidak ke client
      console.error("FORGOT PASSWORD SUPABASE ERROR:", {
        status: errorStatus,
        code: errorCode,
        message: error.message,
      });
    }

    return NextResponse.json(
      {
        success: true,
        message: NEUTRAL_SUCCESS_MESSAGE,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("FORGOT PASSWORD API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Terjadi kesalahan pada server. Silakan coba lagi.",
      },
      { status: 500 }
    );
  }
}
