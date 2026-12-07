"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Notice, Panel, Select, Textarea } from "@/components/ui";
import { ApiError, fileUrl, upload } from "@/lib/api";
import { useMeta } from "@/lib/auth";
import { errMessage, paiseToRupees, rupeesToPaise } from "@/lib/format";
import type { EventItem } from "@/lib/types";

interface TierState { id?: string; name: string; amount: string; slots: string; benefits: string }
interface State {
  title: string; tagline: string; description: string; category: string; format: string; start_date: string; end_date: string;
  venue: string; city: string; state: string; expected_footfall: string; audience: string; past_editions: string; online_reach: string;
  goal: string; sponsorship_deadline: string; tags: string; website: string; cover_upload_id: string | null; brochure_upload_id: string | null; tiers: TierState[];
}

const emptyTier = (): TierState => ({ name: "", amount: "", slots: "1", benefits: "" });

function init(ev?: EventItem): State {
  return {
    title: ev?.title ?? "", tagline: ev?.tagline ?? "", description: ev?.description ?? "", category: ev?.category ?? "", format: ev?.format ?? "in_person",
    start_date: ev?.start_date ?? "", end_date: ev?.end_date ?? "", venue: ev?.venue ?? "", city: ev?.city ?? "", state: ev?.state ?? "",
    expected_footfall: ev ? String(ev.expected_footfall) : "", audience: ev?.audience ?? "", past_editions: ev?.past_editions ?? "",
    online_reach: ev?.online_reach ? String(ev.online_reach) : "", goal: paiseToRupees(ev?.goal_paise), sponsorship_deadline: ev?.sponsorship_deadline ?? "",
    tags: ev?.tags.join(", ") ?? "", website: ev?.website ?? "", cover_upload_id: ev?.cover_upload_id ?? null, brochure_upload_id: ev?.brochure_upload_id ?? null,
    tiers: ev?.tiers.length ? ev.tiers.map((t) => ({ id: t.id, name: t.name, amount: paiseToRupees(t.amount_paise), slots: String(t.slots), benefits: t.benefits.join("\n") })) : [emptyTier()],
  };
}

export function EventForm({ event, onSubmit, submitLabel }: { event?: EventItem; onSubmit: (body: Record<string, unknown>) => Promise<void>; submitLabel: string }) {
  const meta = useMeta();
  const [s, setS] = useState<State>(() => init(event));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof State>(k: K, v: State[K]) => setS((p) => ({ ...p, [k]: v }));
  const t = (k: keyof State) => ({ value: s[k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as never) });
  const fe = (k: string) => fieldErrors[k] ?? null;
  if (!meta) return null;

  const setTier = (i: number, patch: Partial<TierState>) => set("tiers", s.tiers.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function file(f: File | undefined, kind: "event_cover" | "event_brochure") {
    if (!f) return;
    try {
      const up = await upload(f, { kind });
      set(kind === "event_cover" ? "cover_upload_id" : "brochure_upload_id", up.id);
    } catch (e) {
      setError(errMessage(e));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const tiers = s.tiers.filter((x) => x.name.trim()).map((x) => ({
      ...(x.id ? { id: x.id } : {}), name: x.name.trim(), amount_paise: rupeesToPaise(x.amount || 0), slots: Number(x.slots) || 1,
      benefits: x.benefits.split("\n").map((b) => b.trim()).filter(Boolean),
    }));
    try {
      await onSubmit({
        title: s.title, tagline: s.tagline || null, description: s.description, category: s.category, format: s.format, start_date: s.start_date, end_date: s.end_date,
        venue: s.venue, city: s.city, state: s.state, expected_footfall: Number(s.expected_footfall) || 0, audience: s.audience || null, past_editions: s.past_editions || null,
        online_reach: s.online_reach ? Number(s.online_reach) : null, goal_paise: rupeesToPaise(s.goal || 0), sponsorship_deadline: s.sponsorship_deadline || null,
        tags: s.tags.split(",").map((x) => x.trim()).filter(Boolean), website: s.website || null, cover_upload_id: s.cover_upload_id, brochure_upload_id: s.brochure_upload_id, tiers,
      });
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.details)) {
        const m: Record<string, string> = {};
        for (const d of err.details as { field: string; message: string }[]) m[d.field] = d.message;
        setFieldErrors(m);
      }
      setError(errMessage(err));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {error && <Notice tone="bad">{error}</Notice>}
      <Panel title="About the event">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Event name" htmlFor="title" error={fe("title")} className="sm:col-span-2"><Input id="title" required maxLength={120} {...t("title")} /></Field>
          <Field label="One-line pitch" htmlFor="tag" className="sm:col-span-2"><Input id="tag" maxLength={140} {...t("tagline")} /></Field>
          <Field label="Description" htmlFor="desc" hint="What happens, who attends, and why a brand should be there. At least 20 characters." error={fe("description")} className="sm:col-span-2">
            <Textarea id="desc" required rows={6} maxLength={5000} {...t("description")} />
          </Field>
          <Field label="Category" htmlFor="cat" error={fe("category")}>
            <Select id="cat" required {...t("category")}><option value="">Choose</option>{meta.event_categories.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
          <Field label="Format" htmlFor="fmt">
            <Select id="fmt" {...t("format")}><option value="in_person">In person</option><option value="hybrid">Hybrid</option><option value="online">Online</option></Select>
          </Field>
          <Field label="Starts" htmlFor="sd" error={fe("start_date")}><Input id="sd" type="date" required {...t("start_date")} /></Field>
          <Field label="Ends" htmlFor="ed" error={fe("end_date")}><Input id="ed" type="date" required {...t("end_date")} /></Field>
          <Field label="Venue" htmlFor="venue" error={fe("venue")}><Input id="venue" required {...t("venue")} /></Field>
          <Field label="City" htmlFor="city" error={fe("city")}><Input id="city" required {...t("city")} /></Field>
          <Field label="State" htmlFor="st" error={fe("state")}>
            <Select id="st" required {...t("state")}><option value="">Choose</option>{Object.entries(meta.states).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          </Field>
          <Field label="Event website" htmlFor="web"><Input id="web" type="url" placeholder="https://" {...t("website")} /></Field>
        </div>
      </Panel>

      <Panel title="Audience and reach">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Expected footfall" htmlFor="ff" error={fe("expected_footfall")}><Input id="ff" inputMode="numeric" required value={s.expected_footfall} onChange={(e) => set("expected_footfall", e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Online reach" htmlFor="or" hint="Followers, livestream or campaign impressions. Optional."><Input id="or" inputMode="numeric" value={s.online_reach} onChange={(e) => set("online_reach", e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Who attends" htmlFor="aud" className="sm:col-span-2"><Textarea id="aud" rows={2} maxLength={600} {...t("audience")} /></Field>
          <Field label="Past editions" htmlFor="pe" hint="Numbers and past sponsors build trust." className="sm:col-span-2"><Textarea id="pe" rows={3} maxLength={1500} {...t("past_editions")} /></Field>
          <Field label="Tags" htmlFor="tags" hint="Comma separated, up to 8."><Input id="tags" {...t("tags")} /></Field>
        </div>
      </Panel>

      <Panel title="Sponsorship packages">
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <Field label="Total sponsorship goal (₹)" htmlFor="goal" error={fe("goal_paise")}><Input id="goal" inputMode="numeric" required value={s.goal} onChange={(e) => set("goal", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
          <Field label="Sponsor by" htmlFor="dl" error={fe("sponsorship_deadline")} hint="Last date to sign on. Must be on or before the event ends."><Input id="dl" type="date" {...t("sponsorship_deadline")} /></Field>
        </div>
        <p className="mb-3 text-sm text-ink-3">Amounts are before GST. Tax is worked out when a contract is drafted.</p>
        <div className="space-y-4">
          {s.tiers.map((tier, i) => (
            <fieldset key={i} className="rounded-md border border-line p-4">
              <legend className="px-1 text-sm font-bold">Package {i + 1}</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Name" htmlFor={`tn${i}`}><Input id={`tn${i}`} placeholder="Title sponsor" value={tier.name} onChange={(e) => setTier(i, { name: e.target.value })} /></Field>
                <Field label="Amount (₹)" htmlFor={`ta${i}`}><Input id={`ta${i}`} inputMode="numeric" value={tier.amount} onChange={(e) => setTier(i, { amount: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
                <Field label="Slots" htmlFor={`ts${i}`}><Input id={`ts${i}`} inputMode="numeric" value={tier.slots} onChange={(e) => setTier(i, { slots: e.target.value.replace(/\D/g, "") })} /></Field>
                <Field label="What the sponsor gets" htmlFor={`tb${i}`} hint="One per line." className="sm:col-span-3"><Textarea id={`tb${i}`} rows={3} value={tier.benefits} onChange={(e) => setTier(i, { benefits: e.target.value })} /></Field>
              </div>
              {s.tiers.length > 1 && (
                <button type="button" onClick={() => set("tiers", s.tiers.filter((_, j) => j !== i))} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-vermilion"><Trash2 size={14} aria-hidden /> Remove package</button>
              )}
            </fieldset>
          ))}
          {fe("tiers") && <p className="text-sm text-vermilion">{fe("tiers")}</p>}
          {s.tiers.length < 8 && <Button type="button" variant="secondary" onClick={() => set("tiers", [...s.tiers, emptyTier()])}><Plus size={16} aria-hidden /> Add a package</Button>}
        </div>
      </Panel>

      <Panel title="Images and brochure">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cover image" htmlFor="cover" hint="PNG, JPG or WebP, up to 5 MB.">
            <div className="space-y-2">
              {s.cover_upload_id && /* eslint-disable-next-line @next/next/no-img-element */ <img src={fileUrl(s.cover_upload_id)} alt="Cover preview" className="h-28 rounded border border-line object-cover" />}
              <input id="cover" type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" onChange={(e) => void file(e.target.files?.[0], "event_cover")} />
            </div>
          </Field>
          <Field label="Sponsorship brochure (PDF)" htmlFor="bro">
            <div className="space-y-2">
              {s.brochure_upload_id && <a href={fileUrl(s.brochure_upload_id)} target="_blank" rel="noreferrer" className="block text-sm font-semibold underline">View uploaded brochure</a>}
              <input id="bro" type="file" accept="application/pdf" className="text-sm" onChange={(e) => void file(e.target.files?.[0], "event_brochure")} />
            </div>
          </Field>
        </div>
      </Panel>
      <div className="flex justify-end"><Button type="submit" size="lg" loading={busy}>{submitLabel}</Button></div>
    </form>
  );
}
