// Plain style helpers with no "use client", so server components can call them.
export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type Variant = "primary" | "secondary" | "ghost" | "danger";
export type Size = "sm" | "md" | "lg";

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-[background-color,box-shadow,transform] disabled:cursor-not-allowed disabled:opacity-50 active:translate-y-px select-none whitespace-nowrap";
  const sizes: Record<Size, string> = { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-[15px]", lg: "h-12 px-6 text-base" };
  const variants: Record<Variant, string> = {
    primary: "bg-marigold text-ink border border-ink hover:bg-marigold-deep shadow-[2px_2px_0_var(--color-ink)] hover:shadow-[1px_1px_0_var(--color-ink)]",
    secondary: "bg-surface text-ink border border-line hover:border-ink hover:bg-wash",
    ghost: "text-ink-2 hover:bg-wash hover:text-ink",
    danger: "bg-surface text-vermilion border border-vermilion hover:bg-vermilion-soft",
  };
  return cn(base, sizes[size], variants[variant], extra);
}
