import { requirePlan } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { hasProPlan } from "@/lib/plans";
import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { StorefrontEditor } from "./storefront-editor";

export const metadata = { title: "Storefront" };

export default async function StorefrontSettings() {
  const profile = await requirePlan();
  const supabase = await createClient();
  const { data: magnets } = await supabase
    .from("lead_magnets")
    .select("id, slug, title, cover_image_url")
    .eq("status", "live")
    .eq("storefront_visible", true)
    .order("created_at", { ascending: false });
  const { data: pages } = await supabase
    .from("payment_pages")
    .select("id, slug, title, amount_paise, currency, cover_image_url, status, storefront_visible")
    .eq("creator_id", profile.id)
    .neq("status", "archived")
    .order("storefront_position")
    .order("created_at", { ascending: false });

  return (
    <>
      <PageTitle sub="One link for your Instagram bio with all your products, your photo and your socials.">Storefront</PageTitle>
      {!hasProPlan(profile) && (
        <p className="rounded-2xl bg-surface-soft px-4 py-3 text-[14px] text-body">
          Your storefront and product pages show a small &quot;Made with Reviewlabs&quot; badge. <Link href="/dashboard/billing" className="link">Remove it with Pro</Link>.
        </p>
      )}
      <StorefrontEditor
        appUrl={env.appUrl()}
        creatorId={profile.id}
        showBranding={!hasProPlan(profile)}
        initial={{
          handle: profile.handle ?? "",
          name: profile.name ?? "",
          bio: profile.bio ?? "",
          avatarUrl: profile.avatar_url ?? "",
          socials: (profile.social_links ?? {}) as Record<string, string>,
          featuredId: profile.featured_page_id ?? "",
        }}
        magnets={(magnets ?? []).map((m) => ({ id: m.id, slug: m.slug, title: m.title, cover: m.cover_image_url }))}
        pages={(pages ?? []).map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          amountPaise: p.amount_paise,
          currency: p.currency,
          cover: p.cover_image_url,
          live: p.status === "live",
          visible: p.storefront_visible,
        }))}
      />
    </>
  );
}
