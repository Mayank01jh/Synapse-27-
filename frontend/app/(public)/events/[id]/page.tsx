import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Users } from "lucide-react";
import { Avatar, Verified } from "@/components/ui";
import { fileUrl } from "@/lib/api";
import { dateRange, fmtDate, inrWhole } from "@/lib/format";
import { serverGet } from "@/lib/server-api";
import type { EventItem } from "@/lib/types";
import { EventActions } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const ev = await serverGet<EventItem>(`/events/${id}`);
  return ev ? { title: ev.title, description: ev.tagline || ev.description.slice(0, 150) } : { title: "Event" };
}

export default async function EventDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ev = await serverGet<EventItem>(`/events/${id}`);
  if (!ev) notFound();
  const pct = ev.goal_paise ? Math.min(100, Math.round((ev.raised_paise / ev.goal_paise) * 100)) : 0;

  return (
    <article className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/events" className="text-sm font-semibold text-ink-2 underline underline-offset-4">
        All events
      </Link>
      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          {ev.cover_upload_id && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(ev.cover_upload_id)} alt="" className="mb-6 aspect-[16/7] w-full rounded-lg border border-line object-cover" />
          )}
          <p className="text-sm font-semibold text-ink-3">{ev.category}</p>
          <h1 className="display mt-1 text-4xl font-extrabold leading-tight sm:text-5xl">{ev.title}</h1>
          {ev.tagline && <p className="mt-3 text-xl text-ink-2">{ev.tagline}</p>}
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
            <span className="font-semibold">{dateRange(ev.start_date, ev.end_date)}</span>
            <span className="inline-flex items-center gap-1.5"><MapPin size={16} aria-hidden /> {ev.venue}, {ev.city}</span>
            <span className="inline-flex items-center gap-1.5"><Users size={16} aria-hidden /> {ev.expected_footfall.toLocaleString("en-IN")} expected</span>
          </div>

          <section className="mt-10">
            <h2 className="display text-2xl font-bold">About the event</h2>
            <p className="mt-3 max-w-[68ch] whitespace-pre-line text-[17px] leading-relaxed text-ink-2">{ev.description}</p>
          </section>

          {(ev.audience || ev.past_editions || ev.online_reach) && (
            <section className="mt-10">
              <h2 className="display text-2xl font-bold">Who you will reach</h2>
              <dl className="mt-3 divide-y divide-line-2 border-y border-line-2">
                {ev.audience && <Row k="Audience" v={ev.audience} />}
                {ev.online_reach ? <Row k="Online reach" v={`${ev.online_reach.toLocaleString("en-IN")} people across social channels`} /> : null}
                {ev.past_editions && <Row k="Past editions" v={ev.past_editions} />}
              </dl>
            </section>
          )}

          <section className="mt-10">
            <h2 className="display text-2xl font-bold">Sponsorship packages</h2>
            <ul className="mt-4 border-t border-ink">
              {ev.tiers.map((t) => (
                <li key={t.id} className="grid gap-3 border-b border-line py-5 sm:grid-cols-[1fr_auto]">
                  <div>
                    <h3 className="text-xl font-bold">{t.name}</h3>
                    <ul className="mt-2 space-y-1 text-[15px] text-ink-2">
                      {t.benefits.map((b) => <li key={b} className="before:mr-2 before:content-['–']">{b}</li>)}
                    </ul>
                  </div>
                  <div className="sm:text-right">
                    <p className="display num text-2xl font-bold">{inrWhole(t.amount_paise)}</p>
                    <p className="text-sm text-ink-3">plus GST where it applies</p>
                    <p className={`mt-1 text-sm font-semibold ${t.slots_left ? "text-teal" : "text-vermilion"}`}>
                      {t.slots_left ? `${t.slots_left} of ${t.slots} open` : "Sold out"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          {ev.organizer && (
            <div className="rounded-lg border border-line bg-surface p-5">
              <p className="text-sm text-ink-3">Organised by</p>
              <div className="mt-2 flex items-center gap-3">
                <Avatar name={ev.organizer.name} logoId={ev.organizer.logo_upload_id} size={44} />
                <div className="min-w-0">
                  <p className="truncate font-bold">{ev.organizer.name}</p>
                  {ev.organizer.verified ? <Verified small /> : <span className="text-[13px] text-ink-3">Not verified yet</span>}
                </div>
              </div>
            </div>
          )}
          <div className="rounded-lg border border-line bg-surface p-5">
            <p className="text-sm text-ink-3">Sponsorship goal</p>
            <p className="display num text-2xl font-bold">{inrWhole(ev.goal_paise)}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-wash" role="img" aria-label={`${pct}% of goal secured`}>
              <div className="h-full bg-marigold" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1.5 text-sm text-ink-2">{inrWhole(ev.raised_paise)} secured from {ev.sponsors_count} sponsor{ev.sponsors_count === 1 ? "" : "s"}</p>
            {ev.sponsorship_deadline && <p className="mt-1 text-sm text-ink-3">Sponsor by {fmtDate(ev.sponsorship_deadline)}</p>}
          </div>
          <EventActions event={ev} />
        </aside>
      </div>
    </article>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
      <dt className="text-sm text-ink-3">{k}</dt>
      <dd className="whitespace-pre-line text-[15px]">{v}</dd>
    </div>
  );
}
