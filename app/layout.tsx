import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DM_Mono, Instrument_Sans } from "next/font/google";
import { MotionProvider } from "@/components/motion-provider";
import { SiteLoader } from "@/components/site-loader";
import { SmoothScroll } from "@/components/smooth-scroll";
import "lenis/dist/lenis.css";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument",
  display: "swap",
});

const dmMono = DM_Mono({
  weight: ["400", "500"],
  subsets: ["latin"],
  variable: "--font-dm-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.CLEARCLIP_SITE_URL ?? "https://www.clearclip.my.id",
  ),
  title: "ClearClip — Kualitas video & gambar untuk Status WhatsApp & TikTok",
  description:
    "ClearClip meningkatkan kualitas video dan gambar dari galeri HP agar lebih jernih untuk Status WhatsApp. Mode gratis mengirim hasil lewat grup ClearClip yang dikelola Hermes, dengan mention nama dan hapus otomatis 5 menit. Premium segera hadir.",
  applicationName: "ClearClip",
  keywords: [
    "AI video enhancer",
    "penjernih video",
    "penjernih gambar",
    "enhance foto",
    "video status WhatsApp",
    "kualitas video TikTok",
    "upload video TikTok",
    "penjernih video media sosial",
    "upgrade resolusi video",
    "denoise video",
  ],
  openGraph: {
    title: "ClearClip — Kualitas video & gambar untuk Status WhatsApp & TikTok",
    description:
      "Tingkatkan kualitas video dan gambar untuk Status WhatsApp. Mode gratis mengirim hasil ke grup ClearClip lewat Hermes dengan mention nama dan hapus otomatis 5 menit. Premium segera hadir.",
    type: "website",
    locale: "id_ID",
    siteName: "ClearClip",
  },
  twitter: {
    card: "summary_large_image",
    title: "ClearClip — Kualitas video & gambar untuk Status WhatsApp & TikTok",
    description:
      "Tingkatkan kualitas video dan gambar untuk Status WhatsApp. Mode gratis mengirim hasil ke grup ClearClip lewat Hermes dengan mention nama dan hapus otomatis 5 menit. Premium segera hadir.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#282828",
  colorScheme: "light dark",
};

const themeScript =
  '(function(){try{var stored=localStorage.getItem("clearclip-theme");var dark=stored?stored==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;var theme=dark?"dark":"light";document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;}catch(e){}})();';

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="id"
      className={`${instrumentSans.variable} ${dmMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <noscript>
          <style>{`[data-site-loader]{display:none!important}`}</style>
        </noscript>
      </head>
      <body>
        <MotionProvider>
          <SmoothScroll>
            {children}
            <SiteLoader />
          </SmoothScroll>
        </MotionProvider>
      </body>
    </html>
  );
}
