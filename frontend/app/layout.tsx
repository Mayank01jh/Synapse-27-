import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SwrProvider } from "@/components/swr-provider";
import { AuthProvider } from "@/lib/auth";
import { RealtimeProvider } from "@/lib/realtime";
import { ToastProvider } from "@/lib/toast";
import "./globals.css";

const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "SponsorSetu: sponsorship deals for Indian events", template: "%s | SponsorSetu" },
  description:
    "Verified sponsors meet colleges, clubs, NGOs and community leaders. Chat, meet, sign contracts online and pay with GST and TDS worked out for you.",
  openGraph: { title: "SponsorSetu", description: "Sponsorship deals for Indian events, with the paperwork done.", type: "website" },
};

export const viewport: Viewport = { themeColor: "#14213d", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <AuthProvider>
          <RealtimeProvider>
            <ToastProvider><SwrProvider>{children}</SwrProvider></ToastProvider>
          </RealtimeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
