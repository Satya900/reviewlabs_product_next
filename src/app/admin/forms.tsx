"use client";

import { useActionState, useState, useTransition } from "react";
import { createCreatorAccount, grantCreatorPlan, markEmailVerified, markPayoutPaid, payCreatorNow, refundOrder, setPayoutsPaused, resendCreatorVerification, revokeCreatorPlan, setCreatorCountry } from "./actions";
import { COUNTRIES } from "@/lib/countries";
import Link from "next/link";
import { Button, Field, FormMessage, Notice, buttonClass, cx, inputClass } from "@/components/ui";

export function PlanForm({ creatorId, onPaidPlan, hasSubscription }: { creatorId: string; onPaidPlan: boolean; hasSubscription: boolean }) {
  const [state, action, pending] = useActionState(grantCreatorPlan, null);
  const [revokeState, setRevokeState] = useState<{ error?: string; ok?: string } | null>(null);
  const [revoking, start] = useTransition();
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="creator_id" value={creatorId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Plan">
            <select name="tier" defaultValue="creator" className={inputClass}>
              <option value="creator">Creator</option>
              <option value="pro">Pro (with AutoDM)</option>
            </select>
          </Field>
          <Field label="For (days)" hint="No PayPal charge.">
            <input name="days" defaultValue="30" inputMode="numeric" className={inputClass} />
          </Field>
        </div>
        <div className="flex items-center gap-3">
          <Button loading={pending} type="submit" variant="secondary" disabled={pending}>{pending ? "Saving" : "Grant plan"}</Button>
          <FormMessage state={state} />
        </div>
      </form>
      {onPaidPlan && (
        <div className="space-y-2 border-t border-hairline pt-4">
          {hasSubscription && <p className="text-[13px] text-muted">This only changes our records. Cancel the subscription in PayPal or Razorpay too, or it keeps charging.</p>}
          <Button
            type="button"
            variant="danger"
            disabled={revoking}
            onClick={() => { if (confirm("End this creator's plan? Their store goes offline unless they're still in their trial.")) start(async () => setRevokeState(await revokeCreatorPlan(creatorId))); }}
          >
            {revoking ? "Ending" : "End plan"}
          </Button>
          <FormMessage state={revokeState} />
        </div>
      )}
    </div>
  );
}

function generatePassword() {
  const chars = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export function CreateCreatorForm() {
  const [state, action, pending] = useActionState(createCreatorAccount, null);
  // Controlled, so a failed attempt keeps what was typed and the password can be shown afterwards.
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState(false);

  if (state?.creatorId) {
    const details = `Your Reviewlabs account is ready.\n\nLog in: ${window.location.origin}/login\nEmail: ${state.email}\nPassword: ${password}\n\nYou can change your password any time with "Forgot password" on the login page.`;
    return (
      <div className="space-y-5">
        <Notice tone="good">{state.ok}</Notice>
        <div>
          <p className="mb-2 text-[15px] font-semibold">Login details to share</p>
          <pre className="whitespace-pre-wrap break-all rounded-2xl bg-surface-soft p-4 text-[14px]">{details}</pre>
          <p className="mt-2 text-[13px] text-muted">The password is only shown here, once. Send it privately (WhatsApp or a direct message), not in a public chat.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={async () => { await navigator.clipboard.writeText(details); setCopied(true); }}>{copied ? "Copied" : "Copy login details"}</Button>
          <Link href={`/admin/creators/${state.creatorId}`} className={cx(buttonClass.secondary, "h-11 px-5")}>Open their account</Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Their name">
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="off" className={inputClass} />
        </Field>
        <Field label="Their email">
          <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" className={inputClass} />
        </Field>
      </div>
      <Field label="Password" hint="At least 8 characters. Generate one, then share it with them.">
        <div className="flex gap-2">
          <input name="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" spellCheck={false} className={cx(inputClass, "num")} />
          <Button type="button" variant="secondary" onClick={() => setPassword(generatePassword())}>Generate</Button>
        </div>
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-[14px] font-semibold">Email verification</legend>
        {([
          ["send", "Email them a verification link now", "They can log in straight away and publish once they click the link."],
          ["later", "Let them verify from their dashboard", "No email now. They see “Email verification pending” at the top and verify when ready."],
          ["verified", "Mark as already verified", "Only if you've confirmed the email is theirs. They can publish and get paid straight away."],
        ] as const).map(([value, label, hint]) => (
          <label key={value} className="flex cursor-pointer gap-3 rounded-2xl border border-hairline p-4 has-[:checked]:border-primary has-[:checked]:bg-primary-soft/40">
            <input type="radio" name="verification" value={value} defaultChecked={value === "send"} className="mt-1 accent-primary" />
            <span>
              <span className="block text-[15px] font-medium">{label}</span>
              <span className="block text-[13px] text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <FormMessage state={state} />
      <Button loading={pending} type="submit" disabled={pending}>{pending ? "Creating account" : "Create account"}</Button>
    </form>
  );
}

export function EmailVerificationControls({ creatorId }: { creatorId: string }) {
  const [state, setState] = useState<{ error?: string; ok?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => setState(await resendCreatorVerification(creatorId)))}>Send verification link</Button>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => { if (confirm("Mark this email as verified? Only do this if you've confirmed it belongs to them.")) start(async () => setState(await markEmailVerified(creatorId))); }}
        >
          Mark as verified
        </Button>
      </div>
      <FormMessage state={state} />
    </div>
  );
}


export function CountryForm({ creatorId, country }: { creatorId: string; country: string | null }) {
  const [state, action, pending] = useActionState(setCreatorCountry, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="creator_id" value={creatorId} />
      <Field label="Country of residence" hint="India pays plans through Razorpay, everywhere else through PayPal.">
        <select name="country" defaultValue={country ?? ""} required className={inputClass}>
          <option value="">Not set</option>
          {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </Field>
      <Button loading={pending} type="submit" variant="secondary" disabled={pending}>{pending ? "Saving" : "Save"}</Button>
      <FormMessage state={state} />
    </form>
  );
}

// Refunds a paid order through Razorpay, in full or in part.
export function RefundForm({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(refundOrder, null);
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="link text-[14px]">Refund</button>;
  }
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!confirm("Issue this refund through Razorpay?")) e.preventDefault(); }}
      className="w-48 space-y-2"
    >
      <input type="hidden" name="order_id" value={orderId} />
      <input name="amount" placeholder="Amount, blank for full" className={inputClass} />
      <input name="reason" placeholder="Reason" className={inputClass} />
      <div className="flex gap-2">
        <Button loading={pending} type="submit" variant="danger" disabled={pending} className="px-3 py-1">{pending ? "Wait" : "Refund"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)} className="px-3 py-1">Cancel</Button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

// A due payout: record a bank transfer with its UTR, or (RazorpayX) pay now.
export function PayoutActions({ creatorId, amount, razorpayx }: { creatorId: string; amount: string; razorpayx: boolean }) {
  const [markState, markAction, marking] = useActionState(markPayoutPaid, null);
  const [payState, payAction, paying] = useActionState(payCreatorNow, null);
  return (
    <div className="w-60 space-y-3">
      {razorpayx && (
        <form action={payAction} onSubmit={(e) => { if (!confirm("Send this payout through RazorpayX now?")) e.preventDefault(); }} className="space-y-2">
          <input type="hidden" name="creator_id" value={creatorId} />
          <Button loading={paying} type="submit" disabled={paying} className="w-full">{paying ? "Sending" : "Pay now (RazorpayX)"}</Button>
          <FormMessage state={payState} />
        </form>
      )}
      <form action={markAction} className="space-y-2">
        <input type="hidden" name="creator_id" value={creatorId} />
        <input name="amount" defaultValue={amount} placeholder="Amount sent" inputMode="decimal" className={inputClass} />
        <input name="utr" placeholder="Bank reference (UTR)" className={inputClass} />
        <Button loading={marking} type="submit" variant="secondary" disabled={marking} className="w-full">{marking ? "Saving" : "Mark paid"}</Button>
        <FormMessage state={markState} />
      </form>
    </div>
  );
}

export function PausePayoutsForm({ creatorId, paused }: { creatorId: string; paused: boolean }) {
  const [state, action, pending] = useActionState(setPayoutsPaused, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="creator_id" value={creatorId} />
      <input type="hidden" name="paused" value={paused ? "false" : "true"} />
      <Button loading={pending} type="submit" variant="secondary" disabled={pending}>{paused ? "Restart payouts" : "Pause payouts"}</Button>
      <FormMessage state={state} />
    </form>
  );
}
