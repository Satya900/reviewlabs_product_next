"use client";

import { useActionState } from "react";
import { updateProfile } from "../actions";
import { Button, Field, FormMessage, inputClass } from "@/components/ui";
import type { Profile } from "@/lib/auth";

export function ProfileForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState(updateProfile, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="Display name"><input name="name" defaultValue={profile.name ?? ""} className={inputClass} /></Field>
      <div className="flex items-center gap-3">
        <Button loading={pending} type="submit" disabled={pending}>{pending ? "Saving" : "Save"}</Button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
