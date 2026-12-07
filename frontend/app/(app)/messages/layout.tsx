"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import useSWR from "swr";
import { Avatar, Spinner, cn } from "@/components/ui";
import { ago } from "@/lib/format";
import { useRealtimeEvents } from "@/lib/realtime";
import type { Connection } from "@/lib/types";

export default function MessagesLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inThread = pathname !== "/messages";
  const { data, mutate } = useSWR<Connection[]>(["/connections", { box: "accepted" }]);
  useRealtimeEvents((e) => { if (e.type === "message") void mutate(); });

  return (
    <div className="grid gap-6 lg:grid-cols-[19rem_1fr]">
      <aside className={cn("min-w-0", inThread && "hidden lg:block")} aria-label="Conversations">
        <h1 className="display mb-3 text-2xl font-extrabold">Messages</h1>
        {!data ? <Spinner /> : data.length === 0 ? (
          <p className="rounded-lg border border-line bg-surface p-4 text-[15px] text-ink-2">No conversations yet. <Link href="/connections" className="font-semibold underline">Check your requests</Link> or <Link href="/discover" className="font-semibold underline">find someone to connect with</Link>.</p>
        ) : (
          <ul className="divide-y divide-line-2 overflow-hidden rounded-lg border border-line bg-surface">
            {data.map((c) => {
              const active = pathname === `/messages/${c.id}`;
              return (
                <li key={c.id}>
                  <Link href={`/messages/${c.id}`} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 px-3 py-3 hover:bg-wash", active && "bg-marigold-soft")}>
                    <Avatar name={c.other.name} logoId={c.other.logo_upload_id} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2"><span className="truncate font-semibold">{c.other.brand_name || c.other.name}</span><span className="shrink-0 text-xs text-ink-3">{ago(c.last_message_at ?? c.responded_at ?? c.created_at)}</span></span>
                      <span className="block truncate text-sm text-ink-2">{c.last_message_preview ?? "Say hello"}</span>
                    </span>
                    {c.unread_count > 0 && <span className="rounded-full bg-marigold px-1.5 text-xs font-bold">{c.unread_count}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
      <section className={cn("min-w-0", !inThread && "hidden lg:block")}>{children}</section>
    </div>
  );
}
