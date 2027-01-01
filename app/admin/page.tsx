import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { AdminDashboard } from "@/components/admin-dashboard";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/icons";
import { SiteFooter } from "@/components/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";
import { isAdminPanelEnabled } from "@/lib/admin-auth";

export const metadata: Metadata = {
  title: "Admin — ClearClip",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function AdminPage() {
  if (!isAdminPanelEnabled()) {
    notFound();
  }
  return (
    <div className="min-h-screen bg-paper">
      <header className="border-b border-cream/10 bg-charcoal text-cream">
        <div className="container-wide flex h-[72px] items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="ClearClip — beranda"
            className="rounded-btn focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
          >
            <Logo />
          </Link>
          <nav
            aria-label="Navigasi admin"
            className="flex items-center gap-2 sm:gap-4"
          >
            <Link
              href="/upload"
              className="hidden min-h-11 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-sand transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime sm:inline-flex"
            >
              Halaman unggah
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-sage/80 transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Beranda
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main className="container-wide py-10 md:py-14">
        <AdminDashboard />
      </main>

      <SiteFooter />
    </div>
  );
}
