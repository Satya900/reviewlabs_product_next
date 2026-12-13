import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { creatorTier } from "@/lib/plans-server";
import type { StorefrontData } from "@/components/storefront-view";

// Public storefront data. Only safe profile fields and live, visible pages.
export const getStorefront = cache(async (handle: string): Promise<(StorefrontData & { creatorId: string; storeLive: boolean }) | null> => {
  const clean = handle.toLowerCase();
  if (!/^[a-z0-9_.]{3,30}$/.test(clean)) return null;
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, name, handle, bio, avatar_url, social_links, featured_page_id")
    .eq("handle", clean)
    .maybeSingle();
  if (!profile) return null;

  const [{ data: pages }, { data: magnets }, tier] = await Promise.all([
    admin
      .from("payment_pages")
      .select("id, slug, title, amount_paise, currency, cover_image_url")
      .eq("creator_id", profile.id)
      .eq("status", "live")
      .eq("storefront_visible", true)
      .order("storefront_position")
      .order("created_at", { ascending: false }),
    admin
      .from("lead_magnets")
      .select("id, slug, title, cover_image_url")
      .eq("creator_id", profile.id)
      .eq("status", "live")
      .eq("storefront_visible", true)
      .order("created_at", { ascending: false }),
    creatorTier(profile.id),
  ]);

  return {
    creatorId: profile.id,
    name: profile.name ?? "",
    handle: profile.handle,
    bio: profile.bio ?? "",
    avatarUrl: profile.avatar_url,
    socials: (profile.social_links ?? {}) as Record<string, string>,
    featuredId: profile.featured_page_id,
    // "Made with Reviewlabs" unless on Pro (removing it is a Pro feature).
    showBranding: tier !== "pro",
    storeLive: tier !== "none",
    products: [
      ...(pages ?? []).map((p) => ({ id: p.id, href: `/p/${p.slug}`, title: p.title, amountPaise: p.amount_paise, currency: p.currency, isFree: false, cover: p.cover_image_url })),
      ...(magnets ?? []).map((m) => ({ id: m.id, href: `/l/${m.slug}`, title: m.title, amountPaise: 0, isFree: true, cover: m.cover_image_url })),
    ],
  };
});
