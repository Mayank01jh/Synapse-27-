"use client";

import Link from "next/link";
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { BadgeCheck, CircleAlert, Loader2, X } from "lucide-react";
import { fileUrl } from "@/lib/api";
import { initials } from "@/lib/format";
import { buttonClass, cn, type Size, type Variant } from "@/lib/styles";

export { cn, buttonClass };


/* ---------- Buttons ---------- */

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={buttonClass(variant, size, className)} {...rest}>
      {loading && <Loader2 size={16} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function LinkButton({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

/* ---------- Form fields ---------- */
const control =
  "w-full rounded-md border border-line bg-surface px-3 text-[15px] text-ink placeholder:text-ink-3 transition-colors hover:border-ink-3 focus:border-ink focus:outline-none focus:ring-2 focus:ring-marigold/60 disabled:bg-paper disabled:text-ink-3";

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-[13px] leading-snug text-ink-3">{hint}</p>}
      {error && (
        <p role="alert" className="flex items-start gap-1 text-[13px] text-vermilion">
          <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(control, "h-10", className)} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return (
    <select ref={ref} className={cn(control, "h-10 pr-8", className)} {...p}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(control, "min-h-24 py-2 leading-relaxed", className)} {...p} />;
});

export function Checkbox({ label, checked, onChange, hint, id }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode; id?: string }) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <div className="flex items-start gap-2.5">
      <input
        id={cid}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-[18px] shrink-0 cursor-pointer rounded border-line accent-ink"
      />
      <label htmlFor={cid} className="cursor-pointer text-[15px] leading-snug">
        {label}
        {hint && <span className="mt-0.5 block text-[13px] text-ink-3">{hint}</span>}
      </label>
    </div>
  );
}

/** Chip multi-select, used for categories and sectors. */
export function ChipSelect({ options, value, onChange, max }: { options: string[]; value: string[]; onChange: (v: string[]) => void; max?: number }) {
  return (
    <div className="flex flex-wrap gap-2" role="group">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => {
              if (on) onChange(value.filter((v) => v !== o));
              else if (!max || value.length < max) onChange([...value, o]);
            }}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2 hover:border-ink hover:text-ink",
            )}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Display ---------- */
type Tone = "neutral" | "wait" | "good" | "bad" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-wash text-ink-2",
  wait: "bg-marigold-soft text-amber-ink",
  good: "bg-teal-soft text-teal",
  bad: "bg-vermilion-soft text-vermilion",
  info: "bg-wash text-ink",
};
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded px-2 py-0.5 text-[13px] font-semibold leading-5", tones[tone])}>{children}</span>;
}

export function Verified({ small }: { small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-teal" title="Documents checked by our team">
      <BadgeCheck size={small ? 15 : 18} aria-hidden />
      <span className={cn("font-semibold", small ? "text-[13px]" : "text-sm")}>Verified</span>
    </span>
  );
}

export function Avatar({ name, logoId, size = 40 }: { name: string; logoId?: string | null; size?: number }) {
  if (logoId) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={fileUrl(logoId)} alt="" width={size} height={size} className="shrink-0 rounded-md border border-line bg-white object-contain" style={{ width: size, height: size }} />
    );
  }
  return (
    <span
      aria-hidden
      className="display grid shrink-0 place-items-center rounded-md bg-ink font-bold text-marigold"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}

export function Panel({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("rounded-lg border border-line bg-surface", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-line-2 px-5 py-3.5">
          <h2 className="text-[17px] font-bold">{title}</h2>
          {action}
        </header>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="display text-[28px] font-bold leading-tight sm:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-[15px] text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-16 text-ink-3">
      <Loader2 className="animate-spin" size={20} aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="hatch rounded-lg border border-dashed border-line px-6 py-12 text-center">
      <p className="display text-xl font-bold">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-md text-[15px] text-ink-2">{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-vermilion/40 bg-vermilion-soft px-5 py-6 text-center">
      <p className="font-semibold text-vermilion">{message}</p>
      {retry && (
        <div className="mt-3 flex justify-center">
          <Button variant="secondary" size="sm" onClick={retry}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "bad" | "good"; title?: string; children: ReactNode }) {
  const style = {
    info: "border-ink/20 bg-wash",
    warn: "border-marigold bg-marigold-soft",
    bad: "border-vermilion/50 bg-vermilion-soft",
    good: "border-teal/40 bg-teal-soft",
  }[tone];
  return (
    <div className={cn("rounded-md border px-4 py-3 text-[15px] leading-relaxed", style)}>
      {title && <p className="mb-0.5 font-bold">{title}</p>}
      <div className="text-ink-2">{children}</div>
    </div>
  );
}

/* ---------- Modal ---------- */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn("m-auto w-[calc(100%-2rem)] rounded-lg border border-ink bg-surface p-0 text-ink shadow-2xl", wide ? "max-w-2xl" : "max-w-lg")}
    >
      {open && (
        <div className="max-h-[85vh] overflow-y-auto">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line-2 bg-surface px-5 py-3.5">
            <h2 className="text-lg font-bold">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-2 hover:bg-wash">
              <X size={20} />
            </button>
          </div>
          <div className="p-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}

/* ---------- Tabs ---------- */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; badge?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "relative -mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[15px] font-semibold transition-colors",
            value === t.id ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink",
          )}
        >
          {t.label}
          {!!t.badge && <span className="rounded-full bg-marigold px-1.5 text-xs font-bold text-ink">{t.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className="display num mt-0.5 text-2xl font-bold">{value}</dd>
      {hint && <p className="text-[13px] text-ink-3">{hint}</p>}
    </div>
  );
}

export function DefinitionList({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line-2">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 py-2.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="text-sm text-ink-3">{k}</dt>
          <dd className="break-words text-[15px]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
