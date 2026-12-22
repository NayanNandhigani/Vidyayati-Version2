import type { Prisma } from "@prisma/client";
import { dateOnlyString, istDateString } from "./ist";
import { genderFromEnum, idProofDisplay, maskTail } from "./school-staff-profile";

type StaffWithUser = Prisma.StaffProfileGetPayload<{ include: { user: true; profileDocuments: true } }>;

/**
 * The school staff application form's starting values for one staff member.
 * Saved Aadhaar (last 4 only) and account numbers come back masked; leaving
 * them unchanged keeps them. An Aadhaar saved by the old form (full number,
 * aadhaar_number) fills Identity proof when none is set yet.
 */
export function staffFormData(p: StaffWithUser): Record<string, string> {
  const fromOldAadhaar = !p.idProofType && p.aadhaarNumber ? p.aadhaarNumber.replace(/\D/g, "") : "";
  return {
    name: p.user.name,
    email: p.user.email ?? "",
    username: p.user.username,
    phone: p.mobilePrimary ?? p.user.phone ?? "",
    dateOfBirth: p.dob ? dateOnlyString(p.dob) : "",
    gender: genderFromEnum(p.gender),
    currentAddress: p.currentAddress ?? "",
    currentCity: p.currentCity ?? "",
    currentState: p.currentState ?? "",
    currentPin: p.currentPin ?? "",
    permanentAddress: p.permanentAddress ?? "",
    permanentCity: p.permanentCity ?? "",
    permanentState: p.permanentState ?? "",
    permanentPin: p.permanentPin ?? "",
    panNumber: p.panNumber ?? "",
    idProofType: p.idProofType ?? (fromOldAadhaar ? "Aadhaar card" : ""),
    idProofNumber: p.idProofType ? idProofDisplay(p.idProofType, p.idProofNumber) : fromOldAadhaar,
    employeeId: p.employeeId ?? "",
    dateJoined: p.dateJoined ? istDateString(p.dateJoined) : "",
    designation: p.designation ?? "",
    department: p.department ?? "",
    employmentType: p.employmentType ?? "",
    staffCategory: p.staffCategory,
    monthlySalary: p.monthlySalary != null ? String(Number(p.monthlySalary)) : "",
    bankAccountName: p.bankAccountName ?? "",
    bankAccountNumber: maskTail(p.bankAccountNumber),
    bankIfsc: p.ifscCode ?? "",
    emergencyName: p.emergencyContactName ?? "",
    emergencyRelation: p.emergencyRelation ?? "",
    emergencyPhone: p.emergencyContactPhone ?? "",
    uanNumber: p.uanNumber ?? "",
    shiftStart: p.shiftStart ?? "",
  };
}

export function staffFormDocuments(p: StaffWithUser) {
  return p.profileDocuments
    .slice()
    .sort((a, b) => a.uploadedAt.getTime() - b.uploadedAt.getTime())
    .map((d) => ({ id: d.id, docType: d.docType, originalName: d.originalName, sizeBytes: d.sizeBytes, status: d.status }));
}
