"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { Badge, Button, Empty, Field, Input, Modal, Select, Spinner, Textarea } from "@/components/ui";
import { del, post, put } from "@/lib/api";
import { errMessage, fmtDateTime } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Meeting, Note } from "@/lib/types";

export function NotesPanel({ connectionId }: { connectionId: string }) {
  const { data, mutate } = useSWR<Note[]>(`/connections/${connectionId}/notes`);
  const meetings = useSWR<Meeting[]>(`/connections/${connectionId}/meetings`);
  const toast = useToast();
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [f, setF] = useState({ title: "", body: "", visibility: "private", meeting_id: "" });
  const [busy, setBusy] = useState(false);

  function openEditor(n: Note | "new") {
    setF(n === "new" ? { title: "", body: "", visibility: "private", meeting_id: "" } : { title: n.title, body: n.body, visibility: n.visibility, meeting_id: n.meeting_id ?? "" });
    setEditing(n);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { title: f.title, body: f.body, visibility: f.visibility, meeting_id: f.meeting_id || null };
      if (editing === "new") await post(`/connections/${connectionId}/notes`, body);
      else if (editing) await put(`/notes/${editing.id}`, body);
      await mutate();
      setEditing(null);
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function remove(n: Note) {
    if (!confirm("Delete this note?")) return;
    try {
      await del(`/notes/${n.id}`);
      await mutate();
    } catch (err) {
      toast.error(errMessage(err));
    }
  }

  if (!data) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] text-ink-2">Private notes are only visible to you. Shared notes are visible to both sides, good for minutes and agreed points.</p>
        <Button onClick={() => openEditor("new")}>New note</Button>
      </div>
      {data.length === 0 ? <Empty title="No notes yet">Write down what was agreed after a call, or keep your own reminders.</Empty> : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {data.map((n) => (
            <li key={n.id} className="flex flex-col rounded-lg border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-2"><p className="font-bold">{n.title}</p><Badge tone={n.visibility === "shared" ? "info" : "neutral"}>{n.visibility === "shared" ? "Shared" : "Private"}</Badge></div>
              <p className="mt-2 line-clamp-6 flex-1 whitespace-pre-line text-[15px] text-ink-2">{n.body}</p>
              <p className="mt-3 text-xs text-ink-3">{n.mine ? "You" : "Them"} · {fmtDateTime(n.updated_at)}</p>
              {n.mine && <div className="mt-2 flex gap-3 text-sm font-semibold"><button onClick={() => openEditor(n)} className="underline">Edit</button><button onClick={() => remove(n)} className="text-vermilion underline">Delete</button></div>}
            </li>
          ))}
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New note" : "Edit note"}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Title" htmlFor="nt"><Input id="nt" required maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Note" htmlFor="nb"><Textarea id="nb" required rows={8} maxLength={8000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Who can see it" htmlFor="nv"><Select id="nv" value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="private">Only me</option><option value="shared">Both of us</option></Select></Field>
            <Field label="Linked meeting" htmlFor="nm"><Select id="nm" value={f.meeting_id} onChange={(e) => setF({ ...f, meeting_id: e.target.value })}><option value="">None</option>{(meetings.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}</Select></Field>
          </div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" loading={busy}>Save note</Button></div>
        </form>
      </Modal>
    </div>
  );
}
