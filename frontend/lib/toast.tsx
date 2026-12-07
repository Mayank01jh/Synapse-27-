"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Check, CircleAlert } from "lucide-react";

interface ToastItem {
  id: number;
  text: string;
  tone: "ok" | "error";
}
const ToastContext = createContext<{ ok: (t: string) => void; error: (t: string) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, tone: ToastItem["tone"]) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-2), { id, text, tone }]);
    setTimeout(() => setItems((s) => s.filter((i) => i.id !== id)), tone === "error" ? 7000 : 4000);
  }, []);
  const value = useMemo(() => ({ ok: (t: string) => push(t, "ok"), error: (t: string) => push(t, "error") }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className={`pointer-events-auto flex max-w-md items-start gap-2 rounded-md border px-3.5 py-2.5 text-sm shadow-lg settle ${
              t.tone === "error" ? "border-vermilion bg-vermilion-soft text-vermilion" : "border-ink bg-ink text-white"
            }`}
          >
            {t.tone === "error" ? <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> : <Check size={18} className="mt-0.5 shrink-0 text-marigold" aria-hidden />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
