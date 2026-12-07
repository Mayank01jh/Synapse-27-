"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, Checkbox, DefinitionList, Field, Input, Modal, Notice, Textarea } from "@/components/ui";
import { fileUrl, post, upload } from "@/lib/api";
import { errMessage, inr, rupeesToPaise } from "@/lib/format";
import type { Contract, Invoice, Payment } from "@/lib/types";

/** Small shared shell: form, inline error, cancel + submit. */
function FormShell({ onSubmit, submit, danger, children, onClose }: { onSubmit: () => Promise<void>; submit: string; danger?: boolean; children: ReactNode; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={go} className="space-y-4">
      {error && <Notice tone="bad">{error}</Notice>}
      {children}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant={danger ? "danger" : "primary"} loading={busy}>{submit}</Button></div>
    </form>
  );
}

export function ReasonModal({ open, onClose, title, label, hint, submit, danger, onSubmit, min = 5 }: {
  open: boolean; onClose: () => void; title: string; label: string; hint?: string; submit: string; danger?: boolean; min?: number; onSubmit: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <FormShell onClose={onClose} submit={submit} danger={danger} onSubmit={async () => { await onSubmit(text.trim()); setText(""); onClose(); }}>
        <Field label={label} htmlFor="reason" hint={hint}><Textarea id="reason" required minLength={min} rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </FormShell>
    </Modal>
  );
}

export function SignModal({ open, onClose, contract, expectedName, onDone }: { open: boolean; onClose: () => void; contract: Contract; expectedName: string; onDone: (c: Contract) => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [decl, setDecl] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const asked = useRef(false);

  async function sendCode() {
    setSending(true);
    setError(null);
    try {
      const r = await post<{ sent_to: string }>(`/contracts/${contract.id}/sign/request-otp`);
      setSentTo(r.sent_to);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setSending(false);
    }
  }
  useEffect(() => {
    if (open && !asked.current) { asked.current = true; void sendCode(); }
    if (!open) asked.current = false;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal open={open} onClose={onClose} title="Sign this contract" wide>
      <FormShell onClose={onClose} submit="Sign electronically" onSubmit={async () => { const c = await post<Contract>(`/contracts/${contract.id}/sign`, { code, typed_name: name, declaration: decl }); onDone(c); onClose(); }}>
        <p className="text-[15px] text-ink-2">Contract {contract.number}, {inr(contract.terms.amount_paise, { short: true })}. Your signature is recorded with the time, your IP address and a fingerprint of the exact text you agreed to, as the IT Act, 2000 allows for electronic signatures.</p>
        {error && !sentTo && <Notice tone="bad">{error}</Notice>}
        {sentTo && <Notice tone="good">We sent a 6-digit code to {sentTo}. It works for 10 minutes.</Notice>}
        <Field label="6-digit code" htmlFor="sc"><Input id="sc" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Type your full name to sign" htmlFor="sn" hint={`Authorised signatory: ${expectedName}`}><Input id="sn" required autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Checkbox checked={decl} onChange={setDecl} label="I am authorised to sign for this organisation. I have read the full contract and I agree to be legally bound by it." />
        <button type="button" onClick={sendCode} disabled={sending} className="text-sm font-semibold underline disabled:opacity-50">{sending ? "Sending…" : "Send the code again"}</button>
      </FormShell>
    </Modal>
  );
}

export function StampModal({ open, onClose, contract, onDone }: { open: boolean; onClose: () => void; contract: Contract; onDone: (c: Contract) => void }) {
  const [no, setNo] = useState("");
  const [state, setState] = useState(contract.parties.organizer.state_name);
  const [amount, setAmount] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="Record stamp duty">
      <FormShell onClose={onClose} submit="Save" onSubmit={async () => { onDone(await post<Contract>(`/contracts/${contract.id}/stamp`, { certificate_no: no, state, amount_paise: rupeesToPaise(amount || 0) })); onClose(); }}>
        <p className="text-[15px] text-ink-2">Buy the e-stamp paper from your state's authorised portal or the Stock Holding e-stamping service, then note its details here. We keep the record with the contract.</p>
        <Field label="Certificate number" htmlFor="stc"><Input id="stc" required minLength={4} value={no} onChange={(e) => setNo(e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="State" htmlFor="sts"><Input id="sts" required value={state} onChange={(e) => setState(e.target.value)} /></Field>
          <Field label="Duty paid (₹)" htmlFor="sta"><Input id="sta" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></Field>
        </div>
      </FormShell>
    </Modal>
  );
}

export interface CheckoutResult { payment: Payment; invoice: Invoice; provider: "mock" | "offline_only" | "razorpay"; provider_payload: Record<string, unknown> }

declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void } } }

function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((res) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => res(true);
    s.onerror = () => res(false);
    document.body.appendChild(s);
  });
}

export function PayModal({ open, onClose, checkout, contract, onDone }: { open: boolean; onClose: () => void; checkout: CheckoutResult | null; contract: Contract; onDone: () => void }) {
  const [utr, setUtr] = useState("");
  const [paidOn, setPaidOn] = useState(new Date().toISOString().slice(0, 10));
  const [proof, setProof] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!checkout) return null;
  const p = checkout.payment;
  const tax = checkout.invoice.tax;
  const rcm = tax.gst.mode === "rcm";
  const bank = checkout.provider_payload.bank as { account_name: string; account_number: string; ifsc: string; bank_name: string } | undefined;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone();
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function payRazorpay() {
    setBusy(true);
    setError(null);
    if (!(await loadRazorpay()) || !window.Razorpay) { setBusy(false); setError("The payment window could not load. Check your connection."); return; }
    const pl = checkout!.provider_payload as { key_id: string; order_id: string; amount: number; currency: string };
    const rz = new window.Razorpay({
      key: pl.key_id, amount: pl.amount, currency: pl.currency, order_id: pl.order_id, name: "SponsorSetu", description: `Contract ${contract.number}`,
      handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        try { await post(`/payments/${p.id}/razorpay-verify`, r); onDone(); onClose(); } catch (e) { setError(errMessage(e)); } finally { setBusy(false); }
      },
      modal: { ondismiss: () => setBusy(false) },
    });
    rz.open();
  }

  return (
    <Modal open={open} onClose={onClose} title="Pay this installment" wide>
      <div className="space-y-4">
        {error && <Notice tone="bad">{error}</Notice>}
        <DefinitionList rows={[
          ["Fee for this installment", inr(tax.amount, { short: true })],
          ...(tax.gst.mode === "forward" ? [["GST added on the invoice", inr(tax.gst.total, { short: true })] as [string, string]] : []),
          ...(rcm ? [["GST (paid by you to the government)", `${inr(tax.gst.total, { short: true })} under reverse charge. Pay it with your GST return and note the reference afterwards.`] as [string, string]] : []),
          ...(tax.tds.applies ? [["TDS you deduct from the organiser", `${inr(tax.tds.amount, { short: true })} at ${tax.tds.rate_percent}% (${tax.tds.reference}). Deposit it with the government and note the challan afterwards.`] as [string, string]] : []),
        ]} />
        {checkout.provider === "offline_only" && bank && (
          <>
            <Notice title="Pay by bank transfer (NEFT, RTGS or IMPS)">Transfer exactly the amount below to the organiser, then enter the UTR so they can confirm it.</Notice>
            <DefinitionList rows={[["Amount to transfer", inr(p.amount_paise, { short: true })], ["Account name", bank.account_name], ["Account number", bank.account_number], ["IFSC", bank.ifsc], ["Bank", bank.bank_name], ["Reference", String(checkout.provider_payload.reference)]]} />
            <FormShell onClose={onClose} submit="I have paid" onSubmit={async () => { await post(`/payments/${p.id}/offline-proof`, { utr: utr.toUpperCase(), paid_on: paidOn, proof_upload_id: proof }); onDone(); onClose(); }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="UTR / reference number" htmlFor="utr"><Input id="utr" required minLength={6} maxLength={30} pattern="[A-Za-z0-9]+" value={utr} onChange={(e) => setUtr(e.target.value)} /></Field>
                <Field label="Paid on" htmlFor="po"><Input id="po" type="date" required max={new Date().toISOString().slice(0, 10)} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
              </div>
              <Field label="Payment screenshot or receipt (optional)" htmlFor="pf">
                <input id="pf" type="file" accept="image/png,image/jpeg,application/pdf" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setProof((await upload(f, { kind: "payment_proof", contract_id: contract.id })).id); } catch (err) { setError(errMessage(err)); } }} />
                {proof && <a href={fileUrl(proof)} target="_blank" rel="noreferrer" className="text-sm underline">Uploaded</a>}
              </Field>
            </FormShell>
          </>
        )}
        {checkout.provider === "razorpay" && <Button size="lg" className="w-full" loading={busy} onClick={payRazorpay}>Pay {inr(p.amount_paise, { short: true })} securely</Button>}
        {checkout.provider === "mock" && (
          <>
            <Notice tone="warn" title="Test mode">No real money moves. This simulates a successful payment.</Notice>
            <Button size="lg" className="w-full" loading={busy} onClick={() => run(() => post(`/payments/${p.id}/mock-capture`))}>Simulate payment</Button>
          </>
        )}
      </div>
    </Modal>
  );
}

export function TdsModal({ open, onClose, payment, expectedPaise, onDone }: { open: boolean; onClose: () => void; payment: Payment; expectedPaise: number; onDone: () => void }) {
  const [bsr, setBsr] = useState("");
  const [serial, setSerial] = useState("");
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState(String(expectedPaise / 100));
  const [cert, setCert] = useState<string | null>(null);
  return (
    <Modal open={open} onClose={onClose} title="Record TDS deposit">
      <FormShell onClose={onClose} submit="Save" onSubmit={async () => { await post(`/payments/${payment.id}/tds`, { bsr_code: bsr, challan_serial: serial, deposited_on: date, amount_paise: rupeesToPaise(amount || 0), certificate_upload_id: cert }); onDone(); onClose(); }}>
        <p className="text-[15px] text-ink-2">Enter the challan details from the TDS you deposited. The organiser sees them and can claim credit. Expected: {inr(expectedPaise, { short: true })}.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="BSR code (7 digits)" htmlFor="bsr"><Input id="bsr" inputMode="numeric" required pattern="\d{7}" maxLength={7} value={bsr} onChange={(e) => setBsr(e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Challan serial (5 digits)" htmlFor="cs"><Input id="cs" inputMode="numeric" required pattern="\d{5}" maxLength={5} value={serial} onChange={(e) => setSerial(e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Deposited on" htmlFor="dd"><Input id="dd" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Amount (₹)" htmlFor="da"><Input id="da" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></Field>
        </div>
        <Field label="Challan copy (optional)" htmlFor="tc"><input id="tc" type="file" accept="image/png,image/jpeg,application/pdf" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCert((await upload(f, { kind: "tds_certificate", contract_id: payment.contract_id })).id); }} /></Field>
      </FormShell>
    </Modal>
  );
}

export function RcmModal({ open, onClose, payment, onDone }: { open: boolean; onClose: () => void; payment: Payment; onDone: () => void }) {
  const [ref, setRef] = useState("");
  const [date, setDate] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="Record GST paid under reverse charge">
      <FormShell onClose={onClose} submit="Save" onSubmit={async () => { await post(`/payments/${payment.id}/rcm`, { reference: ref, paid_on: date }); onDone(); onClose(); }}>
        <p className="text-[15px] text-ink-2">Under reverse charge you pay the GST on this installment to the government in cash and then claim input tax credit. Note your payment reference (challan CPIN or GSTR-3B reference).</p>
        <Field label="Reference" htmlFor="rr"><Input id="rr" required minLength={4} value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
        <Field label="Paid on" htmlFor="rd"><Input id="rd" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </FormShell>
    </Modal>
  );
}

export function ReviewModal({ open, onClose, contract, onDone }: { open: boolean; onClose: () => void; contract: Contract; onDone: () => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="Review this deal">
      <FormShell onClose={onClose} submit="Post review" onSubmit={async () => { await post(`/contracts/${contract.id}/review`, { rating, comment: comment || null }); onDone(); onClose(); }}>
        <fieldset>
          <legend className="mb-1 text-[15px] font-semibold">How was it?</legend>
          <div className="flex gap-2">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-pressed={rating === n} onClick={() => setRating(n)} className={`size-11 rounded-md border text-lg font-bold ${rating === n ? "border-ink bg-marigold" : "border-line"}`}>{n}</button>)}</div>
        </fieldset>
        <Field label="Comment (optional)" htmlFor="rc"><Textarea id="rc" rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
      </FormShell>
    </Modal>
  );
}
