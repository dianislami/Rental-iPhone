import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./fonts.css";
import "./theme.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: "Sewa iPhone",
  description:
    "Sewa iPhone seri terbaru untuk konten, liburan, atau event. Baterai 90%+, perlindungan AppleCare+ Shield, dan serah terima instan di 4 cabang resmi Aceh.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('irent-theme');var isDark=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',isDark);document.documentElement.setAttribute('data-theme',isDark?'dark':'light');document.documentElement.style.colorScheme=isDark?'dark':'light';}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-white text-[#1D1D1F] selection:bg-[#0071E3]/15 selection:text-[#0071E3]">
        {children}
      </body>
    </html>
  );
}
