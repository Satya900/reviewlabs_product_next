"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice, buttonClass } from "@/components/ui";
import { disconnectPayPal } from "@/app/dashboard/paypal-actions";

const messages: Record<string, { tone: "good" | "bad" | "warn"; text: string }> = {
  connected: { tone: "good", text: "PayPal connected. Buyers' payments now go straight to your PayPal account." },
  cancelled: { tone: "warn", text: "You cancelled the PayPal login. Connect PayPal to start selling." },
  expired: { tone: "bad", text: "That login took too long or started in another browser. Please try again." },
  unverified: { tone: "bad", text: "This PayPal account isn't verified yet. Confirm your email and link a bank or card in PayPal, then connect again." },
  taken: { tone: "bad", text: "This PayPal account is already connected to another Reviewlabs store." },
  failed: { tone: "bad", text: "We couldn't connect PayPal. Please try again." },
  unavailable: { tone: "bad", text: "PayPal isn't available right now. Please try again later." },
};

// Connect, show or disconnect the PayPal account a USD store is paid into.
export function PayPalConnect({ email, connectedAt, status, from = "settings" }: { email: string | null; connectedAt: string | null; status?: string; from?: "settings" | "setup" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const message = status ? messages[status] : undefined;
  const href = `/api/paypal/connect?from=${from}`;

  return (
    <div className="space-y-4">
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {connectedAt ? (
        <>
          <dl className="grid gap-x-6 gap-y-3 text-[14px] sm:grid-cols-2">
            <div><dt className="text-muted">PayPal account</dt><dd className="font-medium break-all">{email ?? "Connected"}</dd></div>
            <div><dt className="text-muted">Connected</dt><dd className="font-medium">{new Date(connectedAt).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}</dd></div>
          </dl>
          <div className="flex flex-wrap items-center gap-3">
            <a href={href} className={buttonClass.secondary}>Use another account</a>
            <Button
              variant="danger"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const result = await disconnectPayPal();
                  setError(result?.error ?? null);
                  router.refresh();
                })
              }
            >
              Disconnect
            </Button>
          </div>
          {error && <p className="text-[14px] text-down">{error}</p>}
        </>
      ) : (
        <a href={href} className={buttonClass.primary}>Connect PayPal</a>
      )}
    </div>
  );
}
