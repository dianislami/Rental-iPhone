"use client";

import React, { useEffect, useState } from "react";

interface ImageBackdropInfo {
  mode: "transparent" | "opaque";
  edgeColor?: string;
  /** Rasio ruang transparan kosong di tepi bawah file PNG (0..0.3) agar ujung bawah objek menempel rata tanpa zoom */
  bottomEmptyRatio?: number;
}

// Cache hasil deteksi latar gambar per URL agar hanya dianalisis sekali per sesi
const backdropCache = new Map<string, ImageBackdropInfo>();

function isLikelyPngUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (lower.startsWith("data:image/png") || lower.startsWith("data:image/webp")) {
    return true;
  }
  const clean = lower.split("?")[0].split("#")[0];
  return clean.endsWith(".png") || clean.endsWith(".webp");
}

function detectImageBackdrop(url: string): Promise<ImageBackdropInfo> {
  const cached = backdropCache.get(url);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    const fallback: ImageBackdropInfo = isLikelyPngUrl(url)
      ? { mode: "transparent", bottomEmptyRatio: 0 }
      : { mode: "opaque", edgeColor: "#ffffff" };

    if (typeof window === "undefined") {
      resolve(fallback);
      return;
    }

    const probe = new window.Image();
    probe.crossOrigin = "anonymous";

    probe.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          backdropCache.set(url, fallback);
          resolve(fallback);
          return;
        }

        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(probe, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Sampel 8 titik di sudut & tepi gambar
        const samplePoints: Array<[number, number]> = [
          [0, 0],
          [size - 1, 0],
          [0, size - 1],
          [size - 1, size - 1],
          [Math.floor(size / 2), 0],
          [Math.floor(size / 2), size - 1],
          [0, Math.floor(size / 2)],
          [size - 1, Math.floor(size / 2)],
        ];

        let transparentCount = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let opaqueCount = 0;

        for (const [px, py] of samplePoints) {
          const offset = (py * size + px) * 4;
          const r = data[offset];
          const g = data[offset + 1];
          const b = data[offset + 2];
          const a = data[offset + 3];
          if (a < 235) {
            transparentCount += 1;
          } else {
            rSum += r;
            gSum += g;
            bSum += b;
            opaqueCount += 1;
          }
        }

        // Jika ada sudut/tepi transparan -> PNG tanpa background (adaptif Light Putih / Dark Hitam)
        if (transparentCount >= 2) {
          // Deteksi baris piksel terbawah yang berisi objek agar celah transparan bawah bisa dirapatkan tanpa zoom
          let maxY = size - 1;
          for (let y = size - 1; y >= 0; y--) {
            let rowHasPixel = false;
            for (let x = 0; x < size; x++) {
              if (data[(y * size + x) * 4 + 3] > 20) {
                rowHasPixel = true;
                break;
              }
            }
            if (rowHasPixel) {
              maxY = y;
              break;
            }
          }

          const rawEmptyBottom = (size - 1 - maxY) / size;
          const bottomEmptyRatio =
            rawEmptyBottom > 0.01 && rawEmptyBottom < 0.3
              ? rawEmptyBottom
              : 0;

          const info: ImageBackdropInfo = {
            mode: "transparent",
            bottomEmptyRatio,
          };
          backdropCache.set(url, info);
          resolve(info);
          return;
        }

        // Gambar punya background sendiri -> pertahankan warna background aslinya
        const avgR = opaqueCount > 0 ? Math.round(rSum / opaqueCount) : 255;
        const avgG = opaqueCount > 0 ? Math.round(gSum / opaqueCount) : 255;
        const avgB = opaqueCount > 0 ? Math.round(bSum / opaqueCount) : 255;
        const info: ImageBackdropInfo = {
          mode: "opaque",
          edgeColor: `rgb(${avgR}, ${avgG}, ${avgB})`,
        };
        backdropCache.set(url, info);
        resolve(info);
      } catch {
        // Jika canvas terkena taint CORS, fallback aman
        backdropCache.set(url, fallback);
        resolve(fallback);
      }
    };

    probe.onerror = () => {
      backdropCache.set(url, fallback);
      resolve(fallback);
    };

    probe.src = url;
  });
}

interface IphoneVisualProps {
  model?: string;
  colorName?: string;
  colorHex?: string;
  imageUrl?: string | null;
  variant?: "hero" | "card" | "detail";
  className?: string;
}

export function IphoneVisual({
  model = "iPhone 16 Pro",
  colorName = "Natural Titanium",
  imageUrl = null,
  variant = "card",
  className = "",
}: IphoneVisualProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [backdropState, setBackdropState] = useState<{
    url: string;
    info: ImageBackdropInfo;
  } | null>(null);

  useEffect(() => {
    if (!imageUrl || failedImageUrl === imageUrl) return;
    let active = true;
    void detectImageBackdrop(imageUrl).then((info) => {
      if (active) {
        setBackdropState({ url: imageUrl, info });
      }
    });
    return () => {
      active = false;
    };
  }, [imageUrl, failedImageUrl]);

  if (imageUrl && failedImageUrl !== imageUrl) {
    const resolvedBackdrop: ImageBackdropInfo =
      backdropState?.url === imageUrl
        ? backdropState.info
        : backdropCache.get(imageUrl) ||
          (isLikelyPngUrl(imageUrl)
            ? { mode: "transparent", bottomEmptyRatio: 0 }
            : { mode: "opaque", edgeColor: "#ffffff" });

    const isTransparent = resolvedBackdrop.mode === "transparent";
    const bottomShiftPct =
      isTransparent && resolvedBackdrop.bottomEmptyRatio
        ? resolvedBackdrop.bottomEmptyRatio * 100
        : 0;

    return (
      <div
        style={
          !isTransparent && resolvedBackdrop.edgeColor
            ? { backgroundColor: resolvedBackdrop.edgeColor }
            : undefined
        }
        className={`relative flex items-end justify-center overflow-hidden transition-colors duration-300 ${
          isTransparent ? "iphone-stage-transparent" : ""
        } ${className}`}
      >
        <div className="h-full w-full origin-bottom transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={`${model} - ${colorName}`}
            onError={() => setFailedImageUrl(imageUrl)}
            style={
              bottomShiftPct > 0
                ? { transform: `translateY(${bottomShiftPct}%)` }
                : undefined
            }
            className={`block h-full w-full ${
              isTransparent
                ? "object-contain object-bottom"
                : "object-cover object-center"
            }`}
          />
        </div>
      </div>
    );
  }

  const lowerColor = colorName.toLowerCase();
  const isPro = model.toLowerCase().includes("pro");

  // Frame & backplate gradients matching Apple Titanium / Aluminum finishes
  let bodyStart = "#B5B0A8";
  let bodyMid = "#8F8A82";
  let bodyEnd = "#6A665F";
  let screenAccent = "#0071E3";

  if (lowerColor.includes("desert") || lowerColor.includes("gold")) {
    bodyStart = "#DECDBB";
    bodyMid = "#C2AF99";
    bodyEnd = "#9B8772";
    screenAccent = "#0071E3";
  } else if (lowerColor.includes("blue") && lowerColor.includes("titanium")) {
    bodyStart = "#68778A";
    bodyMid = "#495668";
    bodyEnd = "#2E3846";
    screenAccent = "#0071E3";
  } else if (lowerColor.includes("ultramarine") || lowerColor.includes("blue")) {
    bodyStart = "#5E7BFF";
    bodyMid = "#3A58E0";
    bodyEnd = "#1E36A8";
    screenAccent = "#38BDF8";
  } else if (lowerColor.includes("black") || lowerColor.includes("space")) {
    bodyStart = "#4C4C4E";
    bodyMid = "#2C2C2E";
    bodyEnd = "#18181A";
    screenAccent = "#0071E3";
  } else if (lowerColor.includes("white") || lowerColor.includes("silver")) {
    bodyStart = "#F7F7F5";
    bodyMid = "#E2E2DE";
    bodyEnd = "#C7C7C2";
    screenAccent = "#0071E3";
  } else if (lowerColor.includes("purple")) {
    bodyStart = "#766982";
    bodyMid = "#554961";
    bodyEnd = "#382F42";
    screenAccent = "#60A5FA";
  }

  if (variant === "hero") {
    return (
      <div
        className={`relative flex items-center justify-center select-none ${className}`}
      >
        {/* Subtle Apple Blue ambient studio glow */}
        <div
          className="absolute inset-8 rounded-full opacity-30 blur-3xl pointer-events-none"
          style={{
            background:
              "radial-gradient(circle, rgba(0,113,227,0.38) 0%, rgba(154,150,142,0.18) 55%, transparent 80%)",
          }}
        />

        <svg
          viewBox="0 0 420 440"
          className="w-full h-full max-w-[390px] drop-shadow-[0_28px_45px_rgba(0,35,80,0.16)]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="heroBackGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#D6C7B5" />
              <stop offset="48%" stopColor="#B5A38F" />
              <stop offset="100%" stopColor="#8A7967" />
            </linearGradient>
            <linearGradient id="heroFrontMetal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#9A968E" />
              <stop offset="50%" stopColor="#52514E" />
              <stop offset="100%" stopColor="#262628" />
            </linearGradient>
            <linearGradient id="heroScreenWallpaper" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#051329" />
              <stop offset="35%" stopColor="#003E85" />
              <stop offset="68%" stopColor="#0071E3" />
              <stop offset="100%" stopColor="#80BFFF" />
            </linearGradient>
            <linearGradient id="heroScreenWave" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="45%" stopColor="#0071E3" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#030B17" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="lensGlass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="50%" stopColor="#090D16" />
              <stop offset="100%" stopColor="#004185" />
            </linearGradient>
          </defs>

          {/* Floor studio shadow */}
          <ellipse
            cx="210"
            cy="396"
            rx="138"
            ry="14"
            fill="#00234B"
            fillOpacity="0.14"
          />

          {/* LEFT DEVICE: iPhone 16 Pro Back View (Titanium) */}
          <g transform="translate(56, 62)">
            <rect
              x="0"
              y="0"
              width="148"
              height="306"
              rx="28"
              fill="url(#heroBackGrad)"
              stroke="#E6DBD0"
              strokeWidth="2"
            />
            {/* Inner frosted glass back */}
            <rect
              x="5"
              y="5"
              width="138"
              height="296"
              rx="24"
              fill="url(#heroBackGrad)"
              stroke="#FFFFFF"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            {/* Camera bump plateau */}
            <rect
              x="14"
              y="14"
              width="74"
              height="76"
              rx="20"
              fill="#C7B6A2"
              fillOpacity="0.7"
              stroke="#EFE6DC"
              strokeWidth="1.2"
            />
            {/* 3 Pro Camera Lenses */}
            <circle
              cx="34"
              cy="34"
              r="15"
              fill="url(#lensGlass)"
              stroke="#D8C8B6"
              strokeWidth="2.5"
            />
            <circle cx="34" cy="34" r="6" fill="#0F172A" />
            <circle cx="31" cy="31" r="2.2" fill="#38BDF8" fillOpacity="0.8" />

            <circle
              cx="34"
              cy="70"
              r="15"
              fill="url(#lensGlass)"
              stroke="#D8C8B6"
              strokeWidth="2.5"
            />
            <circle cx="34" cy="70" r="6" fill="#0F172A" />
            <circle cx="31" cy="67" r="2.2" fill="#38BDF8" fillOpacity="0.8" />

            <circle
              cx="68"
              cy="52"
              r="15"
              fill="url(#lensGlass)"
              stroke="#D8C8B6"
              strokeWidth="2.5"
            />
            <circle cx="68" cy="52" r="6" fill="#0F172A" />
            <circle cx="65" cy="49" r="2.2" fill="#38BDF8" fillOpacity="0.8" />

            {/* Flash & LiDAR */}
            <circle cx="68" cy="27" r="5.5" fill="#FDE68A" fillOpacity="0.9" />
            <circle cx="68" cy="76" r="5.5" fill="#334155" />

            {/* Subtle Apple-inspired emblem in center */}
            <circle
              cx="74"
              cy="152"
              r="13"
              fill="#FFFFFF"
              fillOpacity="0.28"
            />
            <path
              d="M78 134 C78 130, 83 128, 84 128 C84 132, 80 135, 78 134 Z"
              fill="#FFFFFF"
              fillOpacity="0.35"
            />
          </g>

          {/* RIGHT DEVICE: iPhone 16 Pro Max Front/Angled Display */}
          <g transform="translate(188, 38)">
            {/* Titanium side rail depth */}
            <rect
              x="-6"
              y="3"
              width="166"
              height="332"
              rx="32"
              fill="#8D867E"
            />
            {/* Front bezel */}
            <rect
              x="0"
              y="0"
              width="166"
              height="336"
              rx="32"
              fill="url(#heroFrontMetal)"
              stroke="#D6D3CD"
              strokeWidth="1.5"
            />
            {/* OLED Screen */}
            <rect
              x="6"
              y="6"
              width="154"
              height="324"
              rx="27"
              fill="url(#heroScreenWallpaper)"
            />
            {/* iOS 18 Pro Titanium Ribbon Graphic */}
            <path
              d="M6 120 C55 85, 115 155, 160 95 L160 280 C110 310, 55 230, 6 270 Z"
              fill="url(#heroScreenWave)"
            />
            <circle
              cx="83"
              cy="175"
              r="52"
              fill="#0071E3"
              fillOpacity="0.25"
            />
            {/* Dynamic Island */}
            <rect
              x="54"
              y="15"
              width="58"
              height="16"
              rx="8"
              fill="#000000"
            />
            <circle cx="101" cy="23" r="3.5" fill="#0B2545" />
            {/* Lock screen clock */}
            <text
              x="83"
              y="78"
              textAnchor="middle"
              fill="#FFFFFF"
              fillOpacity="0.92"
              fontSize="34"
              fontWeight="700"
              fontFamily="-apple-system, SF Pro Display, sans-serif"
            >
              09:41
            </text>
            <text
              x="83"
              y="48"
              textAnchor="middle"
              fill="#E2E8F0"
              fillOpacity="0.8"
              fontSize="9"
              fontWeight="500"
              fontFamily="-apple-system, SF Pro Text, sans-serif"
            >
              Rab, 24 Nov • Banda Aceh
            </text>
            {/* Bottom home indicator */}
            <rect
              x="56"
              y="320"
              width="54"
              height="3.5"
              rx="1.75"
              fill="#FFFFFF"
              fillOpacity="0.75"
            />
          </g>
        </svg>
      </div>
    );
  }

  // Card or Detail Studio Render
  const uniqueId = `${model.replace(/\s+/g, "-")}-${colorName.replace(
    /\s+/g,
    "-"
  )}-${variant}`;

  return (
    <div
      className={`relative flex items-center justify-center select-none ${className}`}
    >
      <svg
        viewBox="0 0 280 240"
        className="w-full h-full max-h-[210px] transition-transform duration-500 group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient
            id={`body-${uniqueId}`}
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            <stop offset="0%" stopColor={bodyStart} />
            <stop offset="50%" stopColor={bodyMid} />
            <stop offset="100%" stopColor={bodyEnd} />
          </linearGradient>
          <linearGradient
            id={`screen-${uniqueId}`}
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            <stop offset="0%" stopColor="#071930" />
            <stop offset="45%" stopColor="#004494" />
            <stop offset="80%" stopColor={screenAccent} />
            <stop offset="100%" stopColor="#93C5FD" />
          </linearGradient>
        </defs>

        {/* Studio Pedestal / Shadow */}
        <ellipse
          cx="140"
          cy="214"
          rx="78"
          ry="9"
          fill="#002B5B"
          fillOpacity="0.12"
        />

        {/* Back Titanium Housing */}
        <g transform="translate(68, 18)">
          <rect
            x="0"
            y="8"
            width="88"
            height="178"
            rx="18"
            fill={`url(#body-${uniqueId})`}
            stroke="#FFFFFF"
            strokeOpacity="0.5"
            strokeWidth="1.5"
          />
          {/* Camera Module */}
          <rect
            x="8"
            y="16"
            width="44"
            height="46"
            rx="12"
            fill={bodyStart}
            fillOpacity="0.65"
            stroke="#FFFFFF"
            strokeOpacity="0.45"
          />
          <circle
            cx="20"
            cy="28"
            r="8.5"
            fill="#0F172A"
            stroke={bodyStart}
            strokeWidth="1.6"
          />
          <circle
            cx="20"
            cy="49"
            r="8.5"
            fill="#0F172A"
            stroke={bodyStart}
            strokeWidth="1.6"
          />
          {isPro && (
            <circle
              cx="39"
              cy="38.5"
              r="8.5"
              fill="#0F172A"
              stroke={bodyStart}
              strokeWidth="1.6"
            />
          )}
          <circle cx="39" cy="23" r="3" fill="#FDE68A" />
        </g>

        {/* Front Display Overlapping */}
        <g transform="translate(120, 14)">
          <rect
            x="0"
            y="0"
            width="92"
            height="186"
            rx="19"
            fill="#1D1D1F"
            stroke={bodyStart}
            strokeWidth="2"
          />
          <rect
            x="4"
            y="4"
            width="84"
            height="178"
            rx="15"
            fill={`url(#screen-${uniqueId})`}
          />
          {/* Glowing abstract ribbon on screen */}
          <path
            d="M4 75 C32 52, 60 95, 88 60 L88 150 C60 170, 32 125, 4 148 Z"
            fill="#FFFFFF"
            fillOpacity="0.22"
          />
          {/* Dynamic Island */}
          <rect x="30" y="10" width="32" height="9" rx="4.5" fill="#000000" />
          {/* Clock */}
          <text
            x="46"
            y="44"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="18"
            fontWeight="700"
            fontFamily="-apple-system, SF Pro Display, sans-serif"
          >
            09:41
          </text>
          {/* Home bar */}
          <rect
            x="31"
            y="175"
            width="30"
            height="2.5"
            rx="1.25"
            fill="#FFFFFF"
            fillOpacity="0.8"
          />
        </g>
      </svg>
    </div>
  );
}
