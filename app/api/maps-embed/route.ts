import { NextRequest, NextResponse } from "next/server";
import {
  extractGoogleMapsEmbedFromUrl,
  getFallbackGoogleMapsEmbedUrl,
} from "@/lib/public-data";

const ALLOWED_MAPS_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "google.com",
  "www.google.com",
  "maps.google.com",
  "google.co.id",
  "www.google.co.id",
]);

export async function GET(request: NextRequest) {
  const rawUrl = (request.nextUrl.searchParams.get("url") || "").trim();
  const fallback = (
    request.nextUrl.searchParams.get("fallback") || "Aceh, Indonesia"
  ).trim();
  const fallbackEmbed = getFallbackGoogleMapsEmbedUrl(fallback);

  if (!rawUrl) {
    return NextResponse.json(
      { success: true, embedUrl: fallbackEmbed },
      { status: 200, headers: { "Cache-Control": "public, max-age=3600" } }
    );
  }

  // Cek apakah sudah bisa langsung diekstrak tanpa redirect
  const direct = extractGoogleMapsEmbedFromUrl(rawUrl);
  if (direct) {
    return NextResponse.json(
      { success: true, embedUrl: direct },
      { status: 200, headers: { "Cache-Control": "public, max-age=3600" } }
    );
  }

  try {
    const parsed = new URL(rawUrl);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      !ALLOWED_MAPS_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return NextResponse.json(
        { success: true, embedUrl: fallbackEmbed },
        { status: 200, headers: { "Cache-Control": "public, max-age=3600" } }
      );
    }

    // Ikuti redirect tautan pendek (maps.app.goo.gl / goo.gl) di sisi server
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(parsed.toString(), {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; SewaIPhoneMapsResolver/1.0)",
        },
      });
      const resolvedUrl = res.url || rawUrl;
      const extracted = extractGoogleMapsEmbedFromUrl(resolvedUrl);
      if (extracted) {
        return NextResponse.json(
          { success: true, embedUrl: extracted },
          { status: 200, headers: { "Cache-Control": "public, max-age=3600" } }
        );
      }

      // Coba baca koordinat dari HTML/canonical link jika URL final tidak punya @lat,lng
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("text/html")) {
        const html = (await res.text()).slice(0, 60000);
        const canonicalMatch = html.match(
          /https:\/\/www\.google\.com\/maps\/[^"'\s<>]+/i
        );
        if (canonicalMatch) {
          const fromHtml = extractGoogleMapsEmbedFromUrl(
            canonicalMatch[0].replace(/&amp;/g, "&")
          );
          if (fromHtml) {
            return NextResponse.json(
              { success: true, embedUrl: fromHtml },
              {
                status: 200,
                headers: { "Cache-Control": "public, max-age=3600" },
              }
            );
          }
        }
      }
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    // Fallback aman ke query alamat cabang
  }

  return NextResponse.json(
    { success: true, embedUrl: fallbackEmbed },
    { status: 200, headers: { "Cache-Control": "public, max-age=300" } }
  );
}
