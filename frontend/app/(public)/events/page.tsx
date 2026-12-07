import type { Metadata } from "next";
import Link from "next/link";
import { EventRow } from "@/components/event-card";
import { buttonClass } from "@/lib/styles";
import { serverGet } from "@/lib/server-api";
import type { EventItem, Meta, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Browse events open for sponsorship" };
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function EventsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = { q: one(sp.q), category: one(sp.category), state: one(sp.state), city: one(sp.city), min_footfall: one(sp.min_footfall), sort: one(sp.sort), page: one(sp.page) };
  const [meta, data] = await Promise.all([
    serverGet<Meta>("/meta"),
    serverGet<Page<EventItem>>("/events", { ...q, page_size: "12" }),
  ]);
  const page = data?.page ?? 1;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const link = (p: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v && k !== "page") params.set(k, v);
    params.set("page", String(p));
    return `/events?${params}`;
  };
  const input = "h-10 w-full rounded-md border border-line bg-surface px-3 text-[15px] focus:border-ink focus:outline-none focus:ring-2 focus:ring-marigold/60";

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="display text-4xl font-extrabold sm:text-5xl">Events open for sponsorship</h1>
      <p className="mt-2 max-w-2xl text-ink-2">Every organiser here has been checked by our team or is marked otherwise. Sign in to send a connection request.</p>

      <form className="mt-8 grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label="Filter events">
        <label className="lg:col-span-2">
          <span className="mb-1 block text-sm font-semibold">Search</span>
          <input name="q" defaultValue={q.q} placeholder="Fest, hackathon, marathon…" className={input} />
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold">Category</span>
          <select name="category" defaultValue={q.category ?? ""} className={input}>
            <option value="">All</option>
            {meta?.event_categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold">State</span>
          <select name="state" defaultValue={q.state ?? ""} className={input}>
            <option value="">All</option>
            {meta && Object.entries(meta.states).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold">City</span>
          <input name="city" defaultValue={q.city} className={input} />
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold">Sort by</span>
          <select name="sort" defaultValue={q.sort ?? "soonest"} className={input}>
            <option value="soonest">Soonest</option>
            <option value="newest">Newest listed</option>
            <option value="footfall">Largest crowd</option>
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
          <button className={buttonClass("primary", "md")} type="submit">Show events</button>
          <Link href="/events" className={buttonClass("ghost", "md")}>Clear filters</Link>
        </div>
      </form>

      <div className="mt-8">
        {!data ? (
          <p role="alert" className="rounded-lg border border-vermilion/40 bg-vermilion-soft px-5 py-6 text-center font-semibold text-vermilion">
            Events could not be loaded. Refresh the page in a moment.
          </p>
        ) : data.items.length === 0 ? (
          <div className="hatch rounded-lg border border-dashed border-line px-6 py-14 text-center">
            <p className="display text-xl font-bold">No events match these filters</p>
            <p className="mt-1 text-ink-2">Try a wider search, or clear the filters to see everything.</p>
          </div>
        ) : (
          <>
            <p className="mb-2 text-sm text-ink-3">{data.total} event{data.total === 1 ? "" : "s"}</p>
            <ul className="border-t border-ink">{data.items.map((e) => <EventRow key={e.id} ev={e} />)}</ul>
            {pages > 1 && (
              <nav className="mt-6 flex items-center justify-between" aria-label="Pages">
                {page > 1 ? <Link className={buttonClass("secondary", "sm")} href={link(page - 1)}>Previous</Link> : <span />}
                <span className="text-sm text-ink-3">Page {page} of {pages}</span>
                {page < pages ? <Link className={buttonClass("secondary", "sm")} href={link(page + 1)}>Next</Link> : <span />}
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
