"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import useSWR from "swr";
import { Paperclip, Send } from "lucide-react";
import { Spinner, cn } from "@/components/ui";
import { fileUrl, post, upload } from "@/lib/api";
import { errMessage, fmtTime, fmtDate } from "@/lib/format";
import { useRealtime, useRealtimeEvents } from "@/lib/realtime";
import { useToast } from "@/lib/toast";
import type { Message } from "@/lib/types";

export function ChatPanel({ connectionId, meId, otherName, blocked }: { connectionId: string; meId: string; otherName: string; blocked: boolean }) {
  const { data, mutate } = useSWR<Message[]>(`/connections/${connectionId}/messages`);
  const { sendTyping } = useRealtime();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useRealtimeEvents((e) => {
    if (e.type === "message" && e.message.connection_id === connectionId) {
      void mutate((cur) => (cur && !cur.some((m) => m.id === e.message.id) ? [...cur, e.message] : cur), { revalidate: false });
      if (e.message.sender_id !== meId) void post(`/connections/${connectionId}/read`);
      setTyping(false);
    }
    if (e.type === "typing" && e.connection_id === connectionId) {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 3000);
    }
  });
  useEffect(() => { if (data) void post(`/connections/${connectionId}/read`).catch(() => {}); }, [connectionId, data?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [data?.length, typing]);
  useEffect(() => () => clearTimeout(typingTimer.current), []);

  async function send(e?: FormEvent, attachmentId?: string) {
    e?.preventDefault();
    if (!attachmentId && !text.trim()) return;
    setBusy(true);
    try {
      const m = await post<Message>(`/connections/${connectionId}/messages`, { body: attachmentId ? "" : text.trim(), attachment_id: attachmentId ?? null });
      await mutate((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur), { revalidate: false });
      setText("");
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function attach(f: File | undefined) {
    if (!f) return;
    try {
      const up = await upload(f, { kind: "chat_attachment", connection_id: connectionId });
      await send(undefined, up.id);
    } catch (err) {
      toast.error(errMessage(err));
    }
  }

  if (!data) return <Spinner />;
  let lastDay = "";
  return (
    <div className="flex h-[min(70dvh,40rem)] flex-col rounded-lg border border-line bg-surface">
      <div className="flex-1 space-y-2 overflow-y-auto p-4" role="log" aria-live="polite" aria-label={`Conversation with ${otherName}`}>
        {data.length === 0 && <p className="py-10 text-center text-[15px] text-ink-3">No messages yet. Introduce yourself.</p>}
        {data.map((m) => {
          const mine = m.sender_id === meId;
          const day = fmtDate(m.created_at);
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id}>
              {showDay && <p className="my-3 text-center text-xs font-semibold text-ink-3">{day}</p>}
              <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] rounded-lg px-3 py-2 text-[15px] sm:max-w-[70%]", mine ? "bg-ink text-white" : "bg-wash text-ink")}>
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  {m.attachment && <a href={fileUrl(m.attachment.id)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-semibold underline"><Paperclip size={14} aria-hidden /> {m.attachment.filename}</a>}
                  <p className={cn("mt-0.5 text-right text-[11px]", mine ? "text-white/60" : "text-ink-3")}>{fmtTime(m.created_at)}{mine && m.read_at ? " · Seen" : ""}</p>
                </div>
              </div>
            </div>
          );
        })}
        {typing && <p className="text-sm text-ink-3">{otherName} is typing…</p>}
        <div ref={bottom} />
      </div>
      {blocked ? <p className="border-t border-line p-3 text-center text-sm text-ink-3">This conversation is blocked.</p> : (
        <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
          <label className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-md border border-line hover:border-ink focus-within:ring-2 focus-within:ring-marigold">
            <Paperclip size={18} aria-hidden /><span className="sr-only">Attach a file</span>
            <input type="file" className="sr-only" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <textarea
            aria-label="Message"
            rows={1}
            maxLength={4000}
            value={text}
            onChange={(e) => { setText(e.target.value); if (Date.now() - lastTyping.current > 2000) { lastTyping.current = Date.now(); sendTyping(connectionId); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
            placeholder="Write a message"
            className="max-h-32 min-h-10 flex-1 resize-none rounded-md border border-line bg-paper px-3 py-2 text-[15px] focus:outline-2 focus:outline-marigold"
          />
          <button type="submit" disabled={busy || !text.trim()} className="grid size-10 shrink-0 place-items-center rounded-md bg-marigold text-ink disabled:opacity-50" aria-label="Send"><Send size={18} aria-hidden /></button>
        </form>
      )}
    </div>
  );
}
