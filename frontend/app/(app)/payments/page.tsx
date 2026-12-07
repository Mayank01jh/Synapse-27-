"use client";

import Link from "next/link";
import useSWR from "swr";
import { Badge, Empty, ErrorState, PageHeader, Spinner } from "@/components/ui";
import { apiUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate, inr } from "@/lib/format";
import type { Payment } from "@/lib/types";

const TONE: Record<string, "neutral" | "wait" | "good" | "bad" | "info"> = { paid: "good", captured: "info", awaiting_confirmation: "wait", refunded: "bad", rejected: "bad" };

export default function Payments() {
  const { user } = useAuth();
  const { data, error, mutate } = useSWR<Payment[]>("/me/payments");
  if (error) return <ErrorState message="Payments could not load." retry={() => mutate()} />;
  if (!data || !user) return <Spinner />;
  const org = user.role === "organizer";
  const total = data.filter((p) => ["paid", "captured"].includes(p.status)).reduce((n, p) => n + (org ? p.net_to_organizer_paise : p.amount_paise), 0);
  return (
    <>
      <PageHeader title="Payments" subtitle={org ? "Money sponsors have paid you, and what is still held." : "Everything you have paid, with invoices for your records."} />
      <p className="mb-4 text-[15px] text-ink-2">{org ? "Received so far" : "Paid so far"}: <strong className="num">{inr(total, { short: true })}</strong></p>
      {data.length === 0 ? <Empty title="No payments yet">Payments appear here once a signed contract has an installment due.</Empty> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[40rem] text-left text-[15px]">
            <thead className="border-b border-line text-sm text-ink-3"><tr><th className="px-4 py-2.5 font-semibold">Date</th><th className="px-3 py-2.5 font-semibold">Contract</th><th className="px-3 py-2.5 font-semibold">Invoice</th><th className="px-3 py-2.5 text-right font-semibold">{org ? "You receive" : "You pay"}</th><th className="px-4 py-2.5 font-semibold">Status</th></tr></thead>
            <tbody className="divide-y divide-line-2">
              {data.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 text-sm">{fmtDate(p.created_at)}</td>
                  <td className="px-3 py-3"><Link className="font-semibold underline" href={`/contracts/${p.contract_id}`}>{p.contract_number ?? "Contract"}</Link></td>
                  <td className="px-3 py-3 text-sm">{p.invoice_number && <a className="underline" href={apiUrl(`/invoices/${p.invoice_id}/pdf`)} target="_blank" rel="noreferrer">{p.invoice_number}</a>}</td>
                  <td className="num px-3 py-3 text-right">{inr(org ? p.net_to_organizer_paise : p.amount_paise, { short: true })}{org && p.fee_paise > 0 && <span className="block text-xs text-ink-3">after fee {inr(p.fee_paise + p.fee_gst_paise, { short: true })}</span>}</td>
                  <td className="px-4 py-3"><Badge tone={TONE[p.status] ?? "neutral"}>{p.status.replace(/_/g, " ")}</Badge>{p.settlement && <span className="ml-2 text-xs text-ink-3">{p.settlement}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
