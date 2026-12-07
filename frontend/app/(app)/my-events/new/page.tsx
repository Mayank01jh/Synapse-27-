"use client";

import { useRouter } from "next/navigation";
import { EventForm } from "@/components/event-form";
import { PageHeader } from "@/components/ui";
import { post } from "@/lib/api";
import { useToast } from "@/lib/toast";
import type { EventItem } from "@/lib/types";

export default function NewEvent() {
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <PageHeader title="List an event" subtitle="Saved as a draft first. Publish it when it is ready for sponsors to see." />
      <EventForm
        submitLabel="Save draft"
        onSubmit={async (body) => {
          const ev = await post<EventItem>("/events", body);
          toast.ok("Draft saved");
          router.push(`/my-events/${ev.id}`);
        }}
      />
    </>
  );
}
