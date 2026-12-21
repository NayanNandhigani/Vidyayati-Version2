"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { deleteUploadedFile } from "@/lib/storage";
import { STAFF_DOCUMENTS, validateEmployeeProfile, type EmployeeProfileInput, type FieldErrors } from "@/lib/platform-staff-profile";
import { parseDateOnly } from "@/lib/ist";

export type MyProfileState = { error?: string; fieldErrors?: FieldErrors; saved?: "draft" | "submitted"; at?: number };

const FIELDS: (keyof EmployeeProfileInput)[] = [
  "name", "dateOfBirth", "gender", "phone",
  "currentAddress", "currentCity", "currentState", "currentPin",
  "sameAsCurrent", "permanentAddress", "permanentCity", "permanentState", "permanentPin",
  "panNumber", "idProofType", "idProofNumber",
  "bankAccountName", "bankAccountNumber", "bankAccountNumberConfirm", "bankIfsc",
  "emergencyName", "emergencyRelation", "emergencyPhone", "uanNumber",
];

async function myProfile() {
  const session = await auth();
  if (session?.user.role !== "PLATFORM_STAFF") return null;
  return db.platformStaffProfile.findUnique({ where: { userId: session.user.id }, include: { documents: { select: { docType: true } } } });
}

/** The employee saves (draft) or submits their own profile for Super Admin review. */
export async function saveMyProfile(_prev: MyProfileState, formData: FormData): Promise<MyProfileState> {
  const profile = await myProfile();
  if (!profile) return { error: "Only platform staff can fill in an employee profile." };

  const submit = formData.get("intent") === "submit";
  const input = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "")])) as EmployeeProfileInput;
  const { errors, clean } = validateEmployeeProfile(input, { submit, existing: profile });

  if (submit) {
    const have = new Set(profile.documents.map((d) => d.docType));
    const missing = STAFF_DOCUMENTS.filter((d) => d.required && !have.has(d.type)).map((d) => d.label);
    if (missing.length) errors.documents = `Upload these documents before you submit: ${missing.join(", ")}.`;
  }

  if (Object.keys(errors).length > 0) {
    const n = Object.keys(errors).length;
    return { error: `Please fix ${n} ${n === 1 ? "thing" : "things"} marked below${submit ? " before you submit" : ""}.`, fieldErrors: errors };
  }

  await db.$transaction([
    db.user.update({
      where: { id: profile.userId },
      data: { ...(clean.name ? { name: clean.name } : {}), phone: clean.phone },
    }),
    db.platformStaffProfile.update({
      where: { id: profile.id },
      data: {
        dateOfBirth: clean.dateOfBirth ? parseDateOnly(clean.dateOfBirth) : null,
        gender: clean.gender,
        currentAddress: clean.currentAddress,
        currentCity: clean.currentCity,
        currentState: clean.currentState,
        currentPin: clean.currentPin,
        permanentAddress: clean.permanentAddress,
        permanentCity: clean.permanentCity,
        permanentState: clean.permanentState,
        permanentPin: clean.permanentPin,
        panNumber: clean.panNumber,
        idProofType: clean.idProofType,
        idProofNumber: clean.idProofNumber,
        bankAccountName: clean.bankAccountName,
        bankAccountNumber: clean.bankAccountNumber,
        bankIfsc: clean.bankIfsc,
        emergencyName: clean.emergencyName,
        emergencyRelation: clean.emergencyRelation,
        emergencyPhone: clean.emergencyPhone,
        uanNumber: clean.uanNumber,
        // Any change after submitting or verifying goes back for review.
        profileStatus: submit ? "SUBMITTED" : "DRAFT",
        ...(submit ? { profileSubmittedAt: new Date() } : {}),
        profileVerifiedAt: null,
      },
    }),
  ]);

  revalidatePath("/super-admin/my-profile");
  revalidatePath("/super-admin/staff");
  return { saved: submit ? "submitted" : "draft", at: Date.now() };
}

/** The employee removes one of their own documents, unless Super Admin has already verified it. */
export async function deleteMyDocument(documentId: string): Promise<{ error?: string }> {
  const profile = await myProfile();
  if (!profile) return { error: "Only platform staff can change their documents." };
  const doc = await db.platformStaffDocument.findFirst({ where: { id: documentId, staffId: profile.id } });
  if (!doc) return { error: "Document not found." };
  if (doc.status === "VERIFIED") return { error: "This document is verified. Ask Super Admin if it needs to change." };
  await db.platformStaffDocument.delete({ where: { id: doc.id } });
  await deleteUploadedFile(doc.storagePath);
  revalidatePath("/super-admin/my-profile");
  return {};
}
