export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

type Opts = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  form?: FormData;
  query?: Record<string, string | number | boolean | undefined | null>;
};

function buildUrl(path: string, query?: Opts["query"]) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const s = qs.toString();
  return `${BASE}${path}${s ? `?${s}` : ""}`;
}

let refreshing: Promise<boolean> | null = null;
async function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: "POST", credentials: "include" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      setTimeout(() => (refreshing = null), 0);
    });
  return refreshing;
}

async function toError(res: Response): Promise<ApiError> {
  try {
    const data = await res.json();
    const e = data?.error;
    if (e) return new ApiError(res.status, e.code ?? "error", e.message ?? "Something went wrong", e.details);
  } catch {
    /* not JSON */
  }
  return new ApiError(res.status, "error", res.status >= 500 ? "Something went wrong on our side. Try again." : "Request failed");
}

export async function api<T = unknown>(path: string, opts: Opts = {}, retry = true): Promise<T> {
  const init: RequestInit = { method: opts.method ?? "GET", credentials: "include", headers: {} };
  if (opts.form) {
    init.body = opts.form;
  } else if (opts.body !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), init);
  } catch {
    throw new ApiError(0, "network", "Could not reach the server. Check your connection and try again.");
  }
  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    if (await refreshSession()) return api<T>(path, opts, false);
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  const type = res.headers.get("content-type") ?? "";
  return (type.includes("application/json") ? res.json() : res.text()) as Promise<T>;
}

export const post = <T,>(path: string, body?: unknown) => api<T>(path, { method: "POST", body: body ?? {} });
export const put = <T,>(path: string, body?: unknown) => api<T>(path, { method: "PUT", body });
export const del = <T,>(path: string) => api<T>(path, { method: "DELETE" });

export async function upload(file: File, fields: Record<string, string>) {
  const form = new FormData();
  form.set("file", file);
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return api<{ id: string; filename: string; kind: string; content_type: string; size: number }>("/uploads", { method: "POST", form });
}

export const fileUrl = (id?: string | null) => (id ? `${BASE}/uploads/${id}` : "");
export const apiUrl = (path: string) => `${BASE}${path}`;

export const fetcher = <T,>(key: string | [string, Record<string, string | number | boolean | undefined | null>]) =>
  typeof key === "string" ? api<T>(key) : api<T>(key[0], { query: key[1] });
