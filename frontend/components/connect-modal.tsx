"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Field, Modal, Notice, Textarea } from "@/components/ui";
import { ApiError, api, post } from "@/lib/api";
import { errMessage } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Connection } from "@/lib/types";

export function ConnectModal({ open, onClose, recipientId, name, eventId }: { open: boolean; onClose: () => void; recipientId: string; name: string; eventId?: string }) {
  const [message, setMessage] = useState(`Hello ${name}, we would like to explore a sponsorship together. Could we talk?`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await post<Connection>("/connections", { recipient_id: recipientId, message, event_id: eventId });
      toast.ok("Request sent");
      onClose();
      router.push("/connections");
    } catch (e) {
      if (e instanceof ApiError && e.code === "already_connected") {
        const list = await api<Connection[]>("/connections", { query: { box: "accepted" } });
        const hit = list.find((c) => c.other.user_id === recipientId);
        if (hit) return router.push(`/messages/${hit.id}`);
      }
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Connect with ${name}`}>
      <div className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <Field label="Your message" htmlFor="cm" hint="Say who you are and what you have in mind. At least 10 characters.">
          <Textarea id="cm" rows={5} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={send} loading={busy} disabled={message.trim().length < 10}>Send request</Button>
        </div>
      </div>
    </Modal>
  );
}
