"use client";

import Link from "next/link";
import useSWR from "swr";
import { Badge, Empty, ErrorState, LinkButton, PageHeader, Spinner } from "@/components/ui";
import { dateRange, inrWhole } from "@/lib/format";
import type { EventItem } from "@/lib/types";

export default function MyEvents() {
  const { data, error, mutate } = useSWR<EventItem[]>("/me/events");
  if (error) return <ErrorState message="Your events could not load." retry={() => mutate()} />;
  if (!data) return <Spinner />;
  return (
    <>
      <PageHeader title="My events" action={<LinkButton href="/my-events/new">List an event</LinkButton>} />
      {data.length === 0 ? (
        <Empty title="No events yet" action={<LinkButton href="/my-events/new">List your first event</LinkButton>}>Add the event, its packages and what sponsors get. Verified sponsors can then find it.</Empty>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {data.map((e) => (
            <li key={e.id}>
              <Link href={`/my-events/${e.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-wash">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{e.title}</span>
                  <span className="text-sm text-ink-3">{dateRange(e.start_date, e.end_date)} · {e.city}</span>
                </span>
                <span className="flex items-center gap-4 text-sm">
                  <span className="num">{inrWhole(e.raised_paise)} / {inrWhole(e.goal_paise)}</span>
                  <Badge tone={e.status === "published" ? "good" : e.status === "draft" ? "neutral" : "wait"}>{e.status}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
