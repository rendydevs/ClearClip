import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DM_Mono, Instrument_Sans } from "next/font/google";
import { MotionProvider } from "@/components/motion-provider";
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
  title: "ClearClip — Video buram, jadi jernih.",
  description:
    "ClearClip menajamkan detail dan mengurangi noise video dari galeri HP-mu. Unggah, biarkan AI memprosesnya, lalu bandingkan dan simpan sebagai MP4 H.264.",
  applicationName: "ClearClip",
  keywords: [
    "AI video enhancer",
    "penjernih video",
    "video status WhatsApp",
    "video TikTok",
    "upgrade resolusi video",
    "denoise video",
  ],
  openGraph: {
    title: "ClearClip — Video buram, jadi jernih.",
    description:
      "Penjernih video bertenaga AI untuk video dari galeri HP. Satu mode standar, tanpa daftar akun.",
    type: "website",
    locale: "id_ID",
    siteName: "ClearClip",
  },
  twitter: {
    card: "summary_large_image",
    title: "ClearClip — Video buram, jadi jernih.",
    description:
      "Penjernih video bertenaga AI untuk video dari galeri HP. Satu mode standar, tanpa daftar akun.",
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
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
