import { Fragment, type ReactNode } from "react";
import { inr } from "@/lib/format";
import type { TaxResult } from "@/lib/types";
import { cn } from "@/lib/styles";

function Row({ label, value, sub, strong, minus }: { label: ReactNode; value: number; sub?: string; strong?: boolean; minus?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-1.5", strong && "py-2")}>
      <div className="min-w-0">
        <p className={cn("text-[15px]", strong && "font-bold")}>{label}</p>
        {sub && <p className="text-[13px] text-ink-3">{sub}</p>}
      </div>
      <p className={cn("num shrink-0 text-right text-[15px]", strong && "display text-xl font-bold")}>
        {minus && value > 0 ? "- " : ""}
        {inr(value, { short: true })}
      </p>
    </div>
  );
}

/** Shows who pays what on one sponsorship payment. Used on the landing page calculator and inside contracts. */
export function DealSlip({ tax, title = "Who pays what", showNotes = true }: { tax: TaxResult; title?: string; showNotes?: boolean }) {
  const g = tax.gst;
  const rcm = g.mode === "rcm";
  const forward = g.mode === "forward";
  const gstLines: { label: string; value: number }[] =
    g.supply_type === "intra"
      ? [
          { label: `CGST ${Number(g.rate_percent) / 2}%`, value: g.cgst },
          { label: `SGST ${Number(g.rate_percent) / 2}%`, value: g.sgst },
        ]
      : [{ label: `IGST ${g.rate_percent}%`, value: g.igst }];

  return (
    <div className="slip">
      <div className="px-5 pb-3 pt-4">
        <p className="text-sm font-semibold text-ink-3">{title}</p>
        <Row label="Sponsorship fee" value={tax.amount} sub="Agreed amount, before GST" strong />
        {forward &&
          gstLines.map((l) => (
            <Fragment key={l.label}>
              <Row label={l.label} value={l.value} sub={l.label.startsWith("CGST") ? "Added by the organiser on the invoice" : undefined} />
            </Fragment>
          ))}
        {forward && <Row label="Invoice total" value={tax.invoice_total} strong />}
        {tax.tds.applies && <Row label={`TDS at ${tax.tds.rate_percent}%`} value={tax.tds.amount} sub="Sponsor deducts and deposits with the government" minus />}
      </div>
      <div className="perforation" />
      <div className="px-5 pb-4 pt-3">
        <Row label="Sponsor pays the organiser" value={tax.payable_to_organizer} strong />
        <div className="mt-1 border-t border-line-2 pt-1.5">
          <Row
            label="Sponsor pays the government"
            value={tax.paid_to_government_by_sponsor}
            sub={
              rcm
                ? `GST ${inr(g.total, { short: true })} (reverse charge)${tax.tds.applies ? ` + TDS ${inr(tax.tds.amount, { short: true })}` : ""}`
                : tax.tds.applies
                  ? "TDS only"
                  : "Nothing extra"
            }
          />
          <Row label="Sponsor's total cost" value={tax.sponsor_total_outlay} strong />
        </div>
      </div>
      {showNotes && (tax.notes.length > 0 || tax.warnings.length > 0) && (
        <details className="border-t border-line-2 px-5 py-3 text-sm text-ink-2">
          <summary className="cursor-pointer font-semibold text-ink">How this is worked out</summary>
          <ul className="mt-2 space-y-2 leading-relaxed">
            {tax.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
            {tax.warnings.map((n) => (
              <li key={n} className="text-amber-ink">
                {n}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
