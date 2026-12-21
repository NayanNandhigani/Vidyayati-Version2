"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { parseDateOnly } from "@/lib/ist";
import { validateEmployment, type EmploymentInput, type FieldErrors } from "@/lib/platform-staff-profile";

// Super Admin side of the platform staff employee profile: Employment and
// salary, and the review (verify / request changes). Super Admin only.

export type EmploymentState = { error?: string; fieldErrors?: FieldErrors; saved?: number };

async function isSuperAdmin() {
  const session = await auth();
  return session?.user.role === "SUPER_ADMIN";
}

function revalidate(userId: string) {
  revalidatePath("/super-admin/staff");
  revalidatePath(`/super-admin/staff/${userId}/profile`);
  revalidatePath("/super-admin/my-profile");
}

export async function saveEmployment(_prev: EmploymentState, formData: FormData): Promise<EmploymentState> {
  if (!(await isSuperAdmin())) return { error: "Only a Super Admin can change employment details." };
  const userId = String(formData.get("userId") ?? "");
  const profile = await db.platformStaffProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) return { error: "Staff profile not found." };

  const keys: (keyof EmploymentInput)[] = ["employeeCode", "dateJoined", "title", "department", "employmentType", "monthlySalary"];
  const input = Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")])) as EmploymentInput;
  const { errors, clean } = validateEmployment(input);

  if (clean.employeeCode && !errors.employeeCode) {
    const taken = await db.platformStaffProfile.findFirst({ where: { employeeCode: clean.employeeCode, NOT: { id: profile.id } }, select: { id: true } });
    if (taken) errors.employeeCode = "Another staff member already has this employee ID.";
  }
  if (Object.keys(errors).length) return { error: "Please fix the fields marked below.", fieldErrors: errors };

  await db.platformStaffProfile.update({
    where: { id: profile.id },
    data: {
      employeeCode: clean.employeeCode,
      dateJoined: clean.dateJoined ? parseDateOnly(clean.dateJoined) : null,
      title: clean.title,
      department: clean.department,
      employmentType: clean.employmentType,
      monthlySalary: clean.monthlySalary,
    },
  });
  revalidate(userId);
  return { saved: Date.now() };
}

export async function reviewStaffProfile(userId: string, decision: "verify" | "changes", note: string): Promise<{ error?: string }> {
  if (!(await isSuperAdmin())) return { error: "Only a Super Admin can review staff profiles." };
  const profile = await db.platformStaffProfile.findUnique({ where: { userId }, select: { id: true, profileStatus: true } });
  if (!profile) return { error: "Staff profile not found." };

  const trimmed = note.trim().slice(0, 1000);
  if (decision === "changes") {
    if (trimmed.length < 5) return { error: "Tell the employee what to change (at least a few words)." };
    await db.platformStaffProfile.update({ where: { id: profile.id }, data: { profileStatus: "CHANGES_REQUESTED", profileReviewNote: trimmed, profileVerifiedAt: null } });
  } else {
    if (profile.profileStatus !== "SUBMITTED") return { error: "Only a submitted profile can be verified." };
    await db.$transaction([
      db.platformStaffProfile.update({ where: { id: profile.id }, data: { profileStatus: "VERIFIED", profileVerifiedAt: new Date(), profileReviewNote: null } }),
      db.platformStaffDocument.updateMany({ where: { staffId: profile.id, status: "TO_REVIEW" }, data: { status: "VERIFIED", reviewedAt: new Date() } }),
    ]);
  }
  revalidate(userId);
  return {};
}

export async function setStaffDocumentStatus(documentId: string, status: "VERIFIED" | "TO_REVIEW"): Promise<{ error?: string }> {
  if (!(await isSuperAdmin())) return { error: "Only a Super Admin can verify documents." };
  const doc = await db.platformStaffDocument.findUnique({ where: { id: documentId }, include: { staff: { select: { userId: true } } } });
  if (!doc) return { error: "Document not found." };
  await db.platformStaffDocument.update({ where: { id: doc.id }, data: { status, reviewedAt: status === "VERIFIED" ? new Date() : null } });
  revalidate(doc.staff.userId);
  return {};
}
