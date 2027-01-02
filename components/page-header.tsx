import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/", label: "Beranda" },
  { href: "/upload", label: "Unggah" },
  { href: "/profile", label: "Profil" },
  { href: "/premium", label: "Premium", soon: true },
];

export function PageHeader({ active }: { active?: "upload" | "profile" | "premium" }) {
  return (
    <header className="border-b border-cream/10 bg-charcoal text-cream">
      <div className="container-wide flex h-[72px] items-center justify-between gap-4">
        <Link
          href="/"
          aria-label="ClearClip — beranda"
          className="rounded-btn focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
        >
          <Logo />
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-5 md:flex"
          >
            {LINKS.map((link) => {
              const isActive =
                link.href === `/${active}` ||
                (active === undefined && link.href === "/");
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime",
                    isActive ? "text-lime" : "text-sand",
                  )}
                >
                  {link.label}
                  {link.soon && (
                    <span className="rounded-pill border border-lime/35 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-lime">
                      Soon
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
          <ThemeToggle />
          <AccountMenu className="md:hidden" />
        </div>
      </div>
    </header>
  );
}
