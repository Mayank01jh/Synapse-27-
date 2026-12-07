"use client";

import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";
import { Plus, Trash2 } from "lucide-react";
import { DealSlip } from "@/components/deal-slip";
import { Button, Field, Input, Notice, Panel, Select, Textarea } from "@/components/ui";
import { ApiError, post } from "@/lib/api";
import { useMeta } from "@/lib/auth";
import { errMessage, paiseToRupees, rupeesToPaise } from "@/lib/format";
import type { Contract, EventItem, Page, TaxResult } from "@/lib/types";

interface Inst { label: string; percent: string; due_type: "on_signing" | "date"; due_date: string }
interface State {
  event_id: string; tier_id: string; event_title: string; event_start: string; event_end: string; venue: string; title: string; amount: string;
  benefits: string; deliverables: string; installments: Inst[]; cancellation_policy: string; stamp_borne_by: string; jurisdiction_city: string; special_terms: string;
}

function init(c?: Contract, defaults?: Partial<State>): State {
  const t = c?.terms;
  return {
    event_id: c?.event_id ?? "", tier_id: c?.tier_id ?? "", event_title: t?.event_title ?? "", event_start: t?.event_start ?? "", event_end: t?.event_end ?? "",
    venue: t?.venue ?? "", title: t?.title ?? "", amount: paiseToRupees(t?.amount_paise), benefits: t?.sponsor_benefits.join("\n") ?? "", deliverables: t?.organizer_deliverables.join("\n") ?? "",
    installments: t ? t.installments.map((i) => ({ label: i.label, percent: String(i.percent), due_type: i.due_type, due_date: i.due_date ?? "" })) : [{ label: "Full payment", percent: "100", due_type: "on_signing", due_date: "" }],
    cancellation_policy: t?.cancellation_policy ?? "standard", stamp_borne_by: t?.stamp_borne_by ?? "organizer", jurisdiction_city: t?.jurisdiction_city ?? "", special_terms: t?.special_terms ?? "",
    ...defaults,
  };
}

export function ContractForm({ connectionId, organizerId, contract, onSubmit, submitLabel }: {
  connectionId: string; organizerId: string; contract?: Contract; onSubmit: (body: Record<string, unknown>) => Promise<void>; submitLabel: string;
}) {
  const meta = useMeta();
  const events = useSWR<Page<EventItem>>(["/events", { organizer_id: organizerId, page_size: 48, include_past: true }]);
  const [s, setS] = useState<State>(() => init(contract));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [tax, setTax] = useState<TaxResult | null>(null);
  const [taxError, setTaxError] = useState<string | null>(null);
  const set = <K extends keyof State>(k: K, v: State[K]) => setS((p) => ({ ...p, [k]: v }));
  const amountPaise = s.amount ? rupeesToPaise(s.amount) : 0;

  useEffect(() => {
    if (amountPaise < 100_000) { setTax(null); setTaxError(null); return; }
    const h = setTimeout(() => {
      post<TaxResult>("/contracts/tax-preview", { connection_id: connectionId, amount_paise: amountPaise }).then((r) => { setTax(r); setTaxError(null); }).catch((e) => { setTax(null); setTaxError(errMessage(e)); });
    }, 400);
    return () => clearTimeout(h);
  }, [amountPaise, connectionId]);

  if (!meta) return null;
  const ev = events.data?.items.find((e) => e.id === s.event_id);
  const pctTotal = s.installments.reduce((n, i) => n + (Number(i.percent) || 0), 0);
  const fe = (k: string) => fieldErrors[k] ?? null;

  function pickEvent(id: string) {
    const e = events.data?.items.find((x) => x.id === id);
    setS((p) => e ? { ...p, event_id: id, tier_id: "", event_title: e.title, event_start: e.start_date, event_end: e.end_date, venue: e.venue, jurisdiction_city: p.jurisdiction_city || e.city } : { ...p, event_id: "", tier_id: "" });
  }
  function pickTier(id: string) {
    const t = ev?.tiers.find((x) => x.id === id);
    setS((p) => t ? { ...p, tier_id: id, amount: paiseToRupees(t.amount_paise), benefits: p.benefits || t.benefits.join("\n") } : { ...p, tier_id: "" });
  }
  const setInst = (i: number, patch: Partial<Inst>) => set("installments", s.installments.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await onSubmit({
        event_id: s.event_id || null, tier_id: s.tier_id || null, event_title: s.event_title || null, event_start: s.event_start || null, event_end: s.event_end || null,
        venue: s.venue || null, title: s.title || null, amount_paise: amountPaise, sponsor_benefits: lines(s.benefits), organizer_deliverables: lines(s.deliverables),
        installments: s.installments.map((i) => ({ label: i.label, percent: Number(i.percent) || 0, due_type: i.due_type, due_date: i.due_type === "date" ? i.due_date || null : null })),
        cancellation_policy: s.cancellation_policy, stamp_borne_by: s.stamp_borne_by, jurisdiction_city: s.jurisdiction_city, special_terms: s.special_terms || null,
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
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-6">
        {error && <Notice tone="bad">{error}</Notice>}
        <Panel title="What is being sponsored">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Listed event" htmlFor="ce" hint="Pick one of the organiser's events, or leave empty and describe it below." className="sm:col-span-2">
              <Select id="ce" value={s.event_id} onChange={(e) => pickEvent(e.target.value)}>
                <option value="">Not listed. I will describe it</option>
                {(events.data?.items ?? []).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
              </Select>
            </Field>
            {ev && ev.tiers.length > 0 && (
              <Field label="Package" htmlFor="ct" className="sm:col-span-2">
                <Select id="ct" value={s.tier_id} onChange={(e) => pickTier(e.target.value)}>
                  <option value="">Custom amount</option>
                  {ev.tiers.map((t) => <option key={t.id} value={t.id} disabled={(t.slots_left ?? 0) < 1}>{t.name} ({t.slots_left ?? 0} left)</option>)}
                </Select>
              </Field>
            )}
            <Field label="Event name" htmlFor="cen" error={fe("event_title")} className="sm:col-span-2"><Input id="cen" required maxLength={140} value={s.event_title} onChange={(e) => set("event_title", e.target.value)} /></Field>
            <Field label="Starts" htmlFor="cs"><Input id="cs" type="date" value={s.event_start} onChange={(e) => set("event_start", e.target.value)} /></Field>
            <Field label="Ends" htmlFor="cee" error={fe("event_end")}><Input id="cee" type="date" value={s.event_end} onChange={(e) => set("event_end", e.target.value)} /></Field>
            <Field label="Venue" htmlFor="cv" className="sm:col-span-2"><Input id="cv" value={s.venue} onChange={(e) => set("venue", e.target.value)} /></Field>
          </div>
        </Panel>

        <Panel title="Money">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sponsorship fee (₹)" htmlFor="ca" hint="Before GST. Minimum ₹1,000." error={fe("amount_paise")}>
              <Input id="ca" inputMode="decimal" required value={s.amount} onChange={(e) => set("amount", e.target.value.replace(/[^\d.]/g, ""))} />
            </Field>
          </div>
          <fieldset className="mt-5">
            <legend className="mb-2 text-[15px] font-semibold">Payment schedule</legend>
            <div className="space-y-3">
              {s.installments.map((i, idx) => (
                <div key={idx} className="grid items-end gap-3 sm:grid-cols-[1fr_6rem_9rem_9rem_auto]">
                  <Field label="Label" htmlFor={`il${idx}`}><Input id={`il${idx}`} value={i.label} onChange={(e) => setInst(idx, { label: e.target.value })} /></Field>
                  <Field label="Share %" htmlFor={`ip${idx}`}><Input id={`ip${idx}`} inputMode="numeric" value={i.percent} onChange={(e) => setInst(idx, { percent: e.target.value.replace(/\D/g, "") })} /></Field>
                  <Field label="Due" htmlFor={`it${idx}`}><Select id={`it${idx}`} value={i.due_type} onChange={(e) => setInst(idx, { due_type: e.target.value as Inst["due_type"] })}><option value="on_signing">On signing</option><option value="date">On a date</option></Select></Field>
                  {i.due_type === "date" ? <Field label="Date" htmlFor={`id${idx}`}><Input id={`id${idx}`} type="date" value={i.due_date} onChange={(e) => setInst(idx, { due_date: e.target.value })} /></Field> : <span />}
                  {s.installments.length > 1 && <button type="button" aria-label="Remove installment" onClick={() => set("installments", s.installments.filter((_, j) => j !== idx))} className="mb-2 text-vermilion"><Trash2 size={18} /></button>}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              {s.installments.length < 6 && <Button type="button" variant="secondary" size="sm" onClick={() => set("installments", [...s.installments, { label: `Installment ${s.installments.length + 1}`, percent: "", due_type: "date", due_date: "" }])}><Plus size={15} aria-hidden /> Add installment</Button>}
              <p className={pctTotal === 100 ? "text-sm text-teal" : "text-sm font-semibold text-vermilion"}>Total {pctTotal}%{pctTotal !== 100 && " (must be 100%)"}</p>
            </div>
            {fe("installments") && <p className="mt-1 text-sm text-vermilion">{fe("installments")}</p>}
          </fieldset>
        </Panel>

        <Panel title="Deliverables">
          <div className="grid gap-4">
            <Field label="What the sponsor gets" htmlFor="cb" hint="One per line. Be specific: placements, sizes, mentions, passes." error={fe("sponsor_benefits")}><Textarea id="cb" required rows={5} value={s.benefits} onChange={(e) => set("benefits", e.target.value)} /></Field>
            <Field label="What the organiser must deliver" htmlFor="cd" hint="One per line. This is what the sponsor checks before releasing money." error={fe("organizer_deliverables")}><Textarea id="cd" required rows={5} value={s.deliverables} onChange={(e) => set("deliverables", e.target.value)} /></Field>
          </div>
        </Panel>

        <Panel title="Legal terms">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="If the deal is cancelled" htmlFor="cp"><Select id="cp" value={s.cancellation_policy} onChange={(e) => set("cancellation_policy", e.target.value)}>{Object.entries(meta.cancellation_policies).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Stamp duty paid by" htmlFor="cstamp" hint="Stamp duty is set by state law. This only says who pays."><Select id="cstamp" value={s.stamp_borne_by} onChange={(e) => set("stamp_borne_by", e.target.value)}>{Object.entries(meta.stamp_borne_by).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="City whose courts decide disputes" htmlFor="cj" error={fe("jurisdiction_city")}><Input id="cj" required value={s.jurisdiction_city} onChange={(e) => set("jurisdiction_city", e.target.value)} /></Field>
            <Field label="Contract title" htmlFor="cti" hint="Optional."><Input id="cti" maxLength={140} value={s.title} onChange={(e) => set("title", e.target.value)} /></Field>
            <Field label="Special terms" htmlFor="cst" hint="Anything else you agreed. Content that promotes tobacco, betting or gambling, or other prohibited products cannot be added." className="sm:col-span-2"><Textarea id="cst" rows={4} maxLength={2000} value={s.special_terms} onChange={(e) => set("special_terms", e.target.value)} /></Field>
          </div>
        </Panel>
        <div className="flex justify-end"><Button type="submit" size="lg" loading={busy} disabled={pctTotal !== 100}>{submitLabel}</Button></div>
      </div>
      <aside className="lg:sticky lg:top-20 lg:self-start">
        {tax ? <DealSlip tax={tax} /> : <Notice>{taxError ?? "Enter the fee to see how GST and TDS work out for this pair of parties."}</Notice>}
      </aside>
    </form>
  );
}
