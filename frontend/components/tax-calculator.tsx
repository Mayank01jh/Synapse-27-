"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useMeta } from "@/lib/auth";
import { rupeesToPaise } from "@/lib/format";
import type { TaxResult } from "@/lib/types";
import { DealSlip } from "./deal-slip";
import { Checkbox, Field, Input, Select } from "./ui";

export function TaxCalculator() {
  const meta = useMeta();
  const [amount, setAmount] = useState("100000");
  const [sponsorType, setSponsorType] = useState("company");
  const [sponsorState, setSponsorState] = useState("06");
  const [orgType, setOrgType] = useState("society");
  const [orgState, setOrgState] = useState("06");
  const [orgGst, setOrgGst] = useState(false);
  const [audit, setAudit] = useState(false);
  const [result, setResult] = useState<TaxResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const paise = rupeesToPaise(amount || 0);
    if (!meta) return;
    if (!paise || paise < 100_000) {
      setError("Enter at least ₹1,000");
      return;
    }
    const t = setTimeout(async () => {
      try {
        const r = await api<TaxResult>("/public/tax-calculator", {
          method: "POST",
          body: {
            amount_paise: paise,
            sponsor_entity_type: sponsorType,
            sponsor_state: sponsorState,
            sponsor_tax_audit: audit,
            organizer_entity_type: orgType,
            organizer_state: orgState,
            organizer_gst_registered: orgGst,
          },
        });
        setResult(r);
        setError(null);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "Could not work this out. Try again.");
      }
    }, 250);
    return () => clearTimeout(t);
  }, [amount, sponsorType, sponsorState, orgType, orgState, orgGst, audit, meta]);

  const individualLike = ["individual", "huf", "proprietorship"].includes(sponsorType);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <form className="grid content-start gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()} aria-label="Tax calculator inputs">
        <Field label="Sponsorship fee (₹)" htmlFor="calc-amount" className="sm:col-span-2" error={error && !result ? error : null}>
          <Input id="calc-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
        </Field>
        <Field label="Sponsor is a" htmlFor="calc-st">
          <Select id="calc-st" value={sponsorType} onChange={(e) => setSponsorType(e.target.value)}>
            {meta && Object.entries(meta.entity_types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Sponsor's state" htmlFor="calc-ss">
          <Select id="calc-ss" value={sponsorState} onChange={(e) => setSponsorState(e.target.value)}>
            {meta && Object.entries(meta.states).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Organiser is a" htmlFor="calc-ot">
          <Select id="calc-ot" value={orgType} onChange={(e) => setOrgType(e.target.value)}>
            {meta && Object.entries(meta.entity_types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Organiser's state" htmlFor="calc-os">
          <Select id="calc-os" value={orgState} onChange={(e) => setOrgState(e.target.value)}>
            {meta && Object.entries(meta.states).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <div className="space-y-3 sm:col-span-2">
          <Checkbox label="Organiser has a GST registration" checked={orgGst} onChange={setOrgGst} />
          {individualLike && <Checkbox label="Sponsor's accounts are under tax audit" checked={audit} onChange={setAudit} />}
        </div>
      </form>
      <div aria-live="polite">{result ? <DealSlip tax={result} /> : <div className="slip hatch grid min-h-64 place-items-center p-6 text-ink-3">Working it out…</div>}</div>
    </div>
  );
}
