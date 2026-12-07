"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";
import { ArrowLeft } from "lucide-react";
import { ChatPanel } from "@/components/chat-panel";
import { DealsPanel } from "@/components/deals-panel";
import { MeetingsPanel } from "@/components/meetings-panel";
import { NotesPanel } from "@/components/notes-panel";
import { Avatar, ErrorState, Spinner, Tabs, Verified } from "@/components/ui";
import { post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errMessage } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Connection } from "@/lib/types";

type Tab = "chat" | "meetings" | "notes" | "deals";

function Workspace() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const initial = params.get("tab");
  const [tab, setTab] = useState<Tab>(initial === "meetings" || initial === "notes" || initial === "deals" ? initial : "chat");
  const { data: c, error, mutate } = useSWR<Connection>(`/connections/${id}`);

  if (error) return <ErrorState message="This conversation is not available." retry={() => router.push("/messages")} />;
  if (!c || !user) return <Spinner />;
  if (c.status !== "accepted" && c.status !== "blocked") return <ErrorState message="This connection has not been accepted yet." retry={() => router.push("/connections")} />;

  async function block(action: "block" | "unblock") {
    if (action === "block" && !confirm("Block this person? They will not be able to message you.")) return;
    try {
      await post(`/connections/${id}/${action}`);
      await mutate();
    } catch (e) {
      toast.error(errMessage(e));
    }
  }
  const blocked = c.status === "blocked";
  const name = c.other.brand_name || c.other.name;

  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <Link href="/messages" className="rounded-md p-2 hover:bg-wash lg:hidden" aria-label="Back to conversations"><ArrowLeft size={20} /></Link>
        <Avatar name={c.other.name} logoId={c.other.logo_upload_id} size={44} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2"><Link href={`/members/${c.other.user_id}`} className="display text-xl font-bold hover:underline">{name}</Link>{c.other.verified && <Verified small />}</p>
          <p className="text-sm text-ink-3">{c.other.entity_label} · {c.other.city}</p>
        </div>
        {blocked ? (c.blocked_by_me && <button onClick={() => block("unblock")} className="text-sm font-semibold underline">Unblock</button>) : <button onClick={() => block("block")} className="text-sm text-ink-3 underline">Block</button>}
      </div>
      <Tabs<Tab> tabs={[{ id: "chat", label: "Chat" }, { id: "meetings", label: "Meetings" }, { id: "notes", label: "Notes" }, { id: "deals", label: "Contracts" }]} value={tab} onChange={setTab} />
      <div className="mt-4">
        {tab === "chat" && <ChatPanel connectionId={c.id} meId={user.id} otherName={name} blocked={blocked} />}
        {tab === "meetings" && <MeetingsPanel connectionId={c.id} meId={user.id} blocked={blocked} />}
        {tab === "notes" && <NotesPanel connectionId={c.id} />}
        {tab === "deals" && <DealsPanel connectionId={c.id} canDraft={!blocked && user.role !== "admin"} />}
      </div>
    </>
  );
}

export default function ConversationPage() {
  return <Suspense fallback={<Spinner />}><Workspace /></Suspense>;
}
