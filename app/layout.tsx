import type { Metadata } from "next";
import "./globals.css";
import "./theme.css";

export const metadata: Metadata = {
  title: "iRent",
  description:
    "Sewa iPhone seri terbaru untuk konten, liburan, atau event. Baterai 90%+, perlindungan AppleCare+ Shield, dan serah terima instan di 4 cabang resmi Aceh.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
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
        <link
          rel="stylesheet"
          href="https://fonts.cdnfonts.com/css/sf-pro-display"
        />
        <link
          rel="stylesheet"
          href="https://fonts.cdnfonts.com/css/sf-pro-text"
        />
      </head>
      <body className="min-h-full flex flex-col bg-white text-[#1D1D1F] selection:bg-[#0071E3]/15 selection:text-[#0071E3]">
        {children}
      </body>
    </html>
  );
}
