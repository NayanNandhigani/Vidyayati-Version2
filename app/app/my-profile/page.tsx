import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { staffFormData, staffFormDocuments } from "@/lib/school-staff-form-data";
import StaffApplicationForm from "../employees/StaffApplicationForm";

export const dynamic = "force-dynamic";

// A school staff member fills in their own application profile, like Vidya
// Yati staff do (Nayan, 2026-12-21). Employment and salary are read-only.
export default async function MyStaffProfilePage() {
  const session = await auth();
  if (session?.user.role !== "STAFF") redirect("/app/dashboard");

  const sdb = await getScopedDb();
  const p = await sdb.staffProfile.findFirst({
    where: { userId: session.user.id },
    include: { user: true, profileDocuments: true, reportingManager: { include: { user: { select: { name: true } } } } },
  });
  if (!p) redirect("/app/dashboard");

  return (
    <StaffApplicationForm
      mode="self"
      staffId={p.id}
      staffName={p.user.name}
      data={staffFormData(p)}
      documents={staffFormDocuments(p)}
      managers={p.reportingManager ? [{ id: p.reportingManager.id, name: p.reportingManager.user.name }] : []}
      profileStatus={p.profileStatus}
      reviewNote={p.profileReviewNote ?? ""}
    />
  );
}
