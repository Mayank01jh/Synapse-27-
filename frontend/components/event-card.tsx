import Link from "next/link";
import { MapPin, Users } from "lucide-react";
import { fileUrl } from "@/lib/api";
import { dateRange, inrCompact } from "@/lib/format";
import type { EventItem } from "@/lib/types";
import { Avatar, Verified } from "./ui";

/** A row in the events list. Rows, not tiles: organisers compare dates, reach and price down a column. */
export function EventRow({ ev }: { ev: EventItem }) {
  const cheapest = ev.tiers.length ? Math.min(...ev.tiers.map((t) => t.amount_paise)) : null;
  const slots = ev.tiers.reduce((n, t) => n + (t.slots_left ?? 0), 0);
  return (
    <li>
      <Link
        href={`/events/${ev.id}`}
        className="group grid gap-4 border-b border-line px-1 py-5 transition-colors hover:bg-surface sm:grid-cols-[9rem_1fr_auto] sm:px-3"
      >
        <div className="relative hidden h-24 overflow-hidden rounded-md border border-line bg-wash sm:block">
          {ev.cover_upload_id ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(ev.cover_upload_id)} alt="" className="size-full object-cover" />
          ) : (
            <div className="hatch grid size-full place-items-center">
              <span className="display text-3xl font-extrabold text-ink/30">{ev.category.slice(0, 1)}</span>
            </div>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm text-ink-3">{ev.category}</p>
          <h3 className="display mt-0.5 text-xl font-bold leading-snug group-hover:underline">{ev.title}</h3>
          {ev.tagline && <p className="mt-1 line-clamp-2 text-[15px] text-ink-2">{ev.tagline}</p>}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
            <span>{dateRange(ev.start_date, ev.end_date)}</span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} aria-hidden /> {ev.city}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users size={14} aria-hidden /> {ev.expected_footfall.toLocaleString("en-IN")} expected
            </span>
          </div>
          {ev.organizer && (
            <div className="mt-3 flex items-center gap-2 text-sm">
              <Avatar name={ev.organizer.name} logoId={ev.organizer.logo_upload_id} size={22} />
              <span className="truncate font-semibold">{ev.organizer.name}</span>
              {ev.organizer.verified && <Verified small />}
            </div>
          )}
        </div>
        <div className="flex items-end justify-between gap-3 sm:flex-col sm:items-end sm:justify-between">
          {cheapest !== null ? (
            <div className="sm:text-right">
              <p className="text-sm text-ink-3">Packages from</p>
              <p className="display num text-2xl font-bold">{inrCompact(cheapest)}</p>
            </div>
          ) : (
            <span />
          )}
          <p className="text-sm font-semibold text-ink-2">{slots > 0 ? `${slots} slot${slots > 1 ? "s" : ""} open` : "All slots taken"}</p>
        </div>
      </Link>
    </li>
  );
}
