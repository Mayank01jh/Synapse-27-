"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import useSWR from "swr";
import { Bell, CalendarDays, FileSignature, Handshake, LayoutDashboard, LogOut, Menu, MessageSquare, Receipt, Search, ShieldCheck, UserRound, X } from "lucide-react";
import { api, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { useRealtimeEvents } from "@/lib/realtime";
import type { Notification, Overview } from "@/lib/types";
import { Logo } from "./logo";
import { Spinner, cn } from "./ui";

interface NavItem {
  href: string;
  label: string;
  icon: typeof Bell;
  badge?: keyof Overview;
  roles?: string[];
}

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["sponsor", "organizer"] },
  { href: "/my-events", label: "My events", icon: CalendarDays, roles: ["organizer"] },
  { href: "/discover", label: "Discover", icon: Search, roles: ["sponsor", "organizer"] },
  { href: "/connections", label: "Connections", icon: Handshake, badge: "pending_requests", roles: ["sponsor", "organizer"] },
  { href: "/messages", label: "Messages", icon: MessageSquare, badge: "unread_messages", roles: ["sponsor", "organizer"] },
  { href: "/contracts", label: "Contracts", icon: FileSignature, badge: "contracts_awaiting_me", roles: ["sponsor", "organizer"] },
  { href: "/payments", label: "Payments", icon: Receipt, roles: ["sponsor", "organizer"] },
  { href: "/profile", label: "Profile and verification", icon: UserRound, roles: ["sponsor", "organizer"] },
  { href: "/admin", label: "Admin", icon: ShieldCheck, roles: ["admin"] },
];

function NotificationBell() {
  const { data, mutate } = useSWR<{ items: Notification[]; unread: number }>("/notifications", { refreshInterval: 120_000 });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useRealtimeEvents((e) => {
    if (e.type === "notification") void mutate();
  });
  useEffect(() => {
    if (!open) return;
    const onDoc = (ev: MouseEvent) => !ref.current?.contains(ev.target as Node) && setOpen(false);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && data?.unread) {
      await post("/notifications/read");
      void mutate({ items: data.items.map((n) => ({ ...n, read: true })), unread: 0 }, { revalidate: false });
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ""}`} aria-expanded={open} className="relative rounded-md p-2 text-ink-2 hover:bg-wash hover:text-ink">
        <Bell size={21} />
        {!!data?.unread && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-marigold px-1 text-[11px] font-bold leading-4 text-ink">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-lg border border-ink bg-surface shadow-[4px_4px_0_var(--color-ink)]">
          <p className="border-b border-line-2 px-4 py-2.5 text-sm font-bold">Notifications</p>
          <ul className="max-h-96 overflow-y-auto">
            {data?.items.length ? (
              data.items.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => {
                      setOpen(false);
                      if (n.link) router.push(n.link);
                    }}
                    className="block w-full border-b border-line-2 px-4 py-3 text-left hover:bg-wash"
                  >
                    <span className="block text-[15px] font-semibold leading-snug">{n.title}</span>
                    {n.body && <span className="mt-0.5 line-clamp-2 block text-sm text-ink-2">{n.body}</span>}
                    <span className="mt-1 block text-xs text-ink-3">{ago(n.created_at)}</span>
                  </button>
                </li>
              ))
            ) : (
              <li className="px-4 py-8 text-center text-sm text-ink-3">Nothing yet. Updates on requests, contracts and payments show up here.</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const { data: overview, mutate } = useSWR<Overview>(user && user.role !== "admin" ? "/me/overview" : null, { refreshInterval: 90_000 });

  useRealtimeEvents((e) => {
    if (e.type === "message" || e.type === "notification") void mutate();
  });

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (!user.email_verified) router.replace(`/verify-email?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);

  useEffect(() => setMenu(false), [pathname]);

  if (loading || !user || !user.email_verified) return <Spinner label="Opening your workspace" />;

  const items = NAV.filter((n) => !n.roles || n.roles.includes(user.role));
  const nav = (
    <nav aria-label="App" className="flex flex-col gap-0.5 px-3 py-4">
      {items.map((n) => {
        const active = pathname === n.href || (n.href !== "/dashboard" && pathname.startsWith(n.href));
        const count = n.badge && overview ? overview[n.badge] : 0;
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-3 rounded-md px-3 py-2.5 text-[15px] font-semibold transition-colors", active ? "bg-marigold text-ink" : "text-white/80 hover:bg-white/10 hover:text-white")}
          >
            <n.icon size={19} aria-hidden />
            <span className="flex-1">{n.label}</span>
            {!!count && <span className={cn("rounded-full px-1.5 text-xs font-bold", active ? "bg-ink text-marigold" : "bg-marigold text-ink")}>{count}</span>}
          </Link>
        );
      })}
      <Link href="/events" className="mt-3 rounded-md px-3 py-2 text-sm text-white/60 hover:text-white">Public event listing</Link>
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-ink lg:flex">
        <div className="px-5 pt-5"><Logo href="/dashboard" light /></div>
        {nav}
      </aside>
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-ink/50" aria-label="Close menu" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-ink">
            <div className="flex items-center justify-between px-5 pt-5">
              <Logo href="/dashboard" light />
              <button onClick={() => setMenu(false)} aria-label="Close menu" className="text-white"><X /></button>
            </div>
            {nav}
          </aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-paper/95 px-4 backdrop-blur sm:px-6">
          <button className="rounded-md p-2 hover:bg-wash lg:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu /></button>
          <div className="hidden text-sm text-ink-3 lg:block">
            Signed in as <span className="font-semibold text-ink">{user.full_name}</span>
          </div>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <button
              onClick={async () => {
                await logout();
                router.replace("/");
              }}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-wash hover:text-ink"
            >
              <LogOut size={17} aria-hidden /> Sign out
            </button>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
