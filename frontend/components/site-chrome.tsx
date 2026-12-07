"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useAuth, useMeta } from "@/lib/auth";
import { Logo } from "./logo";
import { buttonClass } from "./ui";

const links = [
  { href: "/events", label: "Browse events" },
  { href: "/#how", label: "How it works" },
  { href: "/#tax", label: "Tax calculator" },
];

export function PublicHeader() {
  const { user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-[15px] font-semibold text-ink-2 hover:bg-wash hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {loading ? null : user ? (
            <Link href="/dashboard" className={buttonClass("primary", "md")}>
              Open dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className={buttonClass("ghost", "md")}>
                Sign in
              </Link>
              <Link href="/register" className={buttonClass("primary", "md")}>
                Create account
              </Link>
            </>
          )}
        </div>
        <button className="rounded-md p-2 hover:bg-wash md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <div className="border-t border-line bg-paper px-4 pb-4 md:hidden">
          <nav className="flex flex-col py-2" aria-label="Mobile">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-md px-2 py-3 font-semibold">
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="flex gap-2">
            {user ? (
              <Link href="/dashboard" className={buttonClass("primary", "md", "flex-1")}>
                Open dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" className={buttonClass("secondary", "md", "flex-1")}>
                  Sign in
                </Link>
                <Link href="/register" className={buttonClass("primary", "md", "flex-1")}>
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export function SiteFooter() {
  const meta = useMeta();
  const g = meta?.grievance_officer;
  return (
    <footer className="mt-24 bg-ink text-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <Logo light />
          <p className="mt-3 max-w-xs text-[15px] leading-relaxed text-white/70">A bridge between sponsors and the people who organise India's events.</p>
        </div>
        <FooterCol title="Platform" items={[["Browse events", "/events"], ["Create account", "/register"], ["Sign in", "/login"]]} />
        <FooterCol title="Legal" items={[["Terms of use", "/legal/terms"], ["Privacy notice", "/legal/privacy"], ["Taxes and compliance", "/legal/compliance"]]} />
        <div>
          <h3 className="text-sm font-bold text-marigold">Grievance officer</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-white/70">
            {g?.name ? (
              <>
                {g.name}
                <br />
                <a className="underline underline-offset-2 hover:text-white" href={`mailto:${g.email}`}>
                  {g.email}
                </a>
                <br />
                We acknowledge complaints within 24 hours and resolve them within 15 days.
              </>
            ) : (
              "Details are shown here once the operator sets them."
            )}
          </p>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-[13px] text-white/50">© {new Date().getFullYear()} {meta?.company_legal_name ?? "SponsorSetu"}. Tax figures are guidance. Confirm with your chartered accountant.</div>
    </footer>
  );
}

function FooterCol({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div>
      <h3 className="text-sm font-bold text-marigold">{title}</h3>
      <ul className="mt-2 space-y-1.5">
        {items.map(([label, href]) => (
          <li key={href}>
            <Link href={href} className="text-[15px] text-white/75 hover:text-white">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
