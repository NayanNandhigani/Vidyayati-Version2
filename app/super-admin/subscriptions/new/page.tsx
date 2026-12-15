import { redirect } from "next/navigation";

// Create invoice is now a popup on the Subscriptions & Billing page
// (Nayan, 2026-12-15). Old links here open that popup instead.
export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const params = await searchParams;
  redirect(`/super-admin/subscriptions?newInvoice=1${params.school ? `&school=${encodeURIComponent(params.school)}` : ""}`);
}
