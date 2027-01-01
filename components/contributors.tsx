import Image from "next/image";
import { ArrowUpRightIcon, GitHubIcon } from "@/components/icons";

type Contributor = {
  name: string;
  role: string;
  githubLabel: string;
  href: string;
  avatar: string;
};

const CONTRIBUTORS: Contributor[] = [
  {
    name: "rendydevs",
    role: "Pemilik proyek",
    githubLabel: "github.com/rendydevs",
    href: "https://github.com/rendydevs",
    avatar: "/images/contributors/rendydevs.jpg",
  },
  {
    name: "DeepSeek Agent",
    role: "Kontributor AI",
    // The agent has no personal GitHub account; link to DeepSeek's official
    // organization profile instead of inventing an account.
    githubLabel: "github.com/deepseek-ai",
    href: "https://github.com/deepseek-ai",
    avatar: "/images/contributors/deepseek-agent.png",
  },
];

export function Contributors() {
  return (
    <section
      id="kontributor"
      aria-labelledby="kontributor-heading"
      className="mt-10 border-t border-cream/10 pt-8"
    >
      <div className="flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
        <div className="max-w-lg">
          <p className="flex items-center gap-3 font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-lime sm:text-[11px]">
            Kontributor
            <span aria-hidden="true" className="h-px w-8 bg-lime/70" />
          </p>
          <h2
            id="kontributor-heading"
            className="mt-4 font-display text-[clamp(1.8rem,3.2vw,2.35rem)] leading-[1.08] tracking-[-0.02em] text-cream"
          >
            Dibangun oleh manusia{" "}
            <span className="whitespace-nowrap text-lime">&amp; AI.</span>
          </h2>
          <p className="mt-3 max-w-[46ch] text-sm leading-relaxed text-cream/60">
            Dua kontributor di balik ClearClip—dari ide dan kode sampai
            pengujian. Jejak kerja kami ada di GitHub.
          </p>
        </div>

        <ul
          aria-label="Kontributor ClearClip"
          className="grid w-full gap-3 sm:grid-cols-2 lg:max-w-[35rem]"
        >
          {CONTRIBUTORS.map((contributor) => (
            <li key={contributor.name} className="min-w-0">
              <a
                href={contributor.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group relative flex h-full items-center gap-4 rounded-card border border-cream/10 bg-charcoal/70 p-4 transition-colors duration-300 ease-standard hover:border-lime/45 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
              >
                <ArrowUpRightIcon className="absolute right-4 top-4 h-3.5 w-3.5 shrink-0 text-cream/35 transition-all duration-300 ease-standard group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-lime" />
                <Image
                  src={contributor.avatar}
                  alt=""
                  width={56}
                  height={56}
                  sizes="56px"
                  className="h-14 w-14 shrink-0 rounded-pill border border-cream/15 object-cover"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-display text-[1.15rem] leading-tight text-cream">
                    {contributor.name}
                  </span>
                  <span className="mt-1.5 font-mono text-[9px] uppercase leading-none tracking-[0.16em] text-sage/70">
                    {contributor.role}
                  </span>
                  <span className="mt-2.5 flex items-center gap-1.5 font-mono text-[10px] leading-none tracking-[0.04em] text-lime">
                    <GitHubIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{contributor.githubLabel}</span>
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
