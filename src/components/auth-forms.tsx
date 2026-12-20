"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { resendVerification, sendPasswordReset, signIn, signUp, updatePassword } from "@/app/(marketing)/auth-actions";
import { Button, Field, FormMessage, Notice, inputClass } from "@/components/ui";
import { COUNTRIES } from "@/lib/countries";

function PasswordInput({ name, autoComplete, placeholder }: { name: string; autoComplete: string; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input name={name} type={show ? "text" : "password"} required minLength={name === "password" && autoComplete === "current-password" ? 1 : 8} autoComplete={autoComplete} placeholder={placeholder} className={`${inputClass} pr-16`} />
      <button type="button" onClick={() => setShow(!show)} className="link absolute inset-y-0 right-1 px-3 text-[13px]">
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

function ResendVerification({ email }: { email: string }) {
  const [state, action, pending] = useActionState(resendVerification, null);
  if (state?.sentTo) return <Notice tone="good">We sent a new verification link to {state.sentTo}.</Notice>;
  return (
    <form action={action}>
      <input type="hidden" name="email" value={email} />
      <button disabled={pending} className="link text-[14px]">{pending ? "Sending" : "Resend the verification email"}</button>
    </form>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email">
        <input type="email" name="email" required autoFocus autoComplete="email" className={inputClass} />
      </Field>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <span className="text-[14px] font-semibold">Password</span>
          <Link href="/forgot-password" className="link py-1.5 text-[13px]">Forgot password?</Link>
        </div>
        <PasswordInput name="password" autoComplete="current-password" />
      </div>
      <FormMessage state={state} />
      {state?.unverifiedEmail && <ResendVerification email={state.unverifiedEmail} />}
      <Button loading={pending} type="submit" className="h-12 w-full" disabled={pending}>{pending ? "Signing in" : "Log in"}</Button>
    </form>
  );
}

// Country of residence decides how the creator pays for their plan (Razorpay
// in India, PayPal elsewhere); the store handle is their storefront link.
// Controlled, so what was typed survives a submit that comes back with an error.
export function SignupForm({ defaultCountry }: { defaultCountry: string }) {
  const [state, action, pending] = useActionState(signUp, null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState(defaultCountry);
  const [handle, setHandle] = useState("");
  const [phone, setPhone] = useState("");
  const india = country === "IN";
  return (
    <form action={action} className="space-y-4">
      <Field label="Full name">
        <input name="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="name" maxLength={80} className={inputClass} />
      </Field>
      <Field label="Email">
        <input type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" className={inputClass} />
      </Field>
      <Field label="Password" hint="At least 8 characters.">
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <Field label="Country you live in" hint={india ? "You'll pay for your plan in rupees (UPI or card)." : country ? "You'll pay for your plan in US dollars through PayPal." : undefined}>
        <select name="country" value={country} onChange={(e) => setCountry(e.target.value)} required autoComplete="country" className={inputClass}>
          <option value="">Choose your country</option>
          {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Store link" hint="Letters, numbers, dots and underscores. You can change it later.">
        <div className="flex items-center rounded-xl border border-hairline bg-canvas focus-within:border-primary">
          <span className="pl-4 text-[16px] text-muted">reviewlabs.space/s/</span>
          <input
            name="handle"
            value={handle}
            onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 30))}
            required
            minLength={3}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="yourname"
            className="h-12 min-w-0 flex-1 bg-transparent pr-3.5 text-[16px] text-ink outline-none placeholder:text-muted-soft"
          />
        </div>
      </Field>
      <Field label={india ? "Mobile number" : "Phone (optional)"} hint={india ? undefined : "With your country code, like +1 555 123 4567."}>
        <input type="tel" name="phone" value={phone} onChange={(e) => setPhone(e.target.value)} required={india} autoComplete="tel" placeholder={india ? "98765 43210" : "+1 555 123 4567"} maxLength={30} className={inputClass} />
      </Field>
      <FormMessage state={state} />
      <Button loading={pending} type="submit" className="h-12 w-full" disabled={pending}>{pending ? "Creating account" : "Create account"}</Button>
      <p className="text-center text-[13px] text-muted">
        By creating an account you agree to our <Link href="/terms" className="link">terms</Link> and <Link href="/privacy" className="link">privacy policy</Link>.
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(sendPasswordReset, null);
  if (state?.sentTo) {
    return <Notice tone="good">If <b>{state.sentTo}</b> has an account, a password reset link is on its way. It expires in an hour.</Notice>;
  }
  return (
    <form action={action} className="space-y-4">
      <Field label="Email">
        <input type="email" name="email" required autoFocus autoComplete="email" className={inputClass} />
      </Field>
      <FormMessage state={state} />
      <Button loading={pending} type="submit" className="h-12 w-full" disabled={pending}>{pending ? "Sending" : "Send reset link"}</Button>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="New password" hint="At least 8 characters.">
        <PasswordInput name="password" autoComplete="new-password" />
      </Field>
      <Field label="Confirm new password">
        <PasswordInput name="confirm" autoComplete="new-password" />
      </Field>
      <FormMessage state={state} />
      <Button loading={pending} type="submit" className="h-12 w-full" disabled={pending}>{pending ? "Saving" : "Save new password"}</Button>
    </form>
  );
}
