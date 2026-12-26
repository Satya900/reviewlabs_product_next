import type { MetadataRoute } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentTier } from "@/lib/plans";

// Marketing pages, plus every live storefront, product page and lead magnet of
// a creator whose store is live (paid plan or trial). Built per request so new
// pages show up without a deploy, and so the build never needs the database.
export const dynamic = "force-dynamic";

const BASE = process.env.NEXT_PUBLIC_APP_URL ?? "https://reviewlabs.space";

const routes = ["/", "/features", "/how-it-works", "/pricing", "/custom", "/about", "/contact", "/terms", "/privacy", "/refund-policy", "/delivery-policy", "/data-deletion"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = routes.map((path) => ({ url: path === "/" ? BASE : `${BASE}${path}` }));
  try {
    return [...pages, ...(await creatorUrls())];
  } catch (e) {
    // The marketing pages are still worth serving if the database is down.
    console.error("[sitemap]", (e as Error).message);
    return pages;
  }
}

async function creatorUrls(): Promise<MetadataRoute.Sitemap> {
  const admin = createAdminClient();
  const [{ data: products, error: e1 }, { data: magnets, error: e2 }] = await Promise.all([
    admin.from("payment_pages").select("slug, creator_id, updated_at").eq("status", "live"),
    admin.from("lead_magnets").select("slug, creator_id, updated_at").eq("status", "live"),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  const owners = [...new Set([...(products ?? []), ...(magnets ?? [])].map((r) => r.creator_id as string))];

  // Creators with a storefront handle, or with a live page: only those whose store is live count.
  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id, handle, updated_at, is_admin, plan, plan_status, plan_current_period_end, trial_ends_at")
    .or(owners.length ? `handle.not.is.null,id.in.(${owners.join(",")})` : "handle.not.is.null");
  if (error) throw new Error(error.message);
  const live = new Map((profiles ?? []).filter((p) => currentTier(p) !== "none").map((p) => [p.id as string, p]));
  const own = (r: { creator_id: string }) => live.has(r.creator_id);

  return [
    ...[...live.values()].filter((p) => p.handle).map((p) => ({ url: `${BASE}/@${p.handle}`, lastModified: p.updated_at })),
    ...(products ?? []).filter(own).map((p) => ({ url: `${BASE}/p/${p.slug}`, lastModified: p.updated_at })),
    ...(magnets ?? []).filter(own).map((m) => ({ url: `${BASE}/l/${m.slug}`, lastModified: m.updated_at })),
  ];
}
