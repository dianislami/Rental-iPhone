import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

interface BufferedCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

/**
 * Membuat Supabase Server Client yang terikat langsung ke cookie request &
 * menampung seluruh perubahan Set-Cookie agar dapat diterapkan secara eksplisit
 * ke NextResponse (hanya saat operasi berhasil jika diperlukan).
 */
export function createRouteHandlerSupabaseClient(request: NextRequest) {
  const bufferedCookies = new Map<string, BufferedCookie>();
  const bufferedHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          const merged = new Map<string, string>();
          for (const c of request.cookies.getAll()) {
            merged.set(c.name, c.value);
          }
          for (const [name, entry] of bufferedCookies.entries()) {
            if (entry.value === "" && entry.options.maxAge === 0) {
              merged.delete(name);
            } else {
              merged.set(name, entry.value);
            }
          }
          return Array.from(merged.entries()).map(([name, value]) => ({
            name,
            value,
          }));
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value, options } of cookiesToSet) {
            bufferedCookies.set(name, { name, value, options });
          }
          if (headers) {
            for (const [key, value] of Object.entries(headers)) {
              bufferedHeaders[key] = value;
            }
          }
        },
      },
    }
  );

  function applyCookies(response: NextResponse): NextResponse {
    const isHttps =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ===
        "https" || request.nextUrl.protocol === "https:";

    for (const { name, value, options } of bufferedCookies.values()) {
      response.cookies.set(name, value, {
        ...options,
        path: options.path ?? "/",
        sameSite: options.sameSite ?? "lax",
        secure: options.secure ?? isHttps,
      });
    }

    for (const [key, value] of Object.entries(bufferedHeaders)) {
      response.headers.set(key, value);
    }

    return response;
  }

  return { supabase, applyCookies };
}
