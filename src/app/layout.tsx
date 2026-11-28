import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { PwaRegistrar } from "@/components/PwaRegistrar";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f6f6f3",
};

export const metadata: Metadata = {
  title: "Ônibus Rio — Tempo Real",
  description:
    "Acompanhe ônibus do Rio de Janeiro em tempo real com GTFS-RT e previsão de chegada nos pontos.",
  manifest: "/manifest.json",
  applicationName: "Ônibus Rio",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Ônibus Rio",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem("onibus-rio:theme:v1");var h=new Date().getHours();var t=(p==="light"||p==="dark")?p:(h>=5&&h<18?"light":"dark");document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="color-scheme"]');if(m)m.content=t;var tc=document.querySelector('meta[name="theme-color"]');if(tc)tc.content=t==="dark"?"#0f172a":"#f6f6f3";}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={inter.variable} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased bg-[#f6f6f3] text-slate-900 dark:bg-[#121a24] dark:text-slate-100 selection:bg-sky-200 selection:text-sky-950">
        {children}
        <PwaRegistrar />
      </body>
    </html>
  );
}
