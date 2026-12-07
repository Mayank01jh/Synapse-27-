"use client";

import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";
import { CircleCheck, FileText } from "lucide-react";
import { Badge, Button, Checkbox, ChipSelect, ErrorState, Field, Input, Notice, PageHeader, Panel, Select, Spinner, Textarea, Verified } from "@/components/ui";
import { ApiError, api, apiUrl, fileUrl, put, post, upload } from "@/lib/api";
import { useAuth, useMeta } from "@/lib/auth";
import { errMessage, paiseToRupees, rupeesToPaise } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Profile } from "@/lib/types";

const DOC_KINDS: Record<string, string> = {
  pan_card: "PAN card of the organisation",
  gst_certificate: "GST registration certificate",
  registration_certificate: "Registration certificate (company, society, trust or college)",
  authority_letter: "Letter authorising the signatory",
  other: "Other supporting document",
};

interface FormState {
  display_name: string; brand_name: string; entity_type: string; tagline: string; about: string; website: string;
  city: string; state: string; address: string; pan: string; gstin: string; signatory_name: string; signatory_designation: string;
  instagram: string; linkedin: string; listed_in_directory: boolean; logo_upload_id: string | null;
  sectors: string[]; interests: string[]; budget_min: string; budget_max: string; show_budget: boolean; tax_audit_applicable: boolean;
  organizer_kind: string; track_record: string; audience_reach: string;
  bank_account_name: string; bank_account_number: string; bank_ifsc: string; bank_name: string;
  tds_cert: string; tds_rate: string; tds_valid: string;
}

const blank: FormState = {
  display_name: "", brand_name: "", entity_type: "", tagline: "", about: "", website: "", city: "", state: "", address: "", pan: "", gstin: "",
  signatory_name: "", signatory_designation: "", instagram: "", linkedin: "", listed_in_directory: true, logo_upload_id: null,
  sectors: [], interests: [], budget_min: "", budget_max: "", show_budget: false, tax_audit_applicable: false,
  organizer_kind: "", track_record: "", audience_reach: "", bank_account_name: "", bank_account_number: "", bank_ifsc: "", bank_name: "",
  tds_cert: "", tds_rate: "", tds_valid: "",
};

function fromProfile(p: Profile): FormState {
  return {
    ...blank,
    display_name: p.display_name ?? "", brand_name: p.brand_name ?? "", entity_type: p.entity_type ?? "", tagline: p.tagline ?? "", about: p.about ?? "",
    website: p.website ?? "", city: p.city ?? "", state: p.state ?? "", address: p.address ?? "", gstin: p.gstin ?? "",
    signatory_name: p.signatory_name ?? "", signatory_designation: p.signatory_designation ?? "", instagram: p.instagram ?? "", linkedin: p.linkedin ?? "",
    listed_in_directory: p.listed_in_directory, logo_upload_id: p.logo_upload_id ?? null, sectors: p.sectors ?? [], interests: p.interests ?? [],
    budget_min: paiseToRupees(p.budget_min_paise), budget_max: paiseToRupees(p.budget_max_paise), show_budget: p.show_budget, tax_audit_applicable: p.tax_audit_applicable,
    organizer_kind: p.organizer_kind ?? "", track_record: p.track_record ?? "", audience_reach: p.audience_reach ? String(p.audience_reach) : "",
    tds_cert: p.lower_tds?.certificate_no ?? "", tds_rate: p.lower_tds ? String(p.lower_tds.rate_percent) : "", tds_valid: p.lower_tds?.valid_till ?? "",
  };
}

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const meta = useMeta();
  const toast = useToast();
  const { data, error, mutate } = useSWR<Profile>("/profile/me");
  const [f, setF] = useState<FormState>(blank);
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [docKind, setDocKind] = useState("pan_card");
  const [docs, setDocs] = useState<{ id: string; kind: string; filename: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (data && !loaded) {
      setF(fromProfile(data));
      setLoaded(true);
    }
  }, [data, loaded]);

  if (!user || !meta) return <Spinner />;
  if (error) return <ErrorState message="Your profile could not load." retry={() => mutate()} />;
  if (!data) return <Spinner />;

  const isOrg = user.role === "organizer";
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const text = (k: keyof FormState) => ({ value: f[k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as never) });
  const err = (k: string) => errors[k] ?? null;
  const v = data.verification;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const body: Record<string, unknown> = {
      display_name: f.display_name, brand_name: f.brand_name || null, entity_type: f.entity_type, tagline: f.tagline || null, about: f.about || null,
      website: f.website || null, city: f.city, state: f.state, address: f.address, pan: f.pan, gstin: f.gstin || null,
      signatory_name: f.signatory_name, signatory_designation: f.signatory_designation, instagram: f.instagram || null, linkedin: f.linkedin || null,
      listed_in_directory: f.listed_in_directory, logo_upload_id: f.logo_upload_id,
      interests: f.interests,
    };
    if (isOrg) {
      Object.assign(body, { organizer_kind: f.organizer_kind || null, track_record: f.track_record || null, audience_reach: f.audience_reach ? Number(f.audience_reach) : null });
      if (f.bank_account_number) Object.assign(body, { bank: { account_name: f.bank_account_name, account_number: f.bank_account_number, ifsc: f.bank_ifsc, bank_name: f.bank_name } });
      if (f.tds_cert && f.tds_rate !== "" && f.tds_valid) Object.assign(body, { lower_tds: { certificate_no: f.tds_cert, rate_percent: Number(f.tds_rate), valid_till: f.tds_valid } });
    } else {
      Object.assign(body, {
        sectors: f.sectors, show_budget: f.show_budget, tax_audit_applicable: f.tax_audit_applicable,
        budget_min_paise: f.budget_min ? rupeesToPaise(f.budget_min) : null, budget_max_paise: f.budget_max ? rupeesToPaise(f.budget_max) : null,
      });
    }
    try {
      const saved = await put<Profile>("/profile/me", body);
      await mutate(saved, { revalidate: false });
      await refresh();
      setF((s) => ({ ...s, pan: "", bank_account_number: "" }));
      toast.ok("Profile saved");
    } catch (e2) {
      if (e2 instanceof ApiError && Array.isArray(e2.details)) {
        const map: Record<string, string> = {};
        for (const d of e2.details as { field: string; message: string }[]) map[d.field] = d.message;
        setErrors(map);
        toast.error("Some details need fixing. Check the fields marked in red.");
      } else toast.error(errMessage(e2));
    } finally {
      setBusy(false);
    }
  }

  async function addDoc(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const up = await upload(file, { kind: "verification_doc", doc_kind: docKind });
      setDocs((d) => [...d, { id: up.id, kind: docKind, filename: up.filename }]);
    } catch (e2) {
      toast.error(errMessage(e2));
    } finally {
      setUploading(false);
    }
  }

  async function submitVerification() {
    setSubmitting(true);
    try {
      await post("/profile/me/verification", { document_ids: docs.map((d) => d.id) });
      setDocs([]);
      await mutate();
      await refresh();
      toast.ok("Sent for review");
    } catch (e2) {
      toast.error(errMessage(e2));
    } finally {
      setSubmitting(false);
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    try {
      const up = await upload(file, { kind: "logo" });
      set("logo_upload_id", up.id);
    } catch (e2) {
      toast.error(errMessage(e2));
    }
  }

  return (
    <>
      <PageHeader title="Profile and verification" subtitle="These are the legal details that go on contracts and invoices. Enter them exactly as they appear on your PAN and GST registration." />

      <Panel
        title="Verification"
        className="mb-6"
        action={v.status === "verified" ? <Verified /> : <Badge tone={v.status === "pending" ? "wait" : v.status === "rejected" ? "bad" : "neutral"}>{{ unverified: "Not submitted", pending: "In review", rejected: "Needs changes", verified: "Verified" }[v.status]}</Badge>}
      >
        {v.status === "verified" && <Notice tone="good" title="You are verified">You can sign contracts, receive and make payments. If you change your legal name, entity type, PAN or GSTIN you will need to be verified again.</Notice>}
        {v.status === "pending" && <Notice tone="warn" title="Your documents are with our team">We usually finish within 1 to 2 working days. You will get an email.</Notice>}
        {v.status === "rejected" && <Notice tone="bad" title="Changes needed">{v.reason}</Notice>}
        {v.reason && v.status === "unverified" && <Notice tone="warn">{v.reason}</Notice>}

        {(v.status === "unverified" || v.status === "rejected") && (
          <div className="mt-4 space-y-4">
            {!data.complete && <Notice tone="warn">Complete and save the profile below first. Missing: {data.missing.join(", ")}.</Notice>}
            <p className="text-[15px] text-ink-2">Upload clear PDF, PNG, JPG or WebP files, up to 5 MB each. A PAN card is required. Add the GST certificate if you entered a GSTIN.</p>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Document type" htmlFor="doc-kind" className="min-w-64 flex-1">
                <Select id="doc-kind" value={docKind} onChange={(e) => setDocKind(e.target.value)}>
                  {Object.entries(DOC_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Field>
              <label className="inline-flex h-10 cursor-pointer items-center rounded-md border border-line bg-surface px-4 text-[15px] font-semibold hover:border-ink focus-within:ring-2 focus-within:ring-marigold">
                {uploading ? "Uploading…" : "Choose file"}
                <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" disabled={uploading} onChange={(e) => { void addDoc(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            </div>
            {docs.length > 0 && (
              <ul className="divide-y divide-line-2 rounded-md border border-line">
                {docs.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-[15px]">
                    <FileText size={16} aria-hidden /> <span className="min-w-0 flex-1 truncate">{d.filename}</span>
                    <span className="text-sm text-ink-3">{DOC_KINDS[d.kind]}</span>
                    <button className="text-sm font-semibold text-vermilion" onClick={() => setDocs(docs.filter((x) => x.id !== d.id))}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <Button onClick={submitVerification} loading={submitting} disabled={!docs.length || !data.complete}>Send for verification</Button>
          </div>
        )}
        {v.documents.length > 0 && (
          <p className="mt-4 text-sm text-ink-3">Submitted: {v.documents.map((d) => DOC_KINDS[d.kind] ?? d.kind).join(", ")}</p>
        )}
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {Object.entries(v.checks ?? {}).map(([k, ok]) => (
            <span key={k} className={`inline-flex items-center gap-1 ${ok ? "text-teal" : "text-vermilion"}`}>
              <CircleCheck size={15} aria-hidden /> {({ pan_format: "PAN format", pan_matches_entity_type: "PAN matches entity type", gstin_valid: "GSTIN valid", gstin_matches_pan: "GSTIN matches PAN" } as Record<string, string>)[k] ?? k}{ok ? "" : ": check this"}
            </span>
          ))}
        </div>
      </Panel>

      <form onSubmit={save} className="space-y-6">
        <Panel title="Organisation">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Legal name" htmlFor="dn" hint="As on PAN. This name signs contracts and issues invoices." error={err("display_name")} className="sm:col-span-2">
              <Input id="dn" required {...text("display_name")} />
            </Field>
            <Field label="Brand or short name" htmlFor="bn" hint="Optional. Shown in listings."><Input id="bn" {...text("brand_name")} /></Field>
            <Field label="Type of entity" htmlFor="et" error={err("entity_type")}>
              <Select id="et" required {...text("entity_type")}>
                <option value="">Choose</option>
                {Object.entries(meta.entity_types).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            {isOrg && (
              <Field label="What kind of organiser" htmlFor="ok" error={err("organizer_kind")}>
                <Select id="ok" {...text("organizer_kind")}>
                  <option value="">Choose</option>
                  {Object.entries(meta.organizer_kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Field>
            )}
            <Field label="One-line description" htmlFor="tg" className="sm:col-span-2"><Input id="tg" maxLength={140} {...text("tagline")} /></Field>
            <Field label="About" htmlFor="ab" className="sm:col-span-2"><Textarea id="ab" maxLength={2000} rows={4} {...text("about")} /></Field>
            <Field label="Logo" htmlFor="logo" hint="PNG, JPG or WebP, up to 5 MB.">
              <div className="flex items-center gap-3">
                {f.logo_upload_id && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(f.logo_upload_id)} alt="Current logo" className="size-12 rounded border border-line object-contain" />
                )}
                <input id="logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void uploadLogo(e.target.files?.[0])} className="text-sm" />
              </div>
            </Field>
            <Field label="Website" htmlFor="web" error={err("website")}><Input id="web" type="url" placeholder="https://" {...text("website")} /></Field>
            <Field label="Instagram" htmlFor="ig"><Input id="ig" {...text("instagram")} /></Field>
            <Field label="LinkedIn page" htmlFor="li" error={err("linkedin")}><Input id="li" type="url" placeholder="https://" {...text("linkedin")} /></Field>
          </div>
        </Panel>

        <Panel title="Tax and legal details">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="PAN of the entity" htmlFor="pan" error={err("pan")} hint={data.pan_masked ? `On file: ${data.pan_masked}. Enter it again to save changes.` : "10 characters, for example ABCDE1234F."}>
              <Input id="pan" required maxLength={10} autoCapitalize="characters" value={f.pan} onChange={(e) => set("pan", e.target.value.toUpperCase())} className="num uppercase tracking-wider" />
            </Field>
            <Field label="GSTIN" htmlFor="gst" error={err("gstin")} hint="Leave empty if you are not registered for GST.">
              <Input id="gst" maxLength={15} value={f.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase())} className="num uppercase tracking-wider" />
            </Field>
            <Field label="Registered address" htmlFor="addr" error={err("address")} className="sm:col-span-2"><Textarea id="addr" required rows={2} {...text("address")} /></Field>
            <Field label="City" htmlFor="city" error={err("city")}><Input id="city" required {...text("city")} /></Field>
            <Field label="State" htmlFor="state" error={err("state")} hint="Must match your GSTIN's state if you have one.">
              <Select id="state" required {...text("state")}>
                <option value="">Choose</option>
                {Object.entries(meta.states).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Authorised signatory" htmlFor="sn" hint="The person who signs contracts for you. They must type this exact name to sign." error={err("signatory_name")}><Input id="sn" required {...text("signatory_name")} /></Field>
            <Field label="Signatory's designation" htmlFor="sd" error={err("signatory_designation")}><Input id="sd" required {...text("signatory_designation")} /></Field>
            {!isOrg && ["individual", "huf", "proprietorship"].includes(f.entity_type) && (
              <div className="sm:col-span-2">
                <Checkbox checked={f.tax_audit_applicable} onChange={(v2) => set("tax_audit_applicable", v2)} label="My accounts are subject to tax audit" hint="Individuals, HUFs and proprietors deduct TDS on sponsorship payments only in this case." />
              </div>
            )}
          </div>
        </Panel>

        {isOrg ? (
          <>
            <Panel title="Bank account for payouts">
              {data.bank_masked && <Notice tone="good">Saved: {data.bank_masked.account_name}, {data.bank_masked.bank_name}, account {data.bank_masked.account_number}, IFSC {data.bank_masked.ifsc}. Fill the fields below only to replace it.</Notice>}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Account holder name" htmlFor="ban" hint="Should match your legal name." error={err("bank.account_name")}><Input id="ban" {...text("bank_account_name")} /></Field>
                <Field label="Bank name" htmlFor="bnk" error={err("bank.bank_name")}><Input id="bnk" {...text("bank_name")} /></Field>
                <Field label="Account number" htmlFor="acc" error={err("bank.account_number")}><Input id="acc" inputMode="numeric" autoComplete="off" value={f.bank_account_number} onChange={(e) => set("bank_account_number", e.target.value.replace(/\D/g, ""))} /></Field>
                <Field label="IFSC" htmlFor="ifsc" error={err("bank.ifsc")}><Input id="ifsc" maxLength={11} value={f.bank_ifsc} onChange={(e) => set("bank_ifsc", e.target.value.toUpperCase())} className="uppercase" /></Field>
              </div>
            </Panel>
            <Panel title="Audience and track record">
              <div className="grid gap-4">
                <Field label="Typical audience reach" htmlFor="reach" hint="People reached across your events and channels in a year."><Input id="reach" inputMode="numeric" value={f.audience_reach} onChange={(e) => set("audience_reach", e.target.value.replace(/\D/g, ""))} /></Field>
                <Field label="Track record" htmlFor="tr" hint="Past events, sponsors served, numbers that build trust."><Textarea id="tr" rows={4} maxLength={2000} {...text("track_record")} /></Field>
                <Field label="Event interests" hint="Helps sponsors find you.">
                  <ChipSelect options={meta.event_categories} value={f.interests} onChange={(v2) => set("interests", v2)} max={8} />
                </Field>
              </div>
            </Panel>
            <Panel title="Lower TDS certificate (optional)">
              <p className="mb-3 text-[15px] text-ink-2">If the Income Tax Department gave you a lower or nil deduction certificate, add it so sponsors deduct the right amount.</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Certificate number" htmlFor="tc"><Input id="tc" {...text("tds_cert")} /></Field>
                <Field label="Rate (%)" htmlFor="tr2" hint="0 to 2" error={err("lower_tds.rate_percent")}><Input id="tr2" inputMode="decimal" {...text("tds_rate")} /></Field>
                <Field label="Valid till" htmlFor="tv" error={err("lower_tds.valid_till")}><Input id="tv" type="date" {...text("tds_valid")} /></Field>
              </div>
            </Panel>
          </>
        ) : (
          <Panel title="What you sponsor">
            <div className="grid gap-4">
              <Field label="Sectors you operate in"><ChipSelect options={meta.sponsor_sectors} value={f.sectors} onChange={(v2) => set("sectors", v2)} max={6} /></Field>
              <Field label="Event types you like to sponsor"><ChipSelect options={meta.event_categories} value={f.interests} onChange={(v2) => set("interests", v2)} max={8} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Budget per event, from (₹)" htmlFor="b1"><Input id="b1" inputMode="numeric" value={f.budget_min} onChange={(e) => set("budget_min", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
                <Field label="Budget per event, up to (₹)" htmlFor="b2" error={err("")}><Input id="b2" inputMode="numeric" value={f.budget_max} onChange={(e) => set("budget_max", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
              </div>
              <Checkbox checked={f.show_budget} onChange={(v2) => set("show_budget", v2)} label="Show my budget range to organisers" />
            </div>
          </Panel>
        )}

        <Panel title="Visibility">
          <Checkbox checked={f.listed_in_directory} onChange={(v2) => set("listed_in_directory", v2)} label={isOrg ? "List me in the directory so sponsors can find me" : "List me in the directory so organisers can find me"} />
        </Panel>

        <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <p className="text-sm text-ink-3">{data.complete ? "Your profile is complete." : `Still needed: ${data.missing.join(", ")}`}</p>
          <Button type="submit" size="lg" loading={busy}>Save profile</Button>
        </div>
      </form>
      <p className="mt-10 text-sm text-ink-3">
        Your data: <a className="font-semibold underline" href={apiUrl("/auth/me/export")}>download a copy</a> of everything we hold about you.
      </p>
    </>
  );
}
