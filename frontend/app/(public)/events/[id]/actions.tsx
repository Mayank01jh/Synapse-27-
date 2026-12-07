"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bookmark, BookmarkCheck, Download } from "lucide-react";
import { Button, Field, LinkButton, Modal, Notice, Textarea } from "@/components/ui";
import { ApiError, api, del, fileUrl, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errMessage } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Connection, EventItem } from "@/lib/types";

export function EventActions({ event }: { event: EventItem }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(`Hello, we are interested in sponsoring ${event.title}. Could we discuss the packages?`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(event.saved);

  const brochure = event.brochure_upload_id ? (
    <a href={fileUrl(event.brochure_upload_id)} className="inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4" target="_blank" rel="noreferrer">
      <Download size={16} aria-hidden /> Download the sponsorship brochure
    </a>
  ) : null;

  if (loading) return null;

  if (!user) {
    return (
      <div className="rounded-lg border border-ink bg-surface p-5 shadow-[4px_4px_0_var(--color-ink)]">
        <p className="font-bold">Interested in sponsoring?</p>
        <p className="mt-1 text-[15px] text-ink-2">Create a free sponsor account to send a connection request.</p>
        <div className="mt-4 flex flex-col gap-2">
          <LinkButton href={`/register?role=sponsor&next=/events/${event.id}`}>Create sponsor account</LinkButton>
          <Link href={`/login?next=/events/${event.id}`} className="text-center text-sm font-semibold underline underline-offset-4">
            I already have an account
          </Link>
        </div>
        {brochure && <div className="mt-4">{brochure}</div>}
      </div>
    );
  }

  if (user.id === event.organizer_id) {
    return (
      <div className="rounded-lg border border-line bg-surface p-5">
        <p className="font-bold">This is your event</p>
        <p className="mt-1 text-sm text-ink-2">Status: {event.status}</p>
        <div className="mt-3">
          <LinkButton href={`/my-events/${event.id}`} variant="secondary">Manage event</LinkButton>
        </div>
      </div>
    );
  }

  if (user.role !== "sponsor") {
    return <Notice>Sponsors can send connection requests from this page. You are signed in as an organiser.</Notice>;
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const c = await post<Connection>("/connections", { recipient_id: event.organizer_id, message, event_id: event.id });
      toast.ok("Request sent");
      setOpen(false);
      router.push(`/connections?sent=${c.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "already_connected") {
        const list = await api<Connection[]>("/connections", { query: { box: "accepted" } });
        const hit = list.find((c) => c.other.user_id === event.organizer_id);
        if (hit) return router.push(`/messages/${hit.id}`);
      }
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleSave() {
    try {
      if (saved) await del(`/events/${event.id}/save`);
      else await post(`/events/${event.id}/save`);
      setSaved(!saved);
      toast.ok(saved ? "Removed from saved events" : "Saved");
    } catch (e) {
      toast.error(errMessage(e));
    }
  }

  return (
    <div className="rounded-lg border border-ink bg-surface p-5 shadow-[4px_4px_0_var(--color-ink)]">
      <p className="font-bold">Talk to the organiser</p>
      <p className="mt-1 text-[15px] text-ink-2">They will see your organisation profile with your request.</p>
      <div className="mt-4 flex flex-col gap-2">
        <Button onClick={() => (user.profile_complete ? setOpen(true) : router.push("/profile"))}>
          {user.profile_complete ? "Request connection" : "Complete your profile to connect"}
        </Button>
        <Button variant="secondary" onClick={toggleSave}>
          {saved ? <BookmarkCheck size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}
          {saved ? "Saved" : "Save this event"}
        </Button>
      </div>
      {brochure && <div className="mt-4">{brochure}</div>}
      <Modal open={open} onClose={() => setOpen(false)} title="Request connection">
        <Field label="Your message" hint="10 to 1000 characters. Say what you are looking for.">
          <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={1000} />
        </Field>
        {error && <p role="alert" className="mt-3 text-sm text-vermilion">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={send} loading={busy} disabled={message.trim().length < 10}>Send request</Button>
        </div>
      </Modal>
    </div>
  );
}
