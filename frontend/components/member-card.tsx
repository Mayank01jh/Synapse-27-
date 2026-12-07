import Link from "next/link";
import { Star } from "lucide-react";
import { inrCompact } from "@/lib/format";
import type { PublicProfile } from "@/lib/types";
import { Avatar, Verified } from "./ui";

export function MemberCard({ m }: { m: PublicProfile }) {
  return (
    <li>
      <Link href={`/members/${m.user_id}`} className="flex gap-4 border-b border-line px-1 py-4 hover:bg-surface sm:px-3">
        <Avatar name={m.display_name} logoId={m.logo_upload_id} size={52} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="display text-lg font-bold">{m.brand_name || m.display_name}</span>
            {m.verified && <Verified small />}
          </span>
          <span className="block text-sm text-ink-3">{m.entity_label} · {m.city}, {m.state_name}</span>
          {m.tagline && <span className="mt-1 line-clamp-2 block text-[15px] text-ink-2">{m.tagline}</span>}
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
            {m.kind === "organizer" && <span>{m.events_count} events</span>}
            {m.kind === "sponsor" && m.budget_max_paise ? <span>Up to {inrCompact(m.budget_max_paise)} per event</span> : null}
            {m.rating_count > 0 && <span className="inline-flex items-center gap-1"><Star size={14} aria-hidden /> {m.rating_avg?.toFixed(1)} ({m.rating_count})</span>}
            {m.completed_deals > 0 && <span>{m.completed_deals} deals completed</span>}
          </span>
        </span>
      </Link>
    </li>
  );
}
