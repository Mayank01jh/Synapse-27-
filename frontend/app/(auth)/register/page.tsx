"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Button, Checkbox, Field, Input } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errMessage } from "@/lib/format";

type R = "sponsor" | "organizer";

function RegisterForm() {
  const { register } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState<R>(params.get("role") === "sponsor" ? "sponsor" : "organizer");
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", password: "" });
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await register({ ...form, phone: form.phone || undefined, role, accept_terms: terms });
      const next = params.get("next");
      router.replace(`/verify-email${next ? `?next=${encodeURIComponent(next)}` : ""}`);
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.details)) {
        const map: Record<string, string> = {};
        for (const d of err.details as { field: string; message: string }[]) map[d.field] = d.message;
        setFieldErrors(map);
      }
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="display text-4xl font-extrabold">Create your account</h1>
      <p className="mt-2 text-ink-2">It is free. You add your organisation details and documents after this.</p>

      <fieldset className="mt-7">
        <legend className="mb-2 text-sm font-semibold">I want to</legend>
        <div className="grid grid-cols-2 gap-2">
          {([["organizer", "Get sponsorship", "I organise events or lead a group"], ["sponsor", "Sponsor events", "I represent a brand or business"]] as const).map(([v, t, s]) => (
            <label key={v} className={`cursor-pointer rounded-md border p-3 transition-colors ${role === v ? "border-ink bg-marigold-soft shadow-[2px_2px_0_var(--color-ink)]" : "border-line bg-surface hover:border-ink-3"}`}>
              <input type="radio" name="role" value={v} checked={role === v} onChange={() => setRole(v)} className="sr-only" />
              <span className="block font-bold">{t}</span>
              <span className="block text-[13px] text-ink-2">{s}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <form onSubmit={submit} className="mt-5 space-y-4">
        <Field label="Your full name" htmlFor="name" error={fieldErrors.full_name}>
          <Input id="name" autoComplete="name" required value={form.full_name} onChange={set("full_name")} />
        </Field>
        <Field label="Work email" htmlFor="email" error={fieldErrors.email}>
          <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} />
        </Field>
        <Field label="Mobile number" htmlFor="phone" hint="Optional. 10-digit Indian number." error={fieldErrors.phone}>
          <Input id="phone" type="tel" inputMode="numeric" autoComplete="tel-national" value={form.phone} onChange={set("phone")} />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters with a letter and a number." error={fieldErrors.password}>
          <Input id="password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} />
        </Field>
        <Checkbox
          checked={terms}
          onChange={setTerms}
          label={
            <>
              I agree to the <Link href="/legal/terms" className="font-semibold underline" target="_blank">Terms of use</Link> and have read the{" "}
              <Link href="/legal/privacy" className="font-semibold underline" target="_blank">Privacy notice</Link>.
            </>
          }
        />
        {error && !Object.keys(fieldErrors).length && <p role="alert" className="text-sm font-semibold text-vermilion">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!terms}>Create account</Button>
      </form>
      <p className="mt-6 text-sm">
        Already registered? <Link href="/login" className="font-semibold underline underline-offset-4">Sign in</Link>
      </p>
    </>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
