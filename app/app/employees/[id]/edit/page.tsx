import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { staffFormData, staffFormDocuments } from "@/lib/school-staff-form-data";
import StaffApplicationForm from "../../StaffApplicationForm";

export const dynamic = "force-dynamic";

// Edit a staff member's application profile. School Admin only: it holds
// PAN, ID, bank and salary details.
export default async function EditStaffProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string }> }) {
  const session = await auth();
  const { id } = await params;
  if (session!.user.role !== "SCHOOL_ADMIN") redirect(`/app/employees/${id}`);
  const { section } = await searchParams;

  const sdb = await getScopedDb();
  const p = await sdb.staffProfile.findFirst({ where: { id }, include: { user: true, profileDocuments: true } });
  if (!p) notFound();

  return (
    <StaffApplicationForm
      mode="edit"
      staffId={p.id}
      staffName={p.user.name}
      data={staffFormData(p)}
      documents={staffFormDocuments(p)}
      profileStatus={p.profileStatus}
      reviewNote={p.profileReviewNote ?? ""}
      initialSection={section}
    />
  );
}
