import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { SignupForm } from "@/components/auth-forms";
import { getProfile } from "@/lib/auth";
import { isCountryCode } from "@/lib/countries";

export const metadata = { title: "Create your account" };

export default async function SignupPage() {
  if (await getProfile()) redirect("/dashboard");
  // Cloudflare's guess at the visitor's country, as a starting point only.
  const geo = (await headers()).get("cf-ipcountry")?.toUpperCase() ?? "";
  return (
    <AuthCard
      title="Create your account"
      sub="Start your 7-day free trial. No card needed: make your first product page and start selling today."
      footer={<>Already have an account? <Link href="/login" className="link">Log in</Link></>}
    >
      <SignupForm defaultCountry={isCountryCode(geo) ? geo : ""} />
    </AuthCard>
  );
}
