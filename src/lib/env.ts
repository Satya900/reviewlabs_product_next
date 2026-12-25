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
  // Razorpay: the only payment gateway, for store checkout and plan billing.
  razorpayKeyId: () => required("NEXT_PUBLIC_RAZORPAY_KEY_ID"),
  razorpayKeySecret: () => required("RAZORPAY_KEY_SECRET"),
  razorpayWebhookSecret: () => required("RAZORPAY_WEBHOOK_SECRET"),
  razorpayEnabled: () => Boolean(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  // One subscription plan per tier, interval and currency: RAZORPAY_PLAN_PRO_YEARLY_ID
  // (rupees) or RAZORPAY_PLAN_PRO_YEARLY_USD_ID (US dollars).
  razorpayPlanId: (tier: "creator" | "pro", interval: "month" | "year", currency: "INR" | "USD") =>
    required(`RAZORPAY_PLAN_${tier.toUpperCase()}_${interval === "year" ? "YEARLY" : "MONTHLY"}${currency === "USD" ? "_USD" : ""}_ID`),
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
