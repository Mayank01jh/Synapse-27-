"use client";

import Link from "next/link";
import useSWR from "swr";
import { Badge, Empty, LinkButton, Spinner } from "@/components/ui";
import { CONTRACT_STATUS, inrWhole } from "@/lib/format";
import type { Contract } from "@/lib/types";

export function DealsPanel({ connectionId, canDraft }: { connectionId: string; canDraft: boolean }) {
  const { data } = useSWR<Contract[]>("/contracts");
  if (!data) return <Spinner />;
  const mine = data.filter((c) => c.connection_id === connectionId);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] text-ink-2">Draft the sponsorship terms here. Both sides review, sign with an OTP, and the payment schedule follows.</p>
        {canDraft && <LinkButton href={`/contracts/new?connection=${connectionId}`}>Draft a contract</LinkButton>}
      </div>
      {mine.length === 0 ? <Empty title="No contracts with this person yet">Agree the broad terms in chat or a meeting first, then draft the contract.</Empty> : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {mine.map((c) => {
            const s = CONTRACT_STATUS[c.status];
            return (
              <li key={c.id}>
                <Link href={`/contracts/${c.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-wash">
                  <span><span className="block font-semibold">{c.terms.event_title}</span><span className="text-sm text-ink-3">{c.number} · {inrWhole(c.terms.amount_paise)}</span></span>
                  <Badge tone={s?.tone}>{s?.label ?? c.status}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
