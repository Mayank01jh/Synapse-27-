"use client";

import Link from "next/link";
import useSWR from "swr";
import { Badge, Empty, ErrorState, PageHeader, Spinner } from "@/components/ui";
import { CONTRACT_STATUS, fmtDate, inrWhole } from "@/lib/format";
import type { Contract } from "@/lib/types";

export default function Contracts() {
  const { data, error, mutate } = useSWR<Contract[]>("/contracts");
  if (error) return <ErrorState message="Contracts could not load." retry={() => mutate()} />;
  if (!data) return <Spinner />;
  return (
    <>
      <PageHeader title="Contracts" subtitle="Start a contract from a conversation once you have agreed the basics." />
      {data.length === 0 ? <Empty title="No contracts yet" action={<Link href="/messages" className="font-semibold underline">Go to messages</Link>}>Open a conversation and choose Draft a contract.</Empty> : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {data.map((c) => {
            const s = CONTRACT_STATUS[c.status];
            const other = c.my_role === "sponsor" ? c.parties.organizer : c.parties.sponsor;
            return (
              <li key={c.id}>
                <Link href={`/contracts/${c.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-wash">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{c.terms.event_title}</span>
                    <span className="text-sm text-ink-3">{c.number} · with {other.name} · {fmtDate(c.created_at)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="num font-bold">{inrWhole(c.terms.amount_paise)}</span>
                    {c.awaiting_me && <Badge tone="wait">Your turn</Badge>}
                    <Badge tone={s?.tone}>{s?.label ?? c.status}</Badge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
