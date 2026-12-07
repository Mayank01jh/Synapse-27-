import type { ReactNode } from "react";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="display text-4xl font-extrabold">{title}</h1>
      <p className="mt-2 text-sm text-ink-3">Last updated {updated}. This is a plain-language template for a live service and must be reviewed by a lawyer before launch.</p>
      <div className="mt-8 space-y-4 text-[16px] leading-relaxed [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_a]:font-semibold [&_a]:underline">{children}</div>
    </article>
  );
}
