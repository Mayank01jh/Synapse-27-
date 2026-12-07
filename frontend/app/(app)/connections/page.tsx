"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Avatar, Badge, Button, Empty, ErrorState, PageHeader, Spinner, Tabs, Verified } from "@/components/ui";
import { post } from "@/lib/api";
import { ago, errMessage } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Connection } from "@/lib/types";

type Tab = "incoming" | "outgoing" | "accepted";

export default function Connections() {
  const [tab, setTab] = useState<Tab>("incoming");
  const toast = useToast();
  const { data, error, mutate } = useSWR<Connection[]>(["/connections", { box: tab }]);
  const counts = useSWR<Connection[]>(["/connections", { box: "incoming" }]);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, action: string, ok: string) {
    setBusy(id + action);
    try {
      await post(`/connections/${id}/${action}`);
      toast.ok(ok);
      await mutate();
      await counts.mutate();
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Connections" subtitle="Requests to talk. Accepting opens a private chat where you can meet and draft a contract." />
      <Tabs<Tab> tabs={[{ id: "incoming", label: "Requests for you", badge: counts.data?.length }, { id: "outgoing", label: "Sent" }, { id: "accepted", label: "Connected" }]} value={tab} onChange={setTab} />
      <div className="mt-5">
        {error ? <ErrorState message="Connections could not load." retry={() => mutate()} /> : !data ? <Spinner /> : data.length === 0 ? (
          <Empty title={tab === "incoming" ? "No requests waiting" : tab === "outgoing" ? "No pending requests" : "Nobody connected yet"} action={<Link href="/discover" className="font-semibold underline">Find people to connect with</Link>}>
            {tab === "accepted" ? "Once a request is accepted, the person shows up here." : ""}
          </Empty>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {data.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start gap-4 p-4">
                <Avatar name={c.other.name} logoId={c.other.logo_upload_id} size={46} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2"><Link href={`/members/${c.other.user_id}`} className="font-bold hover:underline">{c.other.brand_name || c.other.name}</Link>{c.other.verified && <Verified small />}<span className="text-sm text-ink-3">{c.other.entity_label} · {c.other.city}</span></p>
                  {c.event && <p className="text-sm text-ink-2">About: {c.event.title}</p>}
                  {c.status === "pending" && <p className="mt-1 whitespace-pre-line text-[15px] text-ink-2">“{c.message}”</p>}
                  {c.status === "accepted" && c.last_message_preview && <p className="mt-1 truncate text-[15px] text-ink-2">{c.last_message_preview}</p>}
                  <p className="mt-1 text-xs text-ink-3">{ago(c.last_message_at ?? c.created_at)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {c.status === "blocked" && <Badge tone="bad">Blocked</Badge>}
                  {c.status === "declined" && <Badge>Declined</Badge>}
                  {c.status === "pending" && c.direction === "incoming" && (
                    <>
                      <Button size="sm" loading={busy === c.id + "accept"} onClick={() => act(c.id, "accept", "Connected")}>Accept</Button>
                      <Button size="sm" variant="secondary" loading={busy === c.id + "decline"} onClick={() => act(c.id, "decline", "Declined")}>Decline</Button>
                    </>
                  )}
                  {c.status === "pending" && c.direction === "outgoing" && <Button size="sm" variant="secondary" loading={busy === c.id + "withdraw"} onClick={() => act(c.id, "withdraw", "Request withdrawn")}>Withdraw</Button>}
                  {c.status === "accepted" && (
                    <Link href={`/messages/${c.id}`} className="inline-flex h-9 items-center rounded-md bg-ink px-3 text-sm font-semibold text-white">
                      Open chat{c.unread_count > 0 && <span className="ml-2 rounded-full bg-marigold px-1.5 text-xs text-ink">{c.unread_count}</span>}
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
