"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errMessage } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { User } from "@/lib/types";

function VerifyForm() {
  const { user, loading, refresh } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
    if (user?.email_verified) router.replace(params.get("next") || "/dashboard");
  }, [loading, user, router, params]);

  if (loading || !user) return <Spinner />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post<User>("/auth/verify-email", { code });
      await refresh();
      toast.ok("Email verified");
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    try {
      await post("/auth/resend-code");
      toast.ok("A new code is on its way");
    } catch (err) {
      toast.error(errMessage(err));
    }
  }

  return (
    <>
      <h1 className="display text-4xl font-extrabold">Check your email</h1>
      <p className="mt-2 text-ink-2">
        We sent a 6-digit code to <strong className="text-ink">{user.email}</strong>. It works for 10 minutes.
      </p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <Field label="Verification code" htmlFor="code" error={error}>
          <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="num text-center text-2xl tracking-[0.4em]" />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6}>Verify email</Button>
      </form>
      <button onClick={resend} className="mt-5 text-sm font-semibold underline underline-offset-4">Send the code again</button>
    </>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyForm />
    </Suspense>
  );
}
