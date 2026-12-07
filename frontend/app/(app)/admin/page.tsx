"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { ReasonModal } from "@/components/contract-modals";
import { Badge, Button, Empty, ErrorState, Input, Modal, Notice, PageHeader, Panel, Spinner, Stat, Tabs } from "@/components/ui";
import { fileUrl, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CONTRACT_STATUS, errMessage, fmtDate, fmtDateTime, inr } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Page, Payment, Profile } from "@/lib/types";

type Tab = "overview" | "verify" | "payouts" | "disputes" | "contracts" | "users" | "reports" | "audit";

interface Stats { users: { sponsors: number; organizers: number }; pending_verifications: number; published_events: number; contracts: Record<string, number>; open_disputes: number; payouts_pending: number; open_reports: number }
interface AdminProfile extends Profile { pan: string; user_email: string; user_phone?: string | null }
interface AdminContract { id: string; number: string; status: string; event_title: string; amount_paise: number; sponsor: string; organizer: string; dispute?: { status: string; reason: string } | null; updated_at: string }
interface AdminPayment extends Payment { organizer_name?: string; organizer_bank?: { account_name: string; account_number: string; ifsc: string; bank_name: string } }
interface AdminUser { id: string; email: string; full_name: string; role: string; is_active: boolean; email_verified: boolean; created_at: string }
interface Report { id: string; kind: string; target_id: string; reason: string; created_at: string }
interface AuditRow { id: string; at: string; actor_id: string; action: string; entity: string; entity_id: string; meta?: Record<string, unknown> }

function Verify() {
  const { data, mutate } = useSWR<Page<AdminProfile>>(["/admin/verifications", { status: "pending" }]);
  const toast = useToast();
  const [rejecting, setRejecting] = useState<string | null>(null);
  async function approve(id: string) {
    try { await post(`/admin/verifications/${id}`, { action: "approve" }); toast.ok("Approved"); await mutate(); } catch (e) { toast.error(errMessage(e)); }
  }
  if (!data) return <Spinner />;
  if (!data.items.length) return <Empty title="Nothing waiting">New verification requests show up here.</Empty>;
  return (
    <ul className="space-y-4">
      {data.items.map((p) => (
        <li key={p.user_id} className="rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="display text-lg font-bold">{p.display_name}</p>
              <p className="text-sm text-ink-3">{p.kind} · {p.entity_type} · {p.city}, {p.state} · {p.user_email}{p.user_phone ? ` · ${p.user_phone}` : ""}</p>
            </div>
            <div className="flex gap-2"><Button size="sm" onClick={() => approve(p.user_id)}>Approve</Button><Button size="sm" variant="danger" onClick={() => setRejecting(p.user_id)}>Reject</Button></div>
          </div>
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
            <div><dt className="inline text-ink-3">PAN </dt><dd className="num inline font-semibold">{p.pan}</dd></div>
            <div><dt className="inline text-ink-3">GSTIN </dt><dd className="num inline font-semibold">{p.gstin || "none"}</dd></div>
            <div><dt className="inline text-ink-3">Signatory </dt><dd className="inline">{p.signatory_name}, {p.signatory_designation}</dd></div>
            <div><dt className="inline text-ink-3">Address </dt><dd className="inline">{p.address}</dd></div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {Object.entries(p.verification.checks ?? {}).map(([k, ok]) => <span key={k} className={ok ? "text-teal" : "font-semibold text-vermilion"}>{ok ? "✓" : "✗"} {k.replace(/_/g, " ")}</span>)}
          </div>
          <p className="mt-3 text-sm font-semibold">Documents</p>
          <ul className="list-disc pl-5 text-[15px]">{p.verification.documents.map((d) => <li key={d.id}><a className="underline" href={fileUrl(d.id)} target="_blank" rel="noreferrer">{d.kind.replace(/_/g, " ")}: {d.filename}</a></li>)}</ul>
          <ReasonModal open={rejecting === p.user_id} onClose={() => setRejecting(null)} title="Reject verification" label="What should they fix?" submit="Reject" danger onSubmit={async (reason) => { await post(`/admin/verifications/${p.user_id}`, { action: "reject", reason }); toast.ok("Rejected"); await mutate(); }} />
        </li>
      ))}
    </ul>
  );
}

function Payouts() {
  const { data, mutate } = useSWR<Page<AdminPayment>>(["/admin/payments", { settlement: "released" }]);
  const toast = useToast();
  const [sel, setSel] = useState<AdminPayment | null>(null);
  const [utr, setUtr] = useState("");
  if (!data) return <Spinner />;
  return (
    <>
      <p className="mb-3 text-[15px] text-ink-2">Released money waiting to be sent to the organiser. Pay by bank transfer, then enter the UTR.</p>
      {!data.items.length ? <Empty title="No payouts pending" /> : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {data.items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-semibold">{p.organizer_name} · <span className="num">{inr(p.net_to_organizer_paise, { short: true })}</span></p>
                {p.organizer_bank ? <p className="num text-sm text-ink-2">{p.organizer_bank.account_name}, {p.organizer_bank.bank_name}, A/c {p.organizer_bank.account_number}, {p.organizer_bank.ifsc}</p> : <p className="text-sm text-vermilion">No bank details on file</p>}
                <Link href={`/contracts/${p.contract_id}`} className="text-sm underline">Contract</Link>
              </div>
              <Button size="sm" onClick={() => { setSel(p); setUtr(""); }}>Mark paid</Button>
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!sel} onClose={() => setSel(null)} title="Record payout">
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (!sel) return; try { await post(`/admin/payments/${sel.id}/payout`, { utr: utr.toUpperCase() }); toast.ok("Payout recorded"); setSel(null); await mutate(); } catch (err) { toast.error(errMessage(err)); } }}>
          <label className="block text-[15px] font-semibold" htmlFor="putr">UTR of the transfer</label>
          <Input id="putr" required minLength={6} pattern="[A-Za-z0-9]+" value={utr} onChange={(e) => setUtr(e.target.value)} />
          <div className="flex justify-end"><Button type="submit">Save</Button></div>
        </form>
      </Modal>
    </>
  );
}

function Disputes() {
  const { data, mutate } = useSWR<Page<AdminContract>>(["/admin/contracts", { status: "executed" }]);
  const toast = useToast();
  const [sel, setSel] = useState<{ c: AdminContract; action: "release" | "refund" } | null>(null);
  if (!data) return <Spinner />;
  const open = data.items.filter((c) => c.dispute?.status === "open");
  if (!open.length) return <Empty title="No open disputes" />;
  return (
    <>
      <ul className="space-y-3">
        {open.map((c) => (
          <li key={c.id} className="rounded-lg border border-line bg-surface p-4">
            <p className="font-semibold">{c.number} · {c.event_title} · {inr(c.amount_paise, { short: true })}</p>
            <p className="text-sm text-ink-3">{c.sponsor} (sponsor) vs {c.organizer} (organiser)</p>
            <p className="mt-2 text-[15px]">Reason: “{c.dispute?.reason}”</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/contracts/${c.id}`} className="inline-flex h-8 items-center text-sm font-semibold underline">Open contract and chat history</Link>
              <Button size="sm" onClick={() => setSel({ c, action: "release" })}>Release to organiser</Button>
              <Button size="sm" variant="secondary" onClick={() => setSel({ c, action: "refund" })}>Refund sponsor</Button>
            </div>
          </li>
        ))}
      </ul>
      {sel && <ReasonModal open onClose={() => setSel(null)} title={sel.action === "release" ? "Release held money to the organiser" : "Refund the sponsor"} label="Decision note" hint="Both parties see this." submit="Confirm" danger onSubmit={async (note) => { await post(`/admin/contracts/${sel.c.id}/dispute`, { action: sel.action, note }); toast.ok("Dispute resolved"); await mutate(); }} />}
    </>
  );
}

function Contracts() {
  const { data } = useSWR<Page<AdminContract>>("/admin/contracts");
  if (!data) return <Spinner />;
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {data.items.map((c) => (
        <li key={c.id}><Link href={`/contracts/${c.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-wash"><span><span className="font-semibold">{c.number}</span> <span className="text-sm text-ink-3">{c.sponsor} → {c.organizer} · {c.event_title}</span></span><span className="flex items-center gap-3"><span className="num">{inr(c.amount_paise, { short: true })}</span><Badge tone={CONTRACT_STATUS[c.status]?.tone}>{CONTRACT_STATUS[c.status]?.label ?? c.status}</Badge></span></Link></li>
      ))}
    </ul>
  );
}

function Users() {
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const { data, mutate } = useSWR<Page<AdminUser>>(["/admin/users", { q: applied }]);
  const toast = useToast();
  async function toggle(u: AdminUser) {
    try { await post(`/admin/users/${u.id}/active`, { active: !u.is_active }); await mutate(); } catch (e) { toast.error(errMessage(e)); }
  }
  return (
    <>
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(q); }}><Input aria-label="Search users" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} /><Button type="submit">Search</Button></form>
      {!data ? <Spinner /> : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {data.items.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span><span className="font-semibold">{u.full_name}</span> <span className="text-sm text-ink-3">{u.email} · {u.role} · joined {fmtDate(u.created_at)}</span></span>
              <span className="flex items-center gap-3">{!u.is_active && <Badge tone="bad">Deactivated</Badge>}{u.role !== "admin" && <Button size="sm" variant="secondary" onClick={() => toggle(u)}>{u.is_active ? "Deactivate" : "Reactivate"}</Button>}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Reports() {
  const { data, mutate } = useSWR<Report[]>(["/admin/reports", { status: "open" }]);
  if (!data) return <Spinner />;
  if (!data.length) return <Empty title="No open reports" />;
  return (
    <ul className="space-y-3">
      {data.map((r) => (
        <li key={r.id} className="rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-ink-3">{r.kind} · {r.target_id} · {fmtDateTime(r.created_at)}</p>
          <p className="mt-1 text-[15px]">{r.reason}</p>
          <div className="mt-2 flex gap-3">
            {r.kind === "profile" && <Link href={`/members/${r.target_id}`} className="text-sm font-semibold underline">View profile</Link>}
            {r.kind === "event" && <Link href={`/events/${r.target_id}`} className="text-sm font-semibold underline">View event</Link>}
            {r.kind === "contract" && <Link href={`/contracts/${r.target_id}`} className="text-sm font-semibold underline">View contract</Link>}
            <button className="text-sm font-semibold underline" onClick={async () => { await post(`/admin/reports/${r.id}/resolve`); await mutate(); }}>Mark resolved</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Audit() {
  const { data } = useSWR<AuditRow[]>("/admin/audit");
  if (!data) return <Spinner />;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="border-b border-line text-ink-3"><tr><th className="px-4 py-2 font-semibold">When</th><th className="px-3 py-2 font-semibold">Action</th><th className="px-3 py-2 font-semibold">Entity</th><th className="px-3 py-2 font-semibold">Actor</th></tr></thead>
        <tbody className="divide-y divide-line-2">{data.map((a) => <tr key={a.id}><td className="px-4 py-2">{fmtDateTime(a.at)}</td><td className="px-3 py-2 font-semibold">{a.action}</td><td className="px-3 py-2">{a.entity} <span className="text-ink-3">{a.entity_id}</span></td><td className="px-3 py-2 text-ink-3">{a.actor_id}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");
  const stats = useSWR<Stats>(user?.role === "admin" ? "/admin/stats" : null);
  useEffect(() => { if (user && user.role !== "admin") router.replace("/dashboard"); }, [user, router]);
  if (!user || user.role !== "admin") return <Spinner />;
  const s = stats.data;
  return (
    <>
      <PageHeader title="Admin" subtitle="Verification, payouts, disputes and moderation." />
      <div className="overflow-x-auto">
        <Tabs<Tab> tabs={[
          { id: "overview", label: "Overview" }, { id: "verify", label: "Verifications", badge: s?.pending_verifications }, { id: "payouts", label: "Payouts", badge: s?.payouts_pending },
          { id: "disputes", label: "Disputes", badge: s?.open_disputes }, { id: "contracts", label: "Contracts" }, { id: "users", label: "Users" }, { id: "reports", label: "Reports", badge: s?.open_reports }, { id: "audit", label: "Audit log" },
        ]} value={tab} onChange={setTab} />
      </div>
      <div className="mt-5">
        {tab === "overview" && (stats.error ? <ErrorState message="Stats could not load." retry={() => stats.mutate()} /> : !s ? <Spinner /> : (
          <>
            <dl className="grid grid-cols-2 gap-6 rounded-lg border border-line bg-surface p-5 md:grid-cols-4">
              <Stat label="Sponsors" value={s.users.sponsors} /><Stat label="Organisers" value={s.users.organizers} /><Stat label="Published events" value={s.published_events} /><Stat label="Awaiting verification" value={s.pending_verifications} />
              <Stat label="Contracts in review" value={s.contracts.pending_review + s.contracts.ready_to_sign + s.contracts.partially_signed} /><Stat label="Contracts live" value={s.contracts.executed} /><Stat label="Payouts pending" value={s.payouts_pending} /><Stat label="Open disputes" value={s.open_disputes} />
            </dl>
            <div className="mt-4"><Notice>Open reports: {s.open_reports}. Grievances must be acknowledged within 24 hours and resolved within 15 days under the IT Rules, 2021.</Notice></div>
          </>
        ))}
        {tab === "verify" && <Verify />}
        {tab === "payouts" && <Payouts />}
        {tab === "disputes" && <Disputes />}
        {tab === "contracts" && <Contracts />}
        {tab === "users" && <Users />}
        {tab === "reports" && <Reports />}
        {tab === "audit" && <Audit />}
      </div>
      <Panel className="mt-6" title="Reminder"><p className="text-[15px] text-ink-2">Before approving, open the PAN document and check the name, PAN number and entity type match what the member entered.</p></Panel>
    </>
  );
}
