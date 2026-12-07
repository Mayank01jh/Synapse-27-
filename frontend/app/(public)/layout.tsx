import type { ReactNode } from "react";
import { PublicHeader, SiteFooter } from "@/components/site-chrome";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicHeader />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
