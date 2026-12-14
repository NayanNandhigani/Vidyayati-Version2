"use server";

import { revalidatePath } from "next/cache";
import { Prisma, Gender } from "@prisma/client";
import { auth } from "@/auth";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { enrollStudent } from "@/lib/domain/enrollment";
import { generateInstalmentsForStudent } from "@/lib/fee-instalments";
import { nextAdmissionNumber } from "@/lib/admission-number";
import { validateDob, validateOptionalPhone, validateOptionalEmail, normalizeIndianMobile } from "@/lib/validation";
import { createGuardianAccountForEnquiry } from "./guardian";
import { UserError, requireMoney, runAction } from "@/lib/action-result";

export type ApplicationFields = {
  photoPath: string | null;
  dob: string | null;
  gender: Gender | null;
  bloodGroup: string | null;
  nationality: string | null;
  caste: string | null;
  religionCategory: string | null;
  motherTongue: string | null;
  studentAadhaarNumber: string | null;
  fatherName: string | null;
  motherName: string | null;
  guardianName: string | null;
  fatherOccupation: string | null;
  motherOccupation: string | null;
  contactNumber2: string | null;
  annualIncome: string | null;
  email: string | null;
  parentAadhaarNumber: string | null;
  permanentAddress: string | null;
  currentAddress: string | null;
  pincode: string | null;
  allergiesConditions: string | null;
  emergencyContactName: string | null;
  emergencyContactNumber: string | null;
  familyDoctorContact: string | null;
  udiseNumber: string | null;
  penNumber: string | null;
};

export async function updateApplicationDetails(enquiryId: string, fields: ApplicationFields): Promise<{ error?: string }> {
  await requireModuleAccess("Admissions", "EDIT");
  const dobError = fields.dob ? validateDob(fields.dob, 2, 20) : null;
  if (dobError) return { error: dobError };
  for (const [value, label] of [[fields.contactNumber2, "Contact number 2"], [fields.emergencyContactNumber, "Emergency contact number"], [fields.familyDoctorContact, "Family doctor's contact"]] as const) {
    const err = value ? validateOptionalPhone(value, label) : null;
    if (err) return { error: err };
  }
  const emailErr = fields.email ? validateOptionalEmail(fields.email) : null;
  if (emailErr) return { error: emailErr };
  const phone = (v: string | null) => (v ? normalizeIndianMobile(v) : null);

  const sdb = await getScopedDb();
  await sdb.admissionEnquiry.update({
    where: { id: enquiryId },
    data: {
      ...fields,
      contactNumber2: phone(fields.contactNumber2),
      emergencyContactNumber: phone(fields.emergencyContactNumber),
      familyDoctorContact: phone(fields.familyDoctorContact),
      dob: fields.dob ? new Date(fields.dob) : null,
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
    const nameParts = enquiry.applicantName.trim().split(/\s+/);
    const surname = nameParts.length > 1 ? nameParts.pop()! : "";
    const firstName = nameParts.join(" ");

    const student = await sdb.$transaction(async (tx) => {
      const student = await tx.student.create({
        data: scopedCreateData<Prisma.StudentUncheckedCreateInput>({
          firstName,
          surname,
          admissionNo,
          classId,
          status: "ACTIVE",
          dob: enquiry.dob,
          gender: enquiry.gender,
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
    return { studentId: student.id, guardianUsername: guardian?.username ?? null, guardianName: guardian?.guardianName ?? null, guardianPassword: guardian?.password ?? null };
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
