import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { dateOnlyString, istDateString } from "@/lib/ist";
import { idProofDisplay, maskTail } from "@/lib/platform-staff-profile";
import MyProfileForm, { type MyProfileData } from "./MyProfileForm";

export const dynamic = "force-dynamic";

// Platform staff fill in their own employee profile here (Nayan, 2026-12-21).
// Super Admin accounts have no staff profile, so they are sent to Staff.
export default async function MyProfilePage() {
  const session = await auth();
  if (session?.user.role !== "PLATFORM_STAFF") redirect("/super-admin/staff");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    include: { platformStaffProfile: { include: { documents: { orderBy: { uploadedAt: "asc" } } } } },
  });
  const p = user?.platformStaffProfile;
  if (!user || !p) redirect("/super-admin/dashboard");

  const data: MyProfileData = {
    name: user.name,
    email: user.email ?? "",
    phone: user.phone ?? "",
    dateOfBirth: p.dateOfBirth ? dateOnlyString(p.dateOfBirth) : "",
    gender: p.gender ?? "",
    currentAddress: p.currentAddress ?? "",
    currentCity: p.currentCity ?? "",
    currentState: p.currentState ?? "",
    currentPin: p.currentPin ?? "",
    permanentAddress: p.permanentAddress ?? "",
    permanentCity: p.permanentCity ?? "",
    permanentState: p.permanentState ?? "",
    permanentPin: p.permanentPin ?? "",
    panNumber: p.panNumber ?? "",
    idProofType: p.idProofType ?? "",
    idProofNumber: idProofDisplay(p.idProofType, p.idProofNumber),
    bankAccountName: p.bankAccountName ?? "",
    // The saved account number comes back masked; leaving it as is keeps it.
    bankAccountNumber: maskTail(p.bankAccountNumber),
    bankIfsc: p.bankIfsc ?? "",
    emergencyName: p.emergencyName ?? "",
    emergencyRelation: p.emergencyRelation ?? "",
    emergencyPhone: p.emergencyPhone ?? "",
    uanNumber: p.uanNumber ?? "",
    employeeCode: p.employeeCode ?? "",
    dateJoined: p.dateJoined ? istDateString(p.dateJoined) : "",
    title: p.title ?? "",
    department: p.department ?? "",
    employmentType: p.employmentType ?? "",
    monthlySalary: p.monthlySalary ? Number(p.monthlySalary) : null,
    profileStatus: p.profileStatus,
    reviewNote: p.profileReviewNote ?? "",
    documents: p.documents.map((d) => ({ id: d.id, docType: d.docType, originalName: d.originalName, sizeBytes: d.sizeBytes, status: d.status })),
  };

  return <MyProfileForm data={data} />;
}
