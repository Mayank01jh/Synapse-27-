"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Star } from "lucide-react";
import { ConnectModal } from "@/components/connect-modal";
import { EventRow } from "@/components/event-card";
import { Avatar, Badge, Button, DefinitionList, ErrorState, LinkButton, Notice, Panel, Spinner, Verified } from "@/components/ui";
import { post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errMessage, fmtDate, inrCompact } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { EventItem, Page, PublicProfile } from "@/lib/types";

interface Review { rating: number; comment?: string | null; created_at: string; reviewer: string }

export default function Member() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const { data: m, error } = useSWR<PublicProfile>(`/profiles/${id}`);
  const reviews = useSWR<Review[]>(`/profiles/${id}/reviews`);
  const events = useSWR<Page<EventItem>>(m?.kind === "organizer" ? ["/events", { organizer_id: id, page_size: 12 }] : null);
  const [open, setOpen] = useState(false);

  if (error) return <ErrorState message="This profile is not available." />;
  if (!m || !user) return <Spinner />;
  const self = user.id === m.user_id;
  const canConnect = !self && user.role !== "admin" && m.kind !== user.role;

  async function report() {
    const reason = prompt("What is wrong with this profile? Our team reviews every report.");
    if (!reason || reason.trim().length < 10) return;
    try {
      await post("/reports", { kind: "profile", target_id: id, reason });
      toast.ok("Report sent");
    } catch (e) {
      toast.error(errMessage(e));
    }
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start gap-5">
        <Avatar name={m.display_name} logoId={m.logo_upload_id} size={80} />
        <div className="min-w-0 flex-1">
          <h1 className="display text-3xl font-extrabold">{m.brand_name || m.display_name}</h1>
          {m.brand_name && <p className="text-sm text-ink-3">{m.display_name}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-ink-2">{m.entity_label} · {m.city}, {m.state_name} {m.verified ? <Verified /> : <Badge>Not yet verified</Badge>}</p>
          {m.tagline && <p className="mt-2 text-lg">{m.tagline}</p>}
        </div>
        <div className="flex flex-col gap-2">
          {canConnect && (m.connection_status === "accepted" && m.connection_id ? <LinkButton href={`/messages/${m.connection_id}`}>Open chat</LinkButton>
            : m.connection_status === "pending" ? <Badge tone="wait">Request pending</Badge>
            : <Button onClick={() => setOpen(true)}>Send connection request</Button>)}
          {self && <LinkButton href="/profile" variant="secondary">Edit profile</LinkButton>}
        </div>
      </div>

      {!m.verified && <Notice tone="warn" title="Verification pending">This member has not completed verification. You can chat, but you cannot sign a contract until both sides are verified.</Notice>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          {m.about && <Panel title="About"><p className="whitespace-pre-line text-[15px] leading-relaxed">{m.about}</p></Panel>}
          {m.track_record && <Panel title="Track record"><p className="whitespace-pre-line text-[15px] leading-relaxed">{m.track_record}</p></Panel>}
          {m.kind === "organizer" && events.data && events.data.items.length > 0 && (
            <Panel title="Events" flush><ul className="px-4">{events.data.items.map((e) => <EventRow key={e.id} ev={e} />)}</ul></Panel>
          )}
          <Panel title={`Reviews${m.rating_count ? ` (${m.rating_count})` : ""}`}>
            {!reviews.data?.length ? <p className="text-[15px] text-ink-2">No reviews yet. Reviews come only from completed contracts.</p> : (
              <ul className="divide-y divide-line-2">
                {reviews.data.map((r, i) => (
                  <li key={i} className="py-3">
                    <p className="flex items-center gap-1 font-semibold"><Star size={15} aria-hidden /> {r.rating}/5 <span className="ml-2 font-normal text-ink-3">{r.reviewer} · {fmtDate(r.created_at)}</span></p>
                    {r.comment && <p className="mt-1 text-[15px] text-ink-2">{r.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <Panel title="At a glance">
          <DefinitionList rows={[
            ["Member since", m.member_since ? fmtDate(m.member_since) : "-"],
            ["Deals completed", String(m.completed_deals)],
            ...(m.rating_avg ? [["Rating", `${m.rating_avg.toFixed(1)} of 5`] as [string, string]] : []),
            ...(m.kind === "organizer" ? [["Audience reach", m.audience_reach ? m.audience_reach.toLocaleString("en-IN") : "-"] as [string, string]] : []),
            ...(m.budget_max_paise ? [["Budget per event", `${m.budget_min_paise ? inrCompact(m.budget_min_paise) + " to " : "Up to "}${inrCompact(m.budget_max_paise)}`] as [string, string]] : []),
            ...(m.sectors.length ? [["Sectors", m.sectors.join(", ")] as [string, string]] : []),
            ...(m.interests.length ? [["Interests", m.interests.join(", ")] as [string, string]] : []),
          ]} />
          <div className="mt-4 flex flex-col gap-1 text-sm">
            {m.website && <a className="font-semibold underline" href={m.website} target="_blank" rel="noreferrer noopener">Website</a>}
            {m.linkedin && <a className="font-semibold underline" href={m.linkedin} target="_blank" rel="noreferrer noopener">LinkedIn</a>}
            {!self && <button onClick={report} className="mt-2 text-left text-ink-3 underline">Report this profile</button>}
          </div>
          <Link href="/discover" className="mt-4 block text-sm font-semibold underline">Back to discover</Link>
        </Panel>
      </div>
      <ConnectModal open={open} onClose={() => setOpen(false)} recipientId={m.user_id} name={m.brand_name || m.display_name} />
    </>
  );
}
