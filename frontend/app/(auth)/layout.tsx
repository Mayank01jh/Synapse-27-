import type { ReactNode } from "react";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_28rem]">
      <main id="main" className="flex flex-col px-4 py-8 sm:px-10">
        <Logo />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</div>
      </main>
      <aside className="hatch hidden flex-col justify-end border-l border-ink bg-ink p-10 text-white lg:flex" aria-hidden>
        <p className="display text-4xl font-extrabold leading-[1.05]">The paperwork is the part everyone dreads. We do it.</p>
        <p className="mt-4 text-white/70">GST, TDS, e-signed contracts and verified parties, in one place.</p>
      </aside>
    </div>
  );
}
