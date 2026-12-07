"use client";

import { useState } from "react";
import useSWR from "swr";
import { EventRow } from "@/components/event-card";
import { MemberCard } from "@/components/member-card";
import { Button, Empty, ErrorState, Input, PageHeader, Select, Spinner, Tabs } from "@/components/ui";
import { useAuth, useMeta } from "@/lib/auth";
import type { EventItem, Page, PublicProfile } from "@/lib/types";

type Tab = "events" | "people";

export default function Discover() {
  const { user } = useAuth();
  const meta = useMeta();
  const isOrg = user?.role === "organizer";
  const [tab, setTab] = useState<Tab>(isOrg ? "people" : "events");
  const [applied, setApplied] = useState({ q: "", category: "", state: "", verified: false });
  const [draft, setDraft] = useState(applied);
  const [pg, setPg] = useState(1);

  const eventsKey: [string, Record<string, string | number | boolean>] | null = tab === "events"
    ? ["/events", { q: applied.q, category: applied.category, state: applied.state, page: pg, page_size: 12 }] : null;
  const peopleKey: [string, Record<string, string | number | boolean>] | null = tab === "people"
    ? ["/directory", { kind: isOrg ? "sponsor" : "organizer", q: applied.q, state: applied.state, ...(tab === "people" && applied.category ? { interest: applied.category } : {}), verified_only: applied.verified, page: pg, page_size: 12 }] : null;
  const events = useSWR<Page<EventItem>>(eventsKey);
  const people = useSWR<Page<PublicProfile>>(peopleKey);
  const cur = tab === "events" ? events : people;
  const data = cur.data;

  if (!user || !meta) return <Spinner />;
  const apply = () => { setApplied(draft); setPg(1); };

  return (
    <>
      <PageHeader title="Discover" subtitle={isOrg ? "Find sponsors and see what they back." : "Find events and organisers worth sponsoring."} />
      <Tabs<Tab> tabs={isOrg ? [{ id: "people", label: "Sponsors" }, { id: "events", label: "Other events" }] : [{ id: "events", label: "Events" }, { id: "people", label: "Organisers" }]} value={tab} onChange={(t) => { setTab(t); setPg(1); }} />
      <form className="my-5 grid gap-3 sm:grid-cols-[1fr_12rem_12rem_auto]" onSubmit={(e) => { e.preventDefault(); apply(); }} role="search">
        <Input aria-label="Search" placeholder="Search by name, city or keyword" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
        <Select aria-label="Category" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
          <option value="">All categories</option>{(tab === "events" ? meta.event_categories : meta.event_categories).map((c) => <option key={c}>{c}</option>)}
        </Select>
        <Select aria-label="State" value={draft.state} onChange={(e) => setDraft({ ...draft, state: e.target.value })}>
          <option value="">All states</option>{Object.entries(meta.states).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <Button type="submit">Search</Button>
        {tab === "people" && (
          <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" checked={draft.verified} onChange={(e) => setDraft({ ...draft, verified: e.target.checked })} /> Verified members only</label>
        )}
      </form>
      {cur.error ? <ErrorState message="The search failed." retry={() => cur.mutate()} /> : !data ? <Spinner /> : data.items.length === 0 ? (
        <Empty title="Nothing matches">Try a wider search or clear a filter.</Empty>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-3">{data.total} result{data.total === 1 ? "" : "s"}</p>
          <ul>
            {tab === "events"
              ? (data as Page<EventItem>).items.map((e) => <EventRow key={e.id} ev={e} />)
              : (data as Page<PublicProfile>).items.map((m) => <MemberCard key={m.user_id} m={m} />)}
          </ul>
          <div className="mt-6 flex items-center justify-between">
            <Button variant="secondary" disabled={pg <= 1} onClick={() => setPg(pg - 1)}>Previous</Button>
            <span className="text-sm text-ink-3">Page {data.page} of {Math.max(1, Math.ceil(data.total / data.page_size))}</span>
            <Button variant="secondary" disabled={pg * data.page_size >= data.total} onClick={() => setPg(pg + 1)}>Next</Button>
          </div>
        </>
      )}
    </>
  );
}
