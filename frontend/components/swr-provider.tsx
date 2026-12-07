"use client";

import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { fetcher } from "@/lib/api";

export function SwrProvider({ children }: { children: ReactNode }) {
  return (
    <SWRConfig value={{ fetcher: (key: Parameters<typeof fetcher>[0]) => fetcher(key), revalidateOnFocus: false, shouldRetryOnError: false }}>
      {children}
    </SWRConfig>
  );
}
