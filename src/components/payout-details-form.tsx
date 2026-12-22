"use client";

import { useActionState, useState } from "react";
import { savePayoutDetails } from "@/app/dashboard/payout-actions";
import { Button, Field, FormMessage, inputClass, cx } from "@/components/ui";

export type PayoutDetails = { pan: string; accountName: string; accountNumber: string; ifsc: string; bankName: string | null; upi: string };

// PAN plus a bank account (preferred) and/or a UPI ID. Controlled, so what was
// typed survives a submit that comes back with an error.
export function PayoutDetailsForm({ initial }: { initial: PayoutDetails }) {
  const [state, action, pending] = useActionState(savePayoutDetails, null);
  const [pan, setPan] = useState(initial.pan);
  const [accountName, setAccountName] = useState(initial.accountName);
  const [accountNumber, setAccountNumber] = useState(initial.accountNumber);
  const [confirm, setConfirm] = useState(initial.accountNumber);
  const [ifsc, setIfsc] = useState(initial.ifsc);
  const [upi, setUpi] = useState(initial.upi);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="PAN" hint="Needed for tax on your sales. Yours or your business's.">
        <input name="pan" value={pan} onChange={(e) => setPan(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))} required placeholder="ABCDE1234F" className={cx(inputClass, "num")} />
      </Field>
      <div className="hidden sm:block" />
      <Field label="Account holder's name" hint="As your bank has it.">
        <input name="account_name" value={accountName} onChange={(e) => setAccountName(e.target.value)} maxLength={100} autoComplete="name" className={inputClass} />
      </Field>
      <Field label="IFSC" hint={initial.bankName ? initial.bankName : "On your passbook or cheque."}>
        <input name="ifsc" value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))} placeholder="HDFC0001234" className={cx(inputClass, "num")} />
      </Field>
      <Field label="Account number">
        <input name="account_number" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/[^0-9]/g, "").slice(0, 18))} inputMode="numeric" autoComplete="off" className={cx(inputClass, "num")} />
      </Field>
      <Field label="Confirm account number">
        <input name="confirm_account_number" value={confirm} onChange={(e) => setConfirm(e.target.value.replace(/[^0-9]/g, "").slice(0, 18))} inputMode="numeric" autoComplete="off" onPaste={(e) => e.preventDefault()} className={cx(inputClass, "num")} />
      </Field>
      <Field label="UPI ID (optional)" hint="Used if you don't add a bank account.">
        <input name="upi" value={upi} onChange={(e) => setUpi(e.target.value.trim())} placeholder="name@okhdfcbank" autoCapitalize="none" className={inputClass} />
      </Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button loading={pending} type="submit" disabled={pending}>{pending ? "Saving" : "Save payout details"}</Button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
