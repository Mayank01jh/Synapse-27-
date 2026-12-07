"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { CalendarPlus, Video } from "lucide-react";
import { Badge, Button, Empty, Field, Input, Modal, Select, Spinner, Textarea } from "@/components/ui";
import { apiUrl, post } from "@/lib/api";
import { errMessage, fmtDateTime } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Meeting } from "@/lib/types";

const TONE = { proposed: "wait", confirmed: "good", declined: "bad", cancelled: "neutral", completed: "neutral" } as const;
const MODE = { video: "Video call", in_person: "In person", phone: "Phone call" } as const;

export function MeetingsPanel({ connectionId, meId, blocked }: { connectionId: string; meId: string; blocked: boolean }) {
  const { data, mutate } = useSWR<Meeting[]>(`/connections/${connectionId}/meetings`);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ title: "", agenda: "", when: "", duration: "30", mode: "video", location: "" });
  const [error, setError] = useState<string | null>(null);

  async function propose(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // The input is wall-clock time in India; send it with the IST offset so every device agrees.
      await post(`/connections/${connectionId}/meetings`, {
        title: f.title, agenda: f.agenda || null, starts_at: `${f.when}:00+05:30`, duration_min: Number(f.duration), mode: f.mode, location: f.location || null,
      });
      await mutate();
      setOpen(false);
      setF({ title: "", agenda: "", when: "", duration: "30", mode: "video", location: "" });
      toast.ok("Meeting proposed");
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function act(id: string, action: string) {
    try {
      await post(`/meetings/${id}/${action}`);
      await mutate();
    } catch (err) {
      toast.error(errMessage(err));
    }
  }

  if (!data) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[15px] text-ink-2">All times are Indian Standard Time.</p>
        {!blocked && <Button onClick={() => setOpen(true)}><CalendarPlus size={17} aria-hidden /> Propose a meeting</Button>}
      </div>
      {data.length === 0 ? <Empty title="No meetings yet">Propose a time. The other side can confirm or decline, and a video link is created when it is confirmed.</Empty> : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {data.map((m) => (
            <li key={m.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{m.title}</p>
                  <p className="text-sm text-ink-2">{fmtDateTime(m.starts_at)} · {m.duration_min} min · {MODE[m.mode]}</p>
                  {m.location && <p className="text-sm text-ink-2">{m.location}</p>}
                  {m.agenda && <p className="mt-1 whitespace-pre-line text-[15px] text-ink-2">{m.agenda}</p>}
                </div>
                <Badge tone={TONE[m.status]}>{m.status === "proposed" ? (m.proposed_by === meId ? "Waiting for reply" : "Needs your reply") : m.status}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {m.status === "proposed" && m.proposed_by !== meId && <><Button size="sm" onClick={() => act(m.id, "confirm")}>Confirm</Button><Button size="sm" variant="secondary" onClick={() => act(m.id, "decline")}>Decline</Button></>}
                {["proposed", "confirmed"].includes(m.status) && <Button size="sm" variant="ghost" onClick={() => confirm("Cancel this meeting?") && act(m.id, "cancel")}>Cancel</Button>}
                {m.status === "confirmed" && <Button size="sm" variant="ghost" onClick={() => act(m.id, "complete")}>Mark done</Button>}
                {m.status === "confirmed" && m.link && <a href={m.link} target="_blank" rel="noreferrer noopener" className="inline-flex h-8 items-center gap-1 rounded-md bg-teal px-3 text-sm font-semibold text-white"><Video size={15} aria-hidden /> Join video call</a>}
                {m.status === "confirmed" && <a href={apiUrl(`/meetings/${m.id}/calendar.ics`)} className="text-sm font-semibold underline">Add to calendar</a>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Propose a meeting">
        <form onSubmit={propose} className="space-y-4">
          {error && <p role="alert" className="text-sm text-vermilion">{error}</p>}
          <Field label="Title" htmlFor="mt"><Input id="mt" required minLength={3} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date and time (IST)" htmlFor="mw"><Input id="mw" type="datetime-local" required value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} /></Field>
            <Field label="Length" htmlFor="md"><Select id="md" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })}>{[15, 30, 45, 60, 90, 120].map((d) => <option key={d} value={d}>{d} minutes</option>)}</Select></Field>
          </div>
          <Field label="How" htmlFor="mm"><Select id="mm" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="video">Video call</option><option value="in_person">In person</option><option value="phone">Phone call</option></Select></Field>
          {f.mode !== "video" && <Field label={f.mode === "phone" ? "Number to call" : "Where"} htmlFor="ml"><Input id="ml" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>}
          <Field label="Agenda" htmlFor="ma"><Textarea id="ma" rows={3} maxLength={1500} value={f.agenda} onChange={(e) => setF({ ...f, agenda: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={busy}>Send proposal</Button></div>
        </form>
      </Modal>
    </div>
  );
}
