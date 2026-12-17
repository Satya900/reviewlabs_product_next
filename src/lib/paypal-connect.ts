import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";
import { createState, readState } from "@/lib/meta-signature";

// The "Log in with PayPal" round trip: a signed state plus a cookie nonce, so
// the callback only accepts logins this browser started.

export const STATE_COOKIE = "rl_pp_state";

function stateKey(): Buffer {
  return crypto.createHmac("sha256", Buffer.from(env.encryptionKey(), "base64")).update("paypal-state:v1").digest();
}

export const redirectUri = () => `${env.appUrl()}/api/paypal/callback`;

// Where the creator goes back to after connecting.
export const returnPaths = { settings: "/dashboard/settings", setup: "/dashboard/setup/paypal" } as const;
export type ReturnTo = keyof typeof returnPaths;

export function newLoginState(userId: string, returnTo: ReturnTo): { state: string; nonce: string } {
  const nonce = crypto.randomBytes(16).toString("base64url");
  return { state: createState(stateKey(), userId, `${returnTo}.${nonce}`), nonce: `${returnTo}.${nonce}` };
}

// The user id and return page, or null when the state isn't this browser's.
export function checkLoginState(state: string, nonce: string | undefined): { userId: string; returnTo: ReturnTo } | null {
  const userId = readState(stateKey(), state, nonce);
  if (!userId || !nonce) return null;
  const returnTo = nonce.split(".")[0];
  return { userId, returnTo: returnTo === "setup" ? "setup" : "settings" };
}
