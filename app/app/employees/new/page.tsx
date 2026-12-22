import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import StaffApplicationForm from "../StaffApplicationForm";

// Add staff: the full staff application form, same as the Vidya Yati staff
// form, for every school (Nayan, 2026-12-21; no feature switch).
export default async function NewStaffPage() {
  const session = await auth();
  if (session!.user.role !== "SCHOOL_ADMIN") redirect("/app/employees");

  const sdb = await getScopedDb();
  const count = await sdb.staffProfile.count();

  return (
    <StaffApplicationForm
      mode="add"
      data={{ employeeId: `EMP-${String(count + 1).padStart(4, "0")}` }}
      documents={[]}
    />
  );
}
