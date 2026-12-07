"use client";

import Link from "next/link";
import useSWR from "swr";
import { Check, Circle } from "lucide-react";
import { Badge, ErrorState, LinkButton, PageHeader, Panel, Spinner, Stat } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDateTime, inrWhole } from "@/lib/format";
import type { Contract, EventItem, Meeting, Overview, Profile } from "@/lib/types";

export default function Dashboard() {
  const { user } = useAuth();
  const overview = useSWR<Overview>("/me/overview");
  const profile = useSWR<Profile>("/profile/me");
  const contracts = useSWR<Contract[]>("/contracts");
  const meetings = useSWR<Meeting[]>("/me/meetings");
  const events = useSWR<EventItem[]>(user?.role === "organizer" ? "/me/events" : null);

  if (!user) return null;
  if (overview.error || profile.error) return <ErrorState message="The dashboard could not load." retry={() => { void overview.mutate(); void profile.mutate(); }} />;
  if (!overview.data || !profile.data) return <Spinner />;

  const p = profile.data;
  const o = overview.data;
  const isOrg = user.role === "organizer";
  const steps = [
    { done: user.email_verified, label: "Verify your email", href: "/verify-email" },
    { done: p.complete, label: "Fill in your organisation details", href: "/profile" },
    ...(isOrg ? [{ done: !!p.bank_masked, label: "Add the bank account where you get paid", href: "/profile" }] : []),
    { done: p.verification.status === "verified", label: p.verification.status === "pending" ? "Verification is with our team. Usually 1 to 2 working days" : "Get verified so you can sign contracts and pay", href: "/profile" },
    ...(isOrg ? [{ done: (events.data?.length ?? 0) > 0, label: "List your first event", href: "/my-events/new" }] : [{ done: o.connections > 0, label: "Connect with your first organiser", href: "/discover" }]),
  ];
  const remaining = steps.filter((s) => !s.done);
  const awaiting = (contracts.data ?? []).filter((c) => c.awaiting_me);
  const active = (contracts.data ?? []).filter((c) => c.status === "executed");

  return (
    <>
      <PageHeader title={`Welcome, ${user.full_name.split(" ")[0]}`} subtitle={isOrg ? "Here is where your sponsorship stands." : "Here is where your sponsorships stand."} />

      {remaining.length > 0 && (
        <Panel title="Get ready to sign deals" className="mb-6">
          <ul className="space-y-2.5">
            {steps.map((s) => (
              <li key={s.label} className="flex items-start gap-3">
                {s.done ? <Check size={20} className="mt-0.5 shrink-0 text-teal" aria-label="Done" /> : <Circle size={20} className="mt-0.5 shrink-0 text-ink-3" aria-label="To do" />}
                {s.done ? <span className="text-ink-3 line-through">{s.label}</span> : <Link href={s.href} className="font-semibold underline underline-offset-4">{s.label}</Link>}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <dl className="mb-6 grid grid-cols-2 gap-6 rounded-lg border border-line bg-surface p-5 md:grid-cols-4">
        <Stat label="Connections" value={o.connections} />
        <Stat label="Requests waiting" value={o.pending_requests} />
        <Stat label="Contracts need you" value={o.contracts_awaiting_me} />
        <Stat label="Meetings coming up" value={o.upcoming_meetings} />
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Needs your action" flush>
          {contracts.data === undefined ? <Spinner /> : awaiting.length === 0 ? (
            <p className="px-5 py-8 text-center text-[15px] text-ink-2">Nothing is waiting on you.</p>
          ) : (
            <ul className="divide-y divide-line-2">
              {awaiting.map((c) => (
                <li key={c.id}>
                  <Link href={`/contracts/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-wash">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{c.terms.event_title}</span>
                      <span className="text-sm text-ink-3">{c.number} · {inrWhole(c.terms.amount_paise)}</span>
                    </span>
                    <Badge tone="wait">{c.status === "pending_review" ? "Review terms" : "Sign now"}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Upcoming meetings" flush action={<Link href="/messages" className="text-sm font-semibold underline underline-offset-4">Open messages</Link>}>
          {meetings.data === undefined ? <Spinner /> : meetings.data.length === 0 ? (
            <p className="px-5 py-8 text-center text-[15px] text-ink-2">No meetings yet. Propose one from a conversation.</p>
          ) : (
            <ul className="divide-y divide-line-2">
              {meetings.data.slice(0, 5).map((m) => (
                <li key={m.id}>
                  <Link href={`/messages/${m.connection_id}?tab=meetings`} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-wash">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{m.title}</span>
                      <span className="text-sm text-ink-3">{fmtDateTime(m.starts_at)} with {m.other?.name}</span>
                    </span>
                    <Badge tone={m.status === "confirmed" ? "good" : "wait"}>{m.status === "confirmed" ? "Confirmed" : "Awaiting reply"}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Live contracts" flush className="lg:col-span-2" action={<Link href="/contracts" className="text-sm font-semibold underline underline-offset-4">All contracts</Link>}>
          {contracts.data === undefined ? <Spinner /> : active.length === 0 ? (
            <div className="px-5 py-8 text-center text-[15px] text-ink-2">
              No signed contracts yet.{" "}
              <Link href="/discover" className="font-semibold underline underline-offset-4">{isOrg ? "Find sponsors" : "Find events to sponsor"}</Link>
            </div>
          ) : (
            <ul className="divide-y divide-line-2">
              {active.map((c) => {
                const paid = c.installments.filter((i) => ["held", "released", "settled"].includes(i.status)).length;
                return (
                  <li key={c.id}>
                    <Link href={`/contracts/${c.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-wash">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{c.terms.event_title}</span>
                        <span className="text-sm text-ink-3">{c.my_role === "sponsor" ? c.parties.organizer.name : c.parties.sponsor.name}</span>
                      </span>
                      <span className="text-right">
                        <span className="num block font-bold">{inrWhole(c.terms.amount_paise)}</span>
                        <span className="text-sm text-ink-3">{paid} of {c.installments.length} installments paid</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
      {isOrg && (
        <div className="mt-6">
          <LinkButton href="/my-events/new" variant="secondary">List a new event</LinkButton>
        </div>
      )}
    </>
  );
}

