import { redirect } from "next/navigation";
import { requirePlatformModuleAccess } from "@/lib/permissions";

// The printable contract is now a PDF (app/api/contracts/[id]/pdf). Old
// links to this page open that PDF in the browser for printing.
export default async function ContractPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformModuleAccess("Contracts", "VIEW");
  const { id } = await params;
  redirect(`/api/contracts/${encodeURIComponent(id)}/pdf?view=1`);
}
