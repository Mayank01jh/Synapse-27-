import "server-only";

const INTERNAL = process.env.API_INTERNAL_URL || "http://localhost:8000";

/** Server-side fetch for public pages (no cookies forwarded). Returns null on any failure so pages can show an empty state. */
export async function serverGet<T>(path: string, query?: Record<string, string | undefined>): Promise<T | null> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v) qs.set(k, v);
  try {
    const res = await fetch(`${INTERNAL}${path}${qs.size ? `?${qs}` : ""}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
