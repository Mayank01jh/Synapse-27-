"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import useSWR from "swr";
import { api, ApiError, post } from "./api";
import type { Meta, Role, User } from "./types";

interface AuthValue {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<User | null | undefined>;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { email: string; password: string; full_name: string; role: Exclude<Role, "admin">; phone?: string; accept_terms: boolean }) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

async function fetchMe(): Promise<User | null> {
  try {
    return await api<User>("/auth/me");
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
    throw e;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, isLoading, mutate } = useSWR<User | null>("auth:me", fetchMe, { revalidateOnFocus: true, shouldRetryOnError: false });

  const login = useCallback(
    async (email: string, password: string) => {
      const u = await post<User>("/auth/login", { email, password });
      await mutate(u, { revalidate: false });
      return u;
    },
    [mutate],
  );
  const register = useCallback<AuthValue["register"]>(
    async (input) => {
      const u = await post<User>("/auth/register", input);
      await mutate(u, { revalidate: false });
      return u;
    },
    [mutate],
  );
  const logout = useCallback(async () => {
    try {
      await post("/auth/logout");
    } finally {
      await mutate(null, { revalidate: false });
    }
  }, [mutate]);

  const value = useMemo<AuthValue>(
    () => ({ user: data ?? null, loading: isLoading, refresh: () => mutate(), login, register, logout }),
    [data, isLoading, mutate, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function useMeta(): Meta | null {
  const { data } = useSWR<Meta>("/meta", (k: string) => api<Meta>(k), { revalidateOnFocus: false, dedupingInterval: 600_000 });
  return data ?? null;
}
