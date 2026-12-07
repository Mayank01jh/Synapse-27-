"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "./auth";
import type { Message, Notification } from "./types";

export type RealtimeEvent =
  | { type: "message"; message: Message }
  | { type: "notification"; notification: Notification }
  | { type: "typing"; connection_id: string }
  | { type: "pong" };

type Handler = (e: RealtimeEvent) => void;

interface RealtimeValue {
  connected: boolean;
  subscribe: (h: Handler) => () => void;
  sendTyping: (connectionId: string) => void;
}
const Ctx = createContext<RealtimeValue>({ connected: false, subscribe: () => () => {}, sendTyping: () => {} });

function wsUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL;
  if (configured) return configured;
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${process.env.NEXT_PUBLIC_API_URL || "/api"}/ws`;
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const handlers = useRef(new Set<Handler>());
  const socket = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let closed = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;

    const open = () => {
      if (closed) return;
      const ws = new WebSocket(wsUrl());
      socket.current = ws;
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: "ping" })), 30_000);
      };
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as RealtimeEvent;
          handlers.current.forEach((h) => h(data));
        } catch {
          /* ignore malformed frames */
        }
      };
      ws.onclose = () => {
        setConnected(false);
        clearInterval(ping);
        if (!closed) {
          attempt += 1;
          timer = setTimeout(open, Math.min(30_000, 1000 * 2 ** attempt));
        }
      };
      ws.onerror = () => ws.close();
    };
    open();
    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(ping);
      socket.current?.close();
    };
  }, [userId]);

  const value = useMemo<RealtimeValue>(
    () => ({
      connected,
      subscribe: (h) => {
        handlers.current.add(h);
        return () => {
          handlers.current.delete(h);
        };
      },
      sendTyping: (connection_id) => {
        const ws = socket.current;
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "typing", connection_id }));
      },
    }),
    [connected],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useRealtime = () => useContext(Ctx);

export function useRealtimeEvents(handler: Handler) {
  const { subscribe } = useRealtime();
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}
