import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppShell } from "@/components/app-shell";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const profile = await requireAdmin();
  const db = createAdminClient();
  const { count: autodmWaiting } = await db.from("autodm_access_requests").select("creator_id", { count: "exact", head: true }).eq("status", "pending");
  const nav = [
    { href: "/admin", label: "Creators", exact: true },
    { href: "/admin/orders", label: "All orders" },
    { href: "/admin/payouts", label: "Payouts" },
    { href: "/admin/requests", label: "Requests" },
    { href: "/admin/autodm", label: autodmWaiting ? `AutoDM access (${autodmWaiting})` : "AutoDM access" },
    { href: "/admin/invoices", label: "Invoices" },
    { href: "/dashboard", label: "Back to dashboard", exact: true },
  ];
  return (
    <AppShell label="Admin panel" nav={nav} email={profile.email}>
      {children}
    </AppShell>
  );
}
