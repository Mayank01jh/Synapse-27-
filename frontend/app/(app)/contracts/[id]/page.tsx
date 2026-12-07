"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import useSWR from "swr";
import { ArrowLeft, Download } from "lucide-react";
import { ContractForm } from "@/components/contract-form";
import { PayModal, RcmModal, ReasonModal, ReviewModal, SignModal, StampModal, TdsModal, type CheckoutResult } from "@/components/contract-modals";
import { DealSlip } from "@/components/deal-slip";
import { Badge, Button, DefinitionList, ErrorState, Modal, Notice, Panel, Spinner } from "@/components/ui";
import { apiUrl, post, put } from "@/lib/api";
import { useAuth, useMeta } from "@/lib/auth";
import { CONTRACT_STATUS, INSTALLMENT_STATUS, errMessage, fmtDate, fmtDateTime, inr } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Contract, Installment, Invoice, Payment } from "@/lib/types";

interface Clause { heading: string; paras?: string[]; bullets?: string[] }

/** Clause text arrives with a little ReportLab markup. Render it as plain React, never as HTML. */
function plain(s: string): ReactNode {
  const unescape = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  return s.split(/(<b>.*?<\/b>)/g).map((part, i) =>
    part.startsWith("<b>") ? <strong key={i}>{unescape(part.slice(3, -4).replace(/<[^>]+>/g, ""))}</strong> : <Fragment key={i}>{unescape(part.replace(/<[^>]+>/g, ""))}</Fragment>,
  );
}

type Modal_ = null | "sign" | "revise" | "decline" | "dispute" | "cancel" | "delivery" | "stamp" | "review" | "pay" | "tds" | "rcm" | "reject";

export default function ContractPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const meta = useMeta();
  const toast = useToast();
  const { data: c, error, mutate } = useSWR<Contract>(`/contracts/${id}`);
  const pays = useSWR<{ payments: Payment[]; invoices: Invoice[] }>(c && c.status !== "pending_review" ? `/contracts/${id}/payments` : null);
  const clauses = useSWR<{ clauses: Clause[] }>(`/contracts/${id}/text`);
  const [modal, setModal] = useState<Modal_>(null);
  const [checkout, setCheckout] = useState<CheckoutResult | null>(null);
  const [target, setTarget] = useState<Payment | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);

  if (error) return <ErrorState message="This contract is not available to you." />;
  if (!c || !user) return <Spinner />;

  const sponsor = c.my_role === "sponsor";
  const organizer = c.my_role === "organizer";
  const party = organizer ? c.parties.organizer : c.parties.sponsor;
  const other = organizer ? c.parties.sponsor : c.parties.organizer;
  const s = CONTRACT_STATUS[c.status];
  const iAgreed = c.agreed_by.includes(user.id);
  const iSigned = !!c.signatures[c.my_role as "sponsor" | "organizer"];
  const refresh = async () => { await mutate(); await pays.mutate(); };
  const payFor = (i: Installment) => pays.data?.payments.find((p) => p.installment_id === i.id);
  const invFor = (p: Payment) => pays.data?.invoices.find((v) => v.id === p.invoice_id);

  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key);
    try {
      const r = await fn();
      if (r && typeof r === "object" && "number" in r) await mutate(r as Contract, { revalidate: false });
      else await mutate();
      await pays.mutate();
      if (ok) toast.ok(ok);
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setBusy(null);
    }
  }
  async function startPay(i: Installment) {
    setBusy("pay" + i.id);
    try {
      setCheckout(await post<CheckoutResult>(`/contracts/${id}/installments/${i.id}/checkout`));
      setModal("pay");
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const hasHeld = c.installments.some((i) => i.status === "held");
  const disputeOpen = c.escrow.dispute?.status === "open";
  const live = ["executed", "completed"].includes(c.status);

  return (
    <>
      <Link href="/contracts" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink"><ArrowLeft size={16} aria-hidden /> All contracts</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-ink-3">{c.number} · revision {c.revision}</p>
          <h1 className="display text-3xl font-extrabold leading-tight">{c.terms.title || c.terms.event_title}</h1>
          <p className="mt-1 text-ink-2">{sponsor ? "You sponsor" : "Sponsor:"} <strong>{c.parties.sponsor.name}</strong> · {organizer ? "you organise" : "Organiser:"} <strong>{c.parties.organizer.name}</strong></p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge tone={s?.tone}>{s?.label ?? c.status}</Badge>
          <p className="display num text-2xl font-bold">{inr(c.terms.amount_paise, { short: true })}</p>
        </div>
      </div>

      {/* what to do now */}
      <div className="mb-6 space-y-3">
        {c.status === "pending_review" && (
          <Notice tone="warn" title={iAgreed ? "Waiting for the other side" : "Review these terms"}>
            {iAgreed ? `${other.name} still needs to agree. You can still change the terms; that restarts the review.` : "Read the terms and the full contract text below. Agree to move to signing, or change the terms and send it back."}
            <div className="mt-3 flex flex-wrap gap-2">
              {!iAgreed && <Button loading={busy === "agree"} onClick={() => run("agree", () => post(`/contracts/${id}/agree`), "You agreed to the terms")}>Agree to these terms</Button>}
              <Button variant="secondary" onClick={() => setModal("revise")}>Change terms</Button>
              <Button variant="ghost" onClick={() => setModal("decline")}>Decline</Button>
            </div>
          </Notice>
        )}
        {["ready_to_sign", "partially_signed"].includes(c.status) && (
          <Notice tone={iSigned ? "info" : "warn"} title={iSigned ? "You have signed. Waiting for the other side" : "Both sides agreed. Time to sign"}>
            {iSigned ? `${other.name} still needs to sign. Payments open when both have signed.` : `Signing needs a code we email you and the typed name of the authorised signatory, ${party.signatory_name}.`}
            <div className="mt-3 flex flex-wrap gap-2">
              {!iSigned && c.my_role !== "admin" && <Button onClick={() => setModal("sign")}>Sign the contract</Button>}
              {!iSigned && <Button variant="ghost" onClick={() => setModal("decline")}>Decline</Button>}
            </div>
          </Notice>
        )}
        {c.status === "executed" && !c.stamp && c.terms.stamp_borne_by !== "none" && c.my_role !== "admin" && (
          <Notice tone="info" title="Stamp duty">Most states need this agreement on stamp paper to be admissible in court. {c.terms.stamp_borne_by === c.my_role ? "You agreed to bear it." : "The other side agreed to bear it."} Record the e-stamp certificate once it is bought.
            <div className="mt-3"><Button variant="secondary" onClick={() => setModal("stamp")}>Record stamp certificate</Button></div>
          </Notice>
        )}
        {c.cancellation?.status === "requested" && (
          <Notice tone="warn" title="Cancellation requested">
            The {c.cancellation.requested_by_role} asked to cancel: “{c.cancellation.reason}”. Under the agreed policy a refund of about {c.cancellation.suggested_refund_percent}% of unreleased money applies.
            {c.cancellation.requested_by !== user.id && c.my_role !== "admin" && (
              <div className="mt-3 flex gap-2">
                <Button loading={busy === "ca"} onClick={() => run("ca", () => post(`/contracts/${id}/cancel/accept`), "Contract cancelled")}>Accept cancellation</Button>
                <Button variant="secondary" loading={busy === "cd"} onClick={() => run("cd", () => post(`/contracts/${id}/cancel/decline`), "Cancellation declined")}>Decline</Button>
              </div>
            )}
          </Notice>
        )}
        {disputeOpen && <Notice tone="bad" title="Payment dispute open">“{c.escrow.dispute?.reason}”. The platform team is reviewing and will contact both of you.</Notice>}
        {c.escrow.delivery && <Notice tone="good" title="Organiser reported delivery">“{c.escrow.delivery.note}” ({fmtDateTime(c.escrow.delivery.submitted_at)}).{sponsor && hasHeld && !disputeOpen ? " If you are satisfied, release the held money." : ""}</Notice>}
        {c.status === "completed" && !c.reviewed_by_me && c.my_role !== "admin" && <Notice tone="good" title="This deal is complete"><Button className="mt-2" variant="secondary" onClick={() => setModal("review")}>Leave a review</Button></Notice>}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Panel title="Terms">
            <DefinitionList rows={[
              ["Event", c.terms.event_title],
              ...(c.terms.event_start ? [["When", `${fmtDate(c.terms.event_start)}${c.terms.event_end && c.terms.event_end !== c.terms.event_start ? " to " + fmtDate(c.terms.event_end) : ""}`] as [string, string]] : []),
              ...(c.terms.venue ? [["Venue", c.terms.venue] as [string, string]] : []),
              ["Cancellation", meta?.cancellation_policies[c.terms.cancellation_policy] ?? c.terms.cancellation_policy],
              ["Stamp duty", c.terms.stamp_borne_by === "none" ? "Not applicable" : `Borne by the ${c.terms.stamp_borne_by}`],
              ["Courts of", c.terms.jurisdiction_city],
            ]} />
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div><h3 className="mb-2 font-bold">Sponsor receives</h3><ul className="list-disc space-y-1 pl-5 text-[15px]">{c.terms.sponsor_benefits.map((b, i) => <li key={i}>{b}</li>)}</ul></div>
              <div><h3 className="mb-2 font-bold">Organiser delivers</h3><ul className="list-disc space-y-1 pl-5 text-[15px]">{c.terms.organizer_deliverables.map((b, i) => <li key={i}>{b}</li>)}</ul></div>
            </div>
            {c.terms.special_terms && <p className="mt-4 whitespace-pre-line text-[15px] text-ink-2"><strong>Special terms:</strong> {c.terms.special_terms}</p>}
          </Panel>

          <Panel title="Payments" flush>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-[15px]">
                <thead className="border-b border-line text-sm text-ink-3"><tr><th className="px-5 py-2.5 font-semibold">Installment</th><th className="px-3 py-2.5 font-semibold">Due</th><th className="px-3 py-2.5 text-right font-semibold">Fee</th><th className="px-3 py-2.5 font-semibold">Status</th><th className="px-5 py-2.5" /></tr></thead>
                <tbody className="divide-y divide-line-2">
                  {c.installments.map((i) => {
                    const st = INSTALLMENT_STATUS[i.status];
                    const p = payFor(i);
                    const inv = p ? invFor(p) : undefined;
                    const tdsDone = !!p?.tds_deposit;
                    return (
                      <tr key={i.id} className="align-top">
                        <td className="px-5 py-3"><p className="font-semibold">{i.label}</p><p className="text-sm text-ink-3">{i.percent}%</p></td>
                        <td className="px-3 py-3 text-sm">{i.due_date ? fmtDate(i.due_date) : "On signing"}</td>
                        <td className="num px-3 py-3 text-right">{inr(i.base_amount_paise, { short: true })}</td>
                        <td className="px-3 py-3"><Badge tone={st?.tone}>{st?.label}</Badge>{p?.offline && <p className="mt-1 text-xs text-ink-3">UTR {p.offline.utr}</p>}{p?.reject_reason && <p className="mt-1 text-xs text-vermilion">Rejected: {p.reject_reason}</p>}</td>
                        <td className="space-y-1.5 px-5 py-3 text-right">
                          {sponsor && c.status === "executed" && ["scheduled", "invoiced"].includes(i.status) && <Button size="sm" loading={busy === "pay" + i.id} onClick={() => startPay(i)}>Pay</Button>}
                          {organizer && i.status === "awaiting_confirmation" && p && (
                            <div className="flex justify-end gap-1.5">
                              <Button size="sm" loading={busy === "oc" + p.id} onClick={() => run("oc" + p.id, () => post(`/payments/${p.id}/offline-confirm`), "Payment confirmed")}>Money received</Button>
                              <Button size="sm" variant="secondary" onClick={() => { setTarget(p); setModal("reject"); }}>Not received</Button>
                            </div>
                          )}
                          {inv && <a href={apiUrl(`/invoices/${inv.id}/pdf`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold underline"><Download size={13} aria-hidden /> Invoice {inv.number}</a>}
                          {sponsor && p && inv?.tax.tds.applies && !tdsDone && ["held", "released", "settled", "awaiting_confirmation"].includes(i.status) && <button className="block w-full text-right text-sm font-semibold underline" onClick={() => { setTarget(p); setModal("tds"); }}>Record TDS deposit</button>}
                          {sponsor && p && inv?.tax.gst.mode === "rcm" && !p.rcm_gst && ["held", "released", "settled", "awaiting_confirmation"].includes(i.status) && <button className="block w-full text-right text-sm font-semibold underline" onClick={() => { setTarget(p); setModal("rcm"); }}>Record GST paid</button>}
                          {tdsDone && <p className="text-xs text-teal">TDS challan {p!.tds_deposit!.bsr_code}/{p!.tds_deposit!.challan_serial}{p!.tds_deposit!.matches_expected ? "" : " (differs from expected)"}</p>}
                          {p?.rcm_gst && <p className="text-xs text-teal">GST ref {p.rcm_gst.reference}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {live && (
              <div className="flex flex-wrap gap-2 border-t border-line p-4">
                {organizer && c.status === "executed" && <Button variant="secondary" onClick={() => setModal("delivery")}>Report delivery</Button>}
                {sponsor && hasHeld && !disputeOpen && (
                  <>
                    <Button loading={busy === "rel"} onClick={() => confirm("Release the held money to the organiser? This cannot be undone.") && run("rel", () => post(`/contracts/${id}/release`), "Money released")}>Release held money</Button>
                    <Button variant="secondary" onClick={() => setModal("dispute")}>Raise a dispute</Button>
                  </>
                )}
                {c.status === "executed" && c.my_role !== "admin" && !c.cancellation && <Button variant="ghost" onClick={() => setModal("cancel")}>Request cancellation</Button>}
              </div>
            )}
            {live && hasHeld && <p className="border-t border-line-2 px-5 py-3 text-sm text-ink-3">Held money is released when the sponsor confirms delivery, or automatically after the event if no dispute is raised.</p>}
          </Panel>

          <Panel title="Signatures">
            <div className="grid gap-4 sm:grid-cols-2">
              {(["sponsor", "organizer"] as const).map((r) => {
                const sig = c.signatures[r];
                const pt = c.parties[r];
                return (
                  <div key={r} className="rounded-md border border-line p-4">
                    <p className="text-sm font-semibold text-ink-3">{r === "sponsor" ? "Sponsor" : "Organiser"}</p>
                    <p className="font-bold">{pt.name}</p>
                    {sig ? (<><p className="display mt-2 text-xl italic">{sig.signatory_name}</p><p className="text-sm text-ink-2">{sig.designation}</p><p className="text-xs text-ink-3">Signed {fmtDateTime(sig.signed_at)} by email OTP{sig.ip ? ` from ${sig.ip}` : ""}</p></>) : <p className="mt-2 text-sm text-ink-3">Not signed yet. Signatory: {pt.signatory_name}</p>}
                  </div>
                );
              })}
            </div>
            {c.content_hash && <p className="mt-3 break-all text-xs text-ink-3">Content fingerprint (SHA-256): {c.content_hash}</p>}
            {c.stamp && <p className="mt-2 text-sm text-ink-2">Stamp certificate {c.stamp.certificate_no}, {c.stamp.state}, {inr(c.stamp.amount_paise, { short: true })}</p>}
          </Panel>

          <Panel title="Full contract text" action={<button className="text-sm font-semibold underline" onClick={() => setShowText(!showText)}>{showText ? "Hide" : "Read"}</button>}>
            {showText ? (
              !clauses.data ? <Spinner /> : (
                <ol className="space-y-5 text-[15px] leading-relaxed">
                  {clauses.data.clauses.map((cl, i) => (
                    <li key={i}>
                      <h3 className="font-bold">{i + 1}. {cl.heading}</h3>
                      {cl.paras?.map((p, j) => <p key={j} className="mt-1.5">{plain(p)}</p>)}
                      {cl.bullets && <ul className="mt-1.5 list-disc space-y-1 pl-5">{cl.bullets.map((b, j) => <li key={j}>{plain(b)}</li>)}</ul>}
                    </li>
                  ))}
                </ol>
              )
            ) : <p className="text-[15px] text-ink-2">The binding text both sides agree to, including tax, payment, cancellation and dispute clauses.</p>}
          </Panel>

          <Panel title="History">
            <ol className="space-y-2 text-[15px]">
              {[...c.history].reverse().map((h, i) => <li key={i} className="flex gap-3"><span className="w-36 shrink-0 text-sm text-ink-3">{fmtDateTime(h.at)}</span><span>{h.note}</span></li>)}
            </ol>
          </Panel>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          <DealSlip tax={c.tax} title="Whole contract: who pays what" />
          <Panel title="Documents">
            <ul className="space-y-2 text-[15px]">
              <li><a className="inline-flex items-center gap-2 font-semibold underline" href={apiUrl(`/contracts/${id}/pdf`)} target="_blank" rel="noreferrer"><Download size={15} aria-hidden /> {c.status === "executed" || c.status === "completed" ? "Signed contract (PDF)" : "Draft contract (PDF)"}</a></li>
              {c.pdf_sha256 && <li className="break-all text-xs text-ink-3">SHA-256 {c.pdf_sha256}</li>}
              <li><Link href={`/messages/${c.connection_id}`} className="font-semibold underline">Open the conversation</Link></li>
            </ul>
          </Panel>
        </aside>
      </div>

      {/* modals */}
      <Modal open={modal === "revise"} onClose={() => setModal(null)} title="Change the terms" wide>
        <ContractForm connectionId={c.connection_id} organizerId={c.organizer_id} contract={c} submitLabel="Send revised terms" onSubmit={async (body) => { const r = await put<Contract>(`/contracts/${id}`, body); await mutate(r, { revalidate: false }); setModal(null); toast.ok("Revised terms sent"); }} />
      </Modal>
      <SignModal open={modal === "sign"} onClose={() => setModal(null)} contract={c} expectedName={party.signatory_name} onDone={async (r) => { await mutate(r, { revalidate: false }); await pays.mutate(); toast.ok(r.status === "executed" ? "Both signed. The contract is in force" : "Signed"); }} />
      <StampModal open={modal === "stamp"} onClose={() => setModal(null)} contract={c} onDone={(r) => void mutate(r, { revalidate: false })} />
      <PayModal open={modal === "pay"} onClose={() => setModal(null)} checkout={checkout} contract={c} onDone={() => { void refresh(); toast.ok("Payment recorded"); }} />
      {target && <TdsModal open={modal === "tds"} onClose={() => setModal(null)} payment={target} expectedPaise={invFor(target)?.tax.tds.amount ?? 0} onDone={() => { void refresh(); toast.ok("TDS recorded"); }} />}
      {target && <RcmModal open={modal === "rcm"} onClose={() => setModal(null)} payment={target} onDone={() => { void refresh(); toast.ok("GST payment recorded"); }} />}
      <ReviewModal open={modal === "review"} onClose={() => setModal(null)} contract={c} onDone={() => { void mutate(); toast.ok("Thanks for your review"); }} />
      <ReasonModal open={modal === "decline"} onClose={() => setModal(null)} title="Decline this contract" label="Why are you declining?" hint="The other side sees this." submit="Decline contract" danger onSubmit={async (reason) => { await post(`/contracts/${id}/decline`, { reason }); await mutate(); }} />
      <ReasonModal open={modal === "dispute"} onClose={() => setModal(null)} title="Raise a payment dispute" label="What was not delivered?" hint="Be specific. Held money stays frozen until our team resolves this." submit="Raise dispute" danger onSubmit={async (reason) => { await post(`/contracts/${id}/dispute`, { reason }); await mutate(); toast.ok("Dispute raised"); }} />
      <ReasonModal open={modal === "cancel"} onClose={() => setModal(null)} title="Request cancellation" label="Reason" hint="The other side must agree. A suggested refund follows the cancellation policy in your contract." submit="Request cancellation" danger onSubmit={async (reason) => { await post(`/contracts/${id}/cancel`, { reason }); await mutate(); toast.ok("Request sent"); }} />
      <ReasonModal open={modal === "delivery"} onClose={() => setModal(null)} title="Report delivery" label="What was delivered?" hint="Summarise what you delivered against the contract. The sponsor reviews this before releasing money." min={10} submit="Submit" onSubmit={async (note) => { await post(`/contracts/${id}/delivery`, { note }); await mutate(); toast.ok("Delivery reported"); }} />
      <ReasonModal open={modal === "reject"} onClose={() => setModal(null)} title="Payment not received" label="What did you find?" hint="For example: no credit of this amount against that UTR." submit="Reject payment" danger min={3} onSubmit={async (reason) => { if (target) await post(`/payments/${target.id}/offline-reject`, { reason }); await refresh(); }} />
    </>
  );
}
