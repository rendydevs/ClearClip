import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DM_Mono, Instrument_Sans } from "next/font/google";
import { MotionProvider } from "@/components/motion-provider";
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
  title: "ClearClip — Video & gambar buram, jadi jernih.",
  description:
    "ClearClip menajamkan detail dan mengurangi noise video serta gambar dari galeri HP-mu. Unggah lewat web, terima hasil HD lewat WhatsApp. Video 90–180 detik dipecah dua bagian setelah persetujuan.",
  applicationName: "ClearClip",
  keywords: [
    "AI video enhancer",
    "penjernih video",
    "penjernih gambar",
    "enhance foto",
    "video status WhatsApp",
    "upgrade resolusi video",
    "denoise video",
  ],
  openGraph: {
    title: "ClearClip — Video & gambar buram, jadi jernih.",
    description:
      "Penjernih video dan gambar untuk Status WhatsApp. Video sampai 180 detik dibagi dua bagian setelah persetujuan, tanpa daftar akun.",
    type: "website",
    locale: "id_ID",
    siteName: "ClearClip",
  },
  twitter: {
    card: "summary_large_image",
    title: "ClearClip — Video & gambar buram, jadi jernih.",
    description:
      "Penjernih video dan gambar untuk Status WhatsApp. Video sampai 180 detik dibagi dua bagian setelah persetujuan, tanpa daftar akun.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#282828",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="id"
      className={`${instrumentSans.variable} ${dmMono.variable}`}
    >
      <body>
        <MotionProvider>
          <SmoothScroll>{children}</SmoothScroll>
        </MotionProvider>
      </body>
    </html>
  );
}
