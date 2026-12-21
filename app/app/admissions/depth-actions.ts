"use server";

import { revalidatePath } from "next/cache";
import { Prisma, type StudentCategory } from "@prisma/client";
import { auth } from "@/auth";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { enrollStudent } from "@/lib/domain/enrollment";
import { generateInstalmentsForStudent } from "@/lib/fee-instalments";
import { nextAdmissionNumber } from "@/lib/admission-number";
import { cleanPhone, normalizeIndianMobile } from "@/lib/validation";
import { enquiryToProfile, parseProfile, toEnquiryColumns, toStudentColumns, type ProfileErrors, type ProfileValues } from "@/lib/student-profile";
import { createGuardianAccountForEnquiry } from "./guardian";
import { UserError, requireMoney, runAction } from "@/lib/action-result";

// The application form is the sectioned student form (Nayan, 2026-12-21:
// every field optional) plus a few older application fields kept under
// "Other details".
export type ApplicationOtherFields = {
  religionCategory: string; // General / OBC / SC / ST / EWS
  annualIncome: string;
  guardianName: string;
  contactNumber2: string;
  currentAddress: string;
};

const CATEGORY_OPTIONS = ["General", "OBC", "SC", "ST", "EWS"];

export async function updateApplicationDetails(
  enquiryId: string,
  profile: ProfileValues,
  other: ApplicationOtherFields
): Promise<{ error?: string; fieldErrors?: ProfileErrors & Partial<Record<keyof ApplicationOtherFields, string>> }> {
  await requireModuleAccess("Admissions", "EDIT");
  const parsed = parseProfile(profile);
  const fieldErrors: ProfileErrors & Partial<Record<keyof ApplicationOtherFields, string>> = { ...(parsed.errors ?? {}) };
  const t = (v: string) => (v ?? "").trim();
  const contact2 = cleanPhone(other.contactNumber2, "Contact number 2");
  if (contact2.error) fieldErrors.contactNumber2 = contact2.error;
  if (t(other.religionCategory) && !CATEGORY_OPTIONS.includes(t(other.religionCategory))) fieldErrors.religionCategory = "Pick a category from the list.";
  if (t(other.annualIncome).length > 40) fieldErrors.annualIncome = "Annual income is too long (40 characters at most).";
  if (t(other.guardianName).length > 80) fieldErrors.guardianName = "Guardian's name is too long (80 characters at most).";
  if (t(other.currentAddress).length > 500) fieldErrors.currentAddress = "Address is too long (500 characters at most).";
  if (Object.keys(fieldErrors).length > 0 || !parsed.data) return { error: "Please fix the highlighted fields.", fieldErrors };

  const name = [parsed.data.firstName, parsed.data.lastName].filter(Boolean).join(" ");
  const sdb = await getScopedDb();
  await sdb.admissionEnquiry.update({
    where: { id: enquiryId },
    data: {
      ...toEnquiryColumns(parsed.data),
      ...(name ? { applicantName: name } : {}),
      religionCategory: t(other.religionCategory) || null,
      annualIncome: t(other.annualIncome) || null,
      guardianName: t(other.guardianName) || null,
      contactNumber2: contact2.value ?? null,
      currentAddress: t(other.currentAddress) || null,
    },
  });
  revalidatePath("/app/admissions");
  revalidatePath(`/app/admissions/${enquiryId}`);
  return {};
}

/** The "Admit" button on a filled-in Application — flags it to the School Admin instead of creating the student immediately. */
export async function submitForAdmitApproval(enquiryId: string) {
  await requireModuleAccess("Admissions", "EDIT");
  const sdb = await getScopedDb();
  await sdb.admissionEnquiry.update({
    where: { id: enquiryId },
    data: { approvalStatus: "PENDING", submittedForApprovalAt: new Date() },
  });
  revalidatePath("/app/admissions");
  revalidatePath(`/app/admissions/${enquiryId}`);
}

/**
 * The School Admin's approval step — picks the real Class (the Enquiry
 * only ever held a free-text classApplied) and, optionally, an opening
 * fee for the new student (reuses FeeAdjustment, same mechanism as the
 * Fees module's own "additional charge", rather than inventing a second
 * one). Creates the Student, generates their fee instalments, and
 * creates/links the Guardian(s) captured on the application.
 */
export async function approveAdmissionWithFee(
  enquiryId: string,
  classId: string,
  openingFeeDescription: string | null,
  openingFeeAmount: number | null,
  chargedFee: number | null
) {
  return runAction(async () => {
    await requireModuleAccess("Admissions", "EDIT");
    const session = await auth();
    if (session!.user.role !== "SCHOOL_ADMIN") throw new UserError("Only a School Admin can approve an admission.");
    const sdb = await getScopedDb();

    requireMoney(openingFeeAmount, "Opening fee amount");
    requireMoney(chargedFee, "Charged fee");
    const enquiry = await sdb.admissionEnquiry.findUniqueOrThrow({ where: { id: enquiryId } });
    if (enquiry.approvalStatus !== "PENDING") throw new UserError("This application isn't pending approval.");

    const targetClass = await sdb.class.findUniqueOrThrow({ where: { id: classId }, select: { grade: true, yearId: true } });

    if (chargedFee != null) {
      const feeDefault = await sdb.classFeeDefault.findUnique({ where: { yearId_grade: { yearId: targetClass.yearId, grade: targetClass.grade } } });
      if (feeDefault && chargedFee > Number(feeDefault.actualFee)) {
        throw new UserError("Charged fee can't be more than the actual fee.");
      }
    }

    const admissionNo = await nextAdmissionNumber(sdb, session!.user.schoolId!);
    // Everything captured on the application carries over to the new
    // Student, so the profile shows the same sections. Values were checked
    // when the application was saved; anything that no longer passes the
    // checks is left blank rather than blocking the admission.
    const profile = enquiryToProfile(enquiry);
    const parsedProfile = parseProfile(profile);
    const carried = parsedProfile.data ? toStudentColumns(parsedProfile.data) : { dob: enquiry.dob, gender: enquiry.gender };
    const firstName = profile.firstName.trim() || enquiry.applicantName.trim();
    const surname = profile.lastName.trim();
    const CATEGORY: Record<string, StudentCategory> = { General: "GENERAL", OBC: "OBC", SC: "SC", ST: "ST", EWS: "EWS" };

    const student = await sdb.$transaction(async (tx) => {
      const student = await tx.student.create({
        data: scopedCreateData<Prisma.StudentUncheckedCreateInput>({
          admissionNo,
          classId,
          status: "ACTIVE",
          ...carried,
          firstName,
          surname,
          primaryMobile: normalizeIndianMobile(enquiry.parentContact),
          email: profile.fatherEmail || profile.motherEmail || enquiry.email || null,
          guardianName: enquiry.guardianName,
          address: enquiry.currentAddress,
          category: enquiry.religionCategory ? (CATEGORY[enquiry.religionCategory] ?? null) : null,
          chargedFee,
        }),
      });
      await enrollStudent(student.id, classId, undefined, tx);

      if (openingFeeAmount && openingFeeAmount > 0) {
        await tx.feeAdjustment.create({
          data: scopedCreateData<Prisma.FeeAdjustmentUncheckedCreateInput>({
            studentId: student.id,
            description: openingFeeDescription?.trim() || "Admission fee",
            amount: openingFeeAmount,
          }),
        });
      }

      await tx.admissionEnquiry.update({
        where: { id: enquiryId },
        data: { stage: "ADMITTED", convertedStudentId: student.id, approvalStatus: "APPROVED", approvalActionAt: new Date() },
      });

      return student;
    });

    await generateInstalmentsForStudent(sdb, student.id, classId, targetClass.yearId);
    const guardian = await createGuardianAccountForEnquiry(sdb, enquiry, student.id);

    revalidatePath("/app/admissions");
    revalidatePath("/app/students");
    revalidatePath("/app/fees");
    return { studentId: student.id, guardianUsername: guardian?.username ?? null, guardianName: guardian?.guardianName ?? null };
  }, "approveAdmissionWithFee");
}

export async function rejectAdmission(enquiryId: string, reason: string) {
  return runAction(async () => {
    await requireModuleAccess("Admissions", "EDIT");
    const session = await auth();
    if (session!.user.role !== "SCHOOL_ADMIN") throw new UserError("Only a School Admin can reject an admission.");
    if (!reason.trim()) throw new UserError("A rejection reason is required.");
    const sdb = await getScopedDb();
    await sdb.admissionEnquiry.update({
      where: { id: enquiryId },
      data: { approvalStatus: "REJECTED", approvalActionAt: new Date(), rejectionReason: reason.trim() },
    });
    revalidatePath("/app/admissions");
    revalidatePath(`/app/admissions/${enquiryId}`);
  }, "rejectAdmission");
}
