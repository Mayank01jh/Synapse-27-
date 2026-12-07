"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { post } from "@/lib/api";
import { errMessage } from "@/lib/format";

export default function ForgotPassword() {
  const [step, setStep] = useState<"email" | "reset" | "done">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(e: FormEvent, action: () => Promise<void>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (step === "done") {
    return (
      <>
        <h1 className="display text-4xl font-extrabold">Password updated</h1>
        <p className="mt-2 text-ink-2">Sign in with your new password.</p>
        <Link href="/login" className="mt-6 inline-block font-semibold underline underline-offset-4">Go to sign in</Link>
      </>
    );
  }

  return (
    <>
      <h1 className="display text-4xl font-extrabold">Reset your password</h1>
      {step === "email" ? (
        <form className="mt-8 space-y-4" onSubmit={(e) => run(e, async () => { await post("/auth/password-reset/request", { email }); setStep("reset"); })}>
          <Field label="Email" htmlFor="email" error={error}>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>Send a reset code</Button>
        </form>
      ) : (
        <form className="mt-8 space-y-4" onSubmit={(e) => run(e, async () => { await post("/auth/password-reset/confirm", { email, code, new_password: password }); setStep("done"); })}>
          <Notice>If an account exists for {email}, a code has been sent. It works for 10 minutes.</Notice>
          <Field label="6-digit code" htmlFor="code">
            <Input id="code" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="New password" htmlFor="pw" hint="At least 8 characters with a letter and a number." error={error}>
            <Input id="pw" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6}>Set new password</Button>
        </form>
      )}
    </>
  );
}
