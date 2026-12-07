function group(n: number): string {
  const s = String(Math.trunc(n));
  if (s.length <= 3) return s;
  const tail = s.slice(-3);
  let head = s.slice(0, -3);
  const parts: string[] = [];
  while (head.length > 2) {
    parts.unshift(head.slice(-2));
    head = head.slice(0, -2);
  }
  if (head) parts.unshift(head);
  return [...parts, tail].join(",");
}

/** Paise to Indian-grouped rupees: 12345678 -> ₹1,23,456.78 */
export function inr(paise: number | null | undefined, opts: { short?: boolean } = {}): string {
  if (paise === null || paise === undefined) return "";
  const neg = paise < 0;
  const p = Math.abs(Math.round(paise));
  const rupees = Math.floor(p / 100);
  const ps = p % 100;
  const body = `₹${group(rupees)}${ps || !opts.short ? `.${String(ps).padStart(2, "0")}` : ""}`;
  return neg ? `-${body}` : body;
}

/** Whole rupees, no decimals when exact. */
export const inrWhole = (paise: number | null | undefined) => inr(paise, { short: true });

export function inrCompact(paise: number): string {
  const r = paise / 100;
  if (r >= 1e7) return `₹${trim(r / 1e7)} crore`;
  if (r >= 1e5) return `₹${trim(r / 1e5)} lakh`;
  if (r >= 1e3) return `₹${trim(r / 1e3)}k`;
  return `₹${Math.round(r)}`;
}
const trim = (n: number) => String(Math.round(n * 100) / 100);

export const rupeesToPaise = (v: string | number): number => Math.round(Number(v) * 100);
export const paiseToRupees = (p?: number | null): string => (p === null || p === undefined ? "" : String(p / 100));

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
});
const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

export const fmtDate = (iso?: string | null) => (iso ? dateFmt.format(new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso)) : "");
export const fmtDateTime = (iso?: string | null) => (iso ? `${dateTimeFmt.format(new Date(iso))} IST` : "");
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso));

export function dateRange(start: string, end: string) {
  return start === end ? fmtDate(start) : `${fmtDate(start)} to ${fmtDate(end)}`;
}

export function ago(iso: string): string {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d > 1 ? "s" : ""} ago`;
  return fmtDate(iso);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export const CONTRACT_STATUS: Record<string, { label: string; tone: "neutral" | "wait" | "good" | "bad" | "info" }> = {
  pending_review: { label: "Terms under review", tone: "wait" },
  ready_to_sign: { label: "Ready to sign", tone: "info" },
  partially_signed: { label: "One signature pending", tone: "info" },
  executed: { label: "Signed", tone: "good" },
  completed: { label: "Completed", tone: "good" },
  declined: { label: "Declined", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export const INSTALLMENT_STATUS: Record<string, { label: string; tone: "neutral" | "wait" | "good" | "bad" | "info" }> = {
  scheduled: { label: "Not yet due", tone: "neutral" },
  invoiced: { label: "Invoice issued", tone: "wait" },
  awaiting_confirmation: { label: "Waiting for organiser to confirm", tone: "wait" },
  held: { label: "Paid, held safely", tone: "info" },
  released: { label: "Released, payout pending", tone: "info" },
  settled: { label: "Paid to organiser", tone: "good" },
  refunded: { label: "Refunded", tone: "bad" },
};

export const GST_MODE_TEXT: Record<string, string> = {
  forward: "GST is added to the organiser's invoice",
  rcm: "The sponsor pays GST directly to the government (reverse charge)",
  none: "No GST applies",
};

export function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong. Try again.";
}
