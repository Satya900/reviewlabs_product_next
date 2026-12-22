import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export const env = {
  appUrl: () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabasePublishableKey: () => required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  supabaseSecretKey: () => required("SUPABASE_SECRET_KEY"),
  // PayPal: store checkout and plan billing. "sandbox" until PAYPAL_ENV=live.
  paypalEnv: (): "sandbox" | "live" => (process.env.PAYPAL_ENV === "live" ? "live" : "sandbox"),
  paypalClientId: () => required("NEXT_PUBLIC_PAYPAL_CLIENT_ID"),
  paypalClientSecret: () => required("PAYPAL_CLIENT_SECRET"),
  paypalWebhookId: () => required("PAYPAL_WEBHOOK_ID"),
  paypalEnabled: () => Boolean(process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET),
  // PayPal subscription plans (scripts/create-paypal-plans.mjs), one per tier and interval.
  paypalPlanId: (tier: "creator" | "pro", interval: "month" | "year") =>
    required(`PAYPAL_PLAN_${tier.toUpperCase()}_${interval === "year" ? "YEARLY" : "MONTHLY"}_ID`),
  // Razorpay: plan billing in rupees for creators in India.
  razorpayKeyId: () => required("NEXT_PUBLIC_RAZORPAY_KEY_ID"),
  razorpayKeySecret: () => required("RAZORPAY_KEY_SECRET"),
  razorpayWebhookSecret: () => required("RAZORPAY_WEBHOOK_SECRET"),
  razorpayEnabled: () => Boolean(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  razorpayPlanId: (tier: "creator" | "pro", interval: "month" | "year") =>
    required(`RAZORPAY_PLAN_${tier.toUpperCase()}_${interval === "year" ? "YEARLY" : "MONTHLY"}_ID`),
  // RazorpayX (weekly creator payouts) has its own API keys. Until the account
  // number is set, payouts are made by hand from the admin panel.
  razorpayxAccountNumber: () => process.env.RAZORPAYX_ACCOUNT_NUMBER || null,
  razorpayxKeyId: () => required("RAZORPAYX_KEY_ID"),
  razorpayxKeySecret: () => required("RAZORPAYX_KEY_SECRET"),
  razorpayxWebhookSecret: () => required("RAZORPAYX_WEBHOOK_SECRET"),
  encryptionKey: () => required("ENCRYPTION_KEY"),
  // Meta app for Instagram AutoDM (Instagram API with Unified Login).
  metaAppId: () => required("META_APP_ID"),
  metaAppSecret: () => required("META_APP_SECRET"),
  metaLoginConfigId: () => required("META_LOGIN_CONFIG_ID"),
  instagramWebhookVerifyToken: () => required("INSTAGRAM_WEBHOOK_VERIFY_TOKEN"),
  metaGraphVersion: () => process.env.META_GRAPH_VERSION ?? "v26.0",
  // Tests point this at a local stand-in for Meta's API.
  metaGraphBase: () => process.env.META_GRAPH_BASE ?? "https://graph.facebook.com",
  // AutoDM for every Pro creator (after Meta approves the app); otherwise by invitation.
  autodmOpen: () => process.env.AUTODM_OPEN === "true",
  autodmEnabled: () => Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_LOGIN_CONFIG_ID),
  cronSecret: () => required("CRON_SECRET"),
  resendApiKey: () => process.env.RESEND_API_KEY || null,
  // Broadcast emails per day across all creators, so receipts and invoices
  // always have room (Resend Free allows 100 a day in total).
  broadcastDailyCap: () => Math.max(0, Number(process.env.BROADCAST_DAILY_CAP ?? 60) || 0),
  emailFrom: () => process.env.EMAIL_FROM ?? "Reviewlabs <no-reply@reviewlabs.space>",
  // 0 or unset = lifetime access (links never expire).
  downloadTtlDays: (): number | null => {
    const days = Number(process.env.DOWNLOAD_LINK_TTL_DAYS ?? 0);
    return days > 0 ? days : null;
  },
  // Per-link cap against public link sharing; buyers can reset it by
  // requesting a fresh link with their email.
  downloadMaxPerGrant: () => Number(process.env.DOWNLOAD_MAX_PER_GRANT ?? 50),
};
