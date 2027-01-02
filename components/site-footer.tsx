import { Logo } from "@/components/brand/logo";
import { Contributors } from "@/components/contributors";

const FOOTER_LINKS = [
  { href: "/#cara-kerja", label: "Cara Kerja" },
  { href: "/#mode", label: "Mode Standar" },
  { href: "/#demo", label: "Demo" },
  { href: "/#hasil", label: "Galeri" },
  { href: "/#privasi", label: "Privasi" },
  { href: "/profile", label: "Profil" },
  { href: "/premium", label: "Premium · Coming soon" },
];

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-cream/10 bg-void text-cream">
      <div className="container-wide py-10 md:py-12">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-[330px]">
            <Logo />
            <p className="mt-4 text-sm leading-relaxed text-cream/70">
              Penjernih video dan gambar untuk unggahan media sosial yang
              sudah terlanjur dikompres. Dibuat untuk Status WhatsApp, TikTok,
              dan galeri HP.
            </p>
          </div>

          <nav
            aria-label="Navigasi footer"
            className="flex flex-wrap gap-x-8 gap-y-1"
          >
            {FOOTER_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex min-h-11 items-center font-mono text-xs uppercase tracking-[0.12em] text-sand transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>

        <Contributors />

        <div className="mt-8 flex flex-col gap-3 border-t border-cream/10 pt-6 font-mono text-[10px] uppercase leading-relaxed tracking-[0.16em] text-sage/75 sm:flex-row sm:items-center sm:justify-between">
          <span>© {year} ClearClip</span>
          <span>MP4 H.264 · JPG / PNG · 90 dtk/bagian · Tanpa akun permanen</span>
        </div>
      </div>
    </footer>
  );
}
