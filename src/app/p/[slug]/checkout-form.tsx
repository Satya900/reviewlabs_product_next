"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, inputClass, textareaClass, cx } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { firstSource } from "@/components/page-view-beacon";

type CheckoutField = { id: string; label: string; type: "text" | "textarea" | "number" | "select"; required: boolean; options: string[] };
type Props = {
  page: { id: string; slug: string; title: string; amountPaise: number; currency: string; buttonLabel: string };
  fields: CheckoutField[];
  // Editor preview: looks identical but can't take payments.
  preview?: boolean;
  // Shown in the consent line under the pay button.
  sellerName?: string;
  // Coupons are a Pro feature; hide the field when the creator is on Creator.
  couponsEnabled?: boolean;
  // Optional add-on (order bump) the buyer can tick.
  offer?: { id: string; headline: string; title: string; description: string; imageUrl: string | null; pricePaise: number; compareAtPaise: number | null } | null;
  // USD stores: the creator's PayPal account, which buyers pay directly.
  paypalMerchantId?: string | null;
};

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, cb: (res: { error: { description: string } }) => void) => void };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

type PayPalButtons = { render: (el: HTMLElement) => Promise<void>; close: () => Promise<void> };
type PayPalActions = { reject: () => Promise<void>; resolve: () => Promise<void>; restart: () => Promise<void> };
type PayPalNamespace = {
  Buttons: (options: {
    style?: Record<string, unknown>;
    onClick: (data: unknown, actions: PayPalActions) => Promise<void> | void;
    createOrder: () => Promise<string>;
    onApprove: (data: { orderID: string }, actions: PayPalActions) => Promise<void>;
    onCancel?: () => void;
    onError?: (err: unknown) => void;
  }) => PayPalButtons;
};

declare global {
  interface Window {
    paypal?: PayPalNamespace;
  }
}

// PayPal's JS SDK. merchant-id names the creator's account, which the order pays.
function loadPayPal(merchantId: string, currency: string): Promise<PayPalNamespace | null> {
  if (window.paypal) return Promise.resolve(window.paypal);
  const clientId = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID;
  if (!clientId) return Promise.resolve(null);
  const params = new URLSearchParams({ "client-id": clientId, "merchant-id": merchantId, currency, intent: "capture", components: "buttons", "disable-funding": "paylater,credit" });
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?${params}`;
    script.onload = () => resolve(window.paypal ?? null);
    script.onerror = () => resolve(null);
    document.body.appendChild(script);
  });
}

function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutForm({ page, fields, preview, offer, sellerName, couponsEnabled = true, paypalMerchantId }: Props) {
  const router = useRouter();
  const [buyer, setBuyer] = useState({ name: "", email: "", phone: "" });
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; discountPaise: number; finalPaise: number } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [offerSelected, setOfferSelected] = useState(false);
  // Marketing consent: unticked by default, so it's a clear choice (DPDP).
  const [optIn, setOptIn] = useState(false);
  const mainPrice = coupon?.finalPaise ?? page.amountPaise;
  const payable = mainPrice + (offer && offerSelected ? offer.pricePaise : 0);
  const money = (minor: number) => formatMoney(minor, page.currency);
  const usd = page.currency === "USD";

  // USD stores pay with PayPal's buttons (PayPal or card). They read the form
  // through a ref, because PayPal calls them long after this render.
  const formRef = useRef<HTMLFormElement>(null);
  const paypalRef = useRef<HTMLDivElement>(null);
  const orderRef = useRef<string | null>(null);
  const checkoutBody = useRef<() => string>(() => "");
  useEffect(() => {
    checkoutBody.current = () =>
      JSON.stringify({ pageId: page.id, ...buyer, responses, couponCode: coupon?.code, offerId: offer && offerSelected ? offer.id : undefined, sourceUrl: window.location.href, source: firstSource(), marketingOptIn: optIn });
  });
  const [paypalState, setPaypalState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    if (!usd || preview || !paypalMerchantId || !paypalRef.current) return;
    let buttons: PayPalButtons | null = null;
    let cancelled = false;
    loadPayPal(paypalMerchantId, page.currency).then(async (paypal) => {
      if (cancelled || !paypalRef.current) return;
      if (!paypal) return setPaypalState("failed");
      buttons = paypal.Buttons({
        style: { layout: "vertical", shape: "pill", label: "pay", height: 48 },
        onClick: (_data, actions) => {
          setError(null);
          // The browser shows what's missing; PayPal's window doesn't open.
          return formRef.current?.reportValidity() ? actions.resolve() : actions.reject();
        },
        createOrder: async () => {
          const res = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: checkoutBody.current() });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.paypalOrderId) {
            setError(data.error ?? "Something went wrong. Please try again.");
            throw new Error(data.error ?? "checkout failed");
          }
          orderRef.current = data.orderId;
          return data.paypalOrderId as string;
        },
        onApprove: async ({ orderID }, actions) => {
          setBusy(true);
          const res = await fetch("/api/paypal/capture", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ orderId: orderRef.current, paypalOrderId: orderID }),
          }).catch(() => null);
          const data = res ? await res.json().catch(() => ({})) : {};
          // Declined card: PayPal's window reopens so the buyer can pay another way.
          if (data.status === "declined") {
            setBusy(false);
            return actions.restart();
          }
          if (res && !res.ok) {
            setBusy(false);
            setError(data.error ?? "Payment failed. You can try again.");
            return;
          }
          // Paid or still processing: the success page waits for the payment.
          router.push(`/p/${page.slug}/success?order=${orderRef.current}`);
        },
        onError: () => {
          setBusy(false);
          setError((e) => e ?? "PayPal couldn't take the payment. Please try again.");
        },
      });
      await buttons.render(paypalRef.current).then(() => setPaypalState("ready"), () => setPaypalState("failed"));
    });
    return () => {
      cancelled = true;
      buttons?.close().catch(() => {});
    };
    // The buttons are set up once; they read the latest form through refs.
  }, [usd, preview, paypalMerchantId, page.currency, page.slug, router]);

  async function applyCouponCode() {
    if (!couponInput.trim()) return;
    setCheckingCoupon(true);
    setCouponError(null);
    const res = await fetch("/api/coupons/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pageId: page.id, code: couponInput }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) setCoupon(data);
    else setCouponError(data.error ?? "Could not check that code");
    setCheckingCoupon(false);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (preview || usd) return;
    setBusy(true);
    setError(null);

    const [sdkReady, res] = await Promise.all([
      loadRazorpay(),
      fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pageId: page.id, ...buyer, responses, couponCode: coupon?.code, offerId: offer && offerSelected ? offer.id : undefined, sourceUrl: window.location.href, source: firstSource(), marketingOptIn: optIn }),
      }),
    ]);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Something went wrong. Please try again.");
      setBusy(false);
      return;
    }
    if (!sdkReady || !window.Razorpay) {
      setError("Could not load the payment window. Check your connection and try again.");
      setBusy(false);
      return;
    }

    const successUrl = `/p/${page.slug}/success?order=${data.orderId}`;
    const rzp = new window.Razorpay({
      key: data.keyId,
      amount: data.amount,
      currency: data.currency,
      order_id: data.razorpayOrderId,
      name: page.title,
      prefill: { name: buyer.name, email: buyer.email, contact: buyer.phone },
      notes: { order_id: data.orderId },
      theme: { color: "#0052ff" },
      handler: async (response: RazorpayResponse) => {
        // Even if this call fails, the success page waits for the webhook.
        await fetch("/api/checkout/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orderId: data.orderId, ...response }),
        }).catch(() => {});
        router.push(successUrl);
      },
      modal: { ondismiss: () => setBusy(false) },
    });
    rzp.on("payment.failed", (r) => setError(r.error?.description ?? "Payment failed. You can try again."));
    rzp.open();
  }

  return (
    // Phone: fills the full-screen checkout (ProductCheckout). Wide: a card.
    <div className="flex flex-1 flex-col bg-canvas px-5 pt-5 @3xl:block @3xl:rounded-3xl @3xl:p-8 @3xl:shadow-soft @3xl:ring-1 @3xl:ring-hairline">
      <p className="hidden text-[20px] font-semibold @3xl:block">Checkout</p>
      <p className="text-[14px] text-muted @3xl:mt-1">Your files arrive by email right after payment.</p>
      <form ref={formRef} onSubmit={onSubmit} className="mt-5 flex flex-1 flex-col gap-4 @3xl:mt-6 @3xl:block @3xl:space-y-4">
        <fieldset disabled={preview} className="contents min-w-0 @3xl:block @3xl:space-y-4">
        <Field label="Full name">
          <input required value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} className={inputClass} autoComplete="name" />
        </Field>
        <Field label="Email" hint="Your files will be sent here">
          <input type="email" required value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} className={inputClass} autoComplete="email" />
        </Field>
        {!usd && (
          <Field label="Phone">
            <input type="tel" required value={buyer.phone} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })} className={inputClass} autoComplete="tel" placeholder="98765 43210" />
          </Field>
        )}
        {fields.map((f) => (
          <Field key={f.id} label={f.required ? f.label : `${f.label} (optional)`}>
            {f.type === "textarea" ? (
              <textarea required={f.required} rows={3} value={responses[f.id] ?? ""} onChange={(e) => setResponses({ ...responses, [f.id]: e.target.value })} className={textareaClass} />
            ) : f.type === "select" ? (
              <select required={f.required} value={responses[f.id] ?? ""} onChange={(e) => setResponses({ ...responses, [f.id]: e.target.value })} className={inputClass}>
                <option value="">Select</option>
                {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input type={f.type === "number" ? "number" : "text"} required={f.required} value={responses[f.id] ?? ""} onChange={(e) => setResponses({ ...responses, [f.id]: e.target.value })} className={inputClass} />
            )}
          </Field>
        ))}
        {couponsEnabled && <div className="rounded-2xl bg-surface-soft p-3">
          {coupon ? (
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span>
                <b className="num">{coupon.code}</b> applied. You save <span className="num text-up">{money(coupon.discountPaise)}</span>
              </span>
              <button type="button" onClick={() => { setCoupon(null); setCouponInput(""); }} className="link">Remove</button>
            </div>
          ) : couponOpen ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCouponCode(); } }}
                  placeholder="Coupon code"
                  className={inputClass}
                  autoCapitalize="characters"
                />
                <Button type="button" variant="secondary" onClick={applyCouponCode} loading={checkingCoupon}>
                  {checkingCoupon ? "Checking" : "Apply"}
                </Button>
              </div>
              {couponError && <p className="text-[13px] text-down">{couponError}</p>}
            </div>
          ) : (
            <button type="button" onClick={() => setCouponOpen(true)} className="link text-[14px]">Have a coupon code?</button>
          )}
        </div>}
        {offer && (
          <label
            className={cx(
              "block cursor-pointer rounded-2xl border-2 border-dashed p-4 transition",
              offerSelected ? "border-primary bg-primary-soft" : "border-hairline bg-canvas hover:border-primary/60",
            )}
          >
            <span className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={offerSelected}
                onChange={(e) => setOfferSelected(e.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-bold uppercase tracking-wide text-primary">{offer.headline}</span>
                  <span className="num shrink-0 text-[15px] font-semibold">{money(offer.pricePaise)}</span>
                </span>
                <span className="mt-2 flex gap-3">
                  {offer.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={offer.imageUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
                  )}
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold leading-snug">
                      {offer.title}
                      {offer.compareAtPaise && offer.compareAtPaise > offer.pricePaise && (
                        <s className="num ml-2 text-[13px] font-normal text-muted">{money(offer.compareAtPaise)}</s>
                      )}
                    </span>
                    {offer.description && <span className="mt-0.5 block text-[13px] leading-snug text-body">{offer.description}</span>}
                  </span>
                </span>
              </span>
            </span>
          </label>
        )}
        {(coupon || (offer && offerSelected)) && (
          <div className="space-y-1 text-[14px]">
            <p className="flex justify-between text-body">
              <span>{page.title}</span>
              <span className="num">{coupon && <s className="mr-2 text-muted">{money(page.amountPaise)}</s>}{money(mainPrice)}</span>
            </p>
            {offer && offerSelected && (
              <p className="flex justify-between text-body"><span>{offer.title}</span><span className="num">{money(offer.pricePaise)}</span></p>
            )}
            <p className="flex items-baseline justify-between border-t border-hairline pt-2 text-[15px]">
              <span className="font-semibold">Total</span>
              <b className="num text-[20px]">{money(payable)}</b>
            </p>
          </div>
        )}
        <label className="flex cursor-pointer items-start gap-3 text-[14px] text-body">
          <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
          <span>Send me updates and offers from {sellerName ?? "the seller"} by email. Unsubscribe any time.</span>
        </label>
        <p className="text-center text-[12px] leading-relaxed text-muted @3xl:pt-1">
          By paying, you agree to share the details above with {sellerName ?? "the seller"} (owner of this page) and Reviewlabs, and to the{" "}
          <a href="/terms" target="_blank" className="underline">terms</a> and{" "}
          <a href="/refund-policy" target="_blank" className="underline">refund policy</a>.
        </p>
        {/* Pinned to the bottom of the screen on phones, so paying is always one tap away. */}
        <div className="sticky bottom-0 mt-auto z-10 -mx-5 space-y-2 border-t border-hairline bg-canvas px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] @3xl:static @3xl:mx-0 @3xl:border-0 @3xl:p-0">
          {error && <p className="text-[14px] font-medium text-down">{error}</p>}
          {usd && !preview ? (
            <>
              <p className="flex items-baseline justify-between text-[15px]">
                <span className="font-semibold">{page.buttonLabel}</span>
                <b className="num text-[20px]">{money(payable)}</b>
              </p>
              {busy && <p className="text-center text-[14px] text-muted">Confirming your payment…</p>}
              <div ref={paypalRef} className={cx("min-h-[48px]", busy && "pointer-events-none opacity-50")} />
              {paypalState === "loading" && <p className="text-center text-[13px] text-muted">Loading PayPal…</p>}
              {paypalState === "failed" && <p className="text-center text-[13px] text-down">PayPal didn&apos;t load. Check your connection or turn off ad blockers, then reload the page.</p>}
              <p className="text-center text-[12px] text-muted">Secured by PayPal · Pay with PayPal or a card</p>
            </>
          ) : (
            <>
              <Button type="submit" variant="hero" className="w-full" loading={busy}>
                {busy ? "Opening payment" : `${page.buttonLabel}: ${money(payable)}`}
              </Button>
              <p className="text-center text-[12px] text-muted @3xl:hidden">{usd ? "Secured by PayPal · Pay with PayPal or a card" : "Secured by Razorpay · UPI, cards, netbanking"}</p>
            </>
          )}
        </div>
        </fieldset>

        {preview && <p className="text-center text-[12px] text-muted">Preview only. Checkout works on your live page.</p>}
      </form>
    </div>
  );
}
