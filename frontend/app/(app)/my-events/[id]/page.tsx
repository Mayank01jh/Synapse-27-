"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { EventForm } from "@/components/event-form";
import { Badge, Button, ErrorState, Notice, PageHeader, Spinner } from "@/components/ui";
import { del, post, put } from "@/lib/api";
import { errMessage, inrWhole } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { EventItem } from "@/lib/types";

export default function ManageEvent() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data, error, mutate } = useSWR<EventItem>(`/events/${id}`);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorState message="This event could not be loaded." retry={() => mutate()} />;
  if (!data) return <Spinner />;

  async function act(fn: () => Promise<EventItem | unknown>, ok: string) {
    setBusy(true);
    try {
      const r = await fn();
      if (r && typeof r === "object" && "id" in r) await mutate(r as EventItem, { revalidate: false });
      toast.ok(ok);
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const status = (s: string) => () => post<EventItem>(`/events/${id}/status`, { status: s });

  return (
    <>
      <PageHeader
        title={data.title}
        subtitle={<span className="inline-flex flex-wrap items-center gap-2"><Badge tone={data.status === "published" ? "good" : "neutral"}>{data.status}</Badge> Raised {inrWhole(data.raised_paise)} of {inrWhole(data.goal_paise)} · {data.sponsors_count} sponsors · {data.views} views</span>}
        action={data.status !== "draft" ? <Link href={`/events/${id}`} className="text-sm font-semibold underline underline-offset-4">View public page</Link> : undefined}
      />
      <div className="mb-6 flex flex-wrap gap-2">
        {data.status === "draft" && <Button loading={busy} onClick={() => act(() => post<EventItem>(`/events/${id}/publish`), "Published")}>Publish</Button>}
        {data.status === "published" && <Button variant="secondary" loading={busy} onClick={() => act(status("closed"), "Closed to new sponsors")}>Close sponsorship</Button>}
        {data.status === "closed" && <Button variant="secondary" loading={busy} onClick={() => act(status("completed"), "Marked complete")}>Mark event complete</Button>}
        {["published", "closed"].includes(data.status) && <Button variant="secondary" loading={busy} onClick={() => confirm("Cancel this event? Sponsors with live contracts are not refunded automatically.") && act(status("cancelled"), "Event cancelled")}>Cancel event</Button>}
        {data.status === "draft" && <Button variant="danger" loading={busy} onClick={() => confirm("Delete this draft?") && act(async () => { await del(`/events/${id}`); window.location.href = "/my-events"; }, "Deleted")}>Delete draft</Button>}
      </div>
      {data.status === "suspended" && <Notice tone="bad" title="Suspended by moderators">Contact the grievance officer to have it reviewed.</Notice>}
      <EventForm event={data} submitLabel="Save changes" onSubmit={async (body) => { const ev = await put<EventItem>(`/events/${id}`, body); await mutate(ev, { revalidate: false }); toast.ok("Saved"); }} />
    </>
  );
}
