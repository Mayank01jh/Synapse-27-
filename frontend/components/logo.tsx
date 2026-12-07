import Link from "next/link";

/** Setu means bridge: two piers and an arch, in marigold on ink. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden role="img">
      <rect width="32" height="32" rx="7" fill="#14213d" />
      <path d="M5 23h22" stroke="#f2a900" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M8 23V16m16 7v-7" stroke="#f2a900" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M8 16c2.5-7 13.5-7 16 0" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Logo({ href = "/", light }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5" aria-label="SponsorSetu home">
      <LogoMark />
      <span className={`display text-[21px] font-extrabold leading-none ${light ? "text-white" : "text-ink"}`}>
        Sponsor<span className={light ? "text-marigold" : "text-ink-2"}>Setu</span>
      </span>
    </Link>
  );
}
