"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { initialPasswordFields } from "@/lib/initial-password";
import { deleteUploadedFile } from "@/lib/storage";
import { parseDateOnly } from "@/lib/ist";
import { normalizeDepartment } from "@/lib/staff";
import { STAFF_DOCUMENTS, genderToEnum, sectionOfField, validateSchoolStaffForm, type FieldErrors, type SchoolStaffClean } from "@/lib/school-staff-profile";

// School staff application form (Add staff, Edit profile, My profile) and
// the School Admin's review. Same rules as the Vidya Yati staff profile
// (Nayan, 2026-12-21). PAN, ID, bank, salary and the documents are only for
// the School Admin and the staff member themself.

export type StaffProfileFormState = {
  error?: string;
  fieldErrors?: FieldErrors;
  /** The first section with a problem, so the form can open it. */
  section?: string;
  saved?: "draft" | "submitted";
  staffId?: string;
  at?: number;
};

function formInput(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

function failed(errors: FieldErrors, submit: boolean): StaffProfileFormState {
  const keys = Object.keys(errors);
  const order = ["personal", "address", "identification", "employment", "payroll", "emergency", "documents", "other"];
  const section = keys.map(sectionOfField).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
  return { error: `Please fix ${keys.length} ${keys.length === 1 ? "thing" : "things"} marked in red${submit ? " before you submit" : ""}.`, fieldErrors: errors, section };
}

/** Profile columns from a checked form. `self` leaves out what only the School Admin sets. */
function profileData(c: SchoolStaffClean, mode: "add" | "edit" | "self") {
  const e = c.employee;
  const o = c.other;
  const data: Prisma.StaffProfileUncheckedUpdateInput = {
    dob: e.dateOfBirth ? parseDateOnly(e.dateOfBirth) : null,
    gender: genderToEnum(e.gender),
    mobilePrimary: e.phone,
    currentAddress: e.currentAddress,
    currentCity: e.currentCity,
    currentState: e.currentState,
    currentPin: e.currentPin,
    permanentAddress: e.permanentAddress,
    permanentCity: e.permanentCity,
    permanentState: e.permanentState,
    permanentPin: e.permanentPin,
    panNumber: e.panNumber,
    idProofType: e.idProofType,
    idProofNumber: e.idProofNumber,
    bankAccountName: e.bankAccountName,
    bankAccountNumber: e.bankAccountNumber,
    ifscCode: e.bankIfsc,
    emergencyContactName: e.emergencyName,
    emergencyRelation: e.emergencyRelation,
    emergencyContactPhone: e.emergencyPhone,
    uanNumber: e.uanNumber,
    bloodGroup: o.bloodGroup,
    maritalStatus: o.maritalStatus,
    nationality: o.nationality,
    mobileAlternate: o.mobileAlternate,
    driversLicenseNo: o.driversLicenseNo,
    qualifications: o.qualifications,
    specialization: o.specialization,
    teachingCertification: o.teachingCertification,
    yearsOfExperience: o.yearsOfExperience,
    previousEmployerName: o.previousEmployerName,
    previousDesignation: o.previousDesignation,
    bankName: o.bankName,
    pfNumber: o.pfNumber,
    esiNumber: o.esiNumber,
  };
  if (mode !== "self") {
    const m = c.employment;
    Object.assign(data, {
      employeeId: m.employeeId,
      dateJoined: m.dateJoined ? parseDateOnly(m.dateJoined) : null,
      designation: m.designation,
      department: m.department ? normalizeDepartment(m.department) ?? m.department : null,
      employmentType: m.employmentType,
      monthlySalary: m.monthlySalary,
      ...(m.staffCategory ? { staffCategory: m.staffCategory } : {}),
      reportingManagerId: o.reportingManagerId,
      workLocation: o.workLocation,
      salaryPayGrade: o.salaryPayGrade,
      shiftStart: o.shiftStart,
    });
  }
  return data;
}

async function checkUnique(sdb: Awaited<ReturnType<typeof getScopedDb>>, c: SchoolStaffClean, errors: FieldErrors, ids: { staffId?: string; userId?: string }) {
  if (c.employment.employeeId && !errors.employeeId) {
    const taken = await sdb.staffProfile.findFirst({ where: { employeeId: c.employment.employeeId, ...(ids.staffId ? { NOT: { id: ids.staffId } } : {}) }, select: { id: true } });
    if (taken) errors.employeeId = "Another staff member already has this employee ID.";
  }
  if (c.email && !errors.email) {
    const taken = await db.user.findFirst({ where: { email: c.email, ...(ids.userId ? { NOT: { id: ids.userId } } : {}) }, select: { id: true } });
    if (taken) errors.email = "This email is already used by another account.";
  }
  if (c.other.reportingManagerId && !errors.reportingManagerId) {
    if (c.other.reportingManagerId === ids.staffId) errors.reportingManagerId = "A staff member can't report to themself.";
    else if (!(await sdb.staffProfile.findFirst({ where: { id: c.other.reportingManagerId }, select: { id: true } }))) errors.reportingManagerId = "Choose a reporting manager from the list.";
  }
}

async function missingRequiredDocs(staffId: string): Promise<string[]> {
  const sdb = await getScopedDb();
  const have = new Set((await sdb.staffProfileDocument.findMany({ where: { staffId }, select: { docType: true } })).map((d) => d.docType));
  return STAFF_DOCUMENTS.filter((d) => d.required && !have.has(d.type)).map((d) => d.label);
}

function revalidate(staffId: string) {
  revalidatePath("/app/employees");
  revalidatePath(`/app/employees/${staffId}`);
  revalidatePath(`/app/employees/${staffId}/edit`);
  revalidatePath("/app/my-profile");
}

/**
 * Add staff (School Admin). Creates the login and the profile as a draft;
 * the form then uploads the chosen documents and, for "Add staff", calls
 * submitStaffProfile to mark it complete.
 */
export async function createStaffApplication(_prev: StaffProfileFormState, formData: FormData): Promise<StaffProfileFormState> {
  const session = await auth();
  if (session?.user.role !== "SCHOOL_ADMIN") return { error: "Only a School Admin can add staff." };
  const sdb = await getScopedDb();
  const submit = formData.get("intent") === "submit";
  const { errors, clean } = validateSchoolStaffForm(formInput(formData), { submit, mode: "add" });

  if (submit) {
    const chosen = new Set(String(formData.get("pendingDocTypes") ?? "").split(",").filter(Boolean));
    const missing = STAFF_DOCUMENTS.filter((d) => d.required && !chosen.has(d.type)).map((d) => d.label);
    if (missing.length) errors.documents = `Choose these documents before you add the staff member: ${missing.join(", ")}. Or use Save draft and upload them later.`;
  }
  if (clean.employment.username && !errors.username) {
    if (await db.user.findUnique({ where: { username: clean.employment.username }, select: { id: true } })) errors.username = "This username is already taken. Try another.";
  }
  await checkUnique(sdb, clean, errors, {});
  if (Object.keys(errors).length) return failed(errors, submit);

  const school = await db.school.findUnique({ where: { id: session.user.schoolId! }, select: { maxStaff: true } });
  if (school?.maxStaff != null) {
    const staffCount = await sdb.user.count({ where: { role: "STAFF" } });
    if (staffCount >= school.maxStaff) return { error: `This school's staff limit (${school.maxStaff}) has been reached. Contact Vidya Yati to raise it.` };
  }

  const initialPassword = await initialPasswordFields();
  const user = await sdb.user.create({
    data: scopedCreateData<Prisma.UserUncheckedCreateInput>({
      name: clean.employee.name!,
      username: clean.employment.username!,
      email: clean.email,
      phone: clean.employee.phone,
      role: "STAFF",
      ...initialPassword,
    }),
  });
  const data = profileData(clean, "add");
  const staff = await sdb.staffProfile.create({
    data: scopedCreateData<Prisma.StaffProfileUncheckedCreateInput>({
      ...(data as Prisma.StaffProfileUncheckedCreateInput),
      userId: user.id,
      staffCategory: clean.employment.staffCategory ?? "TEACHING",
      dateJoined: clean.employment.dateJoined ? parseDateOnly(clean.employment.dateJoined) : new Date(),
      profileStatus: "DRAFT",
    }),
  });

  revalidatePath("/app/employees");
  return { saved: submit ? "submitted" : "draft", staffId: staff.id, at: Date.now() };
}

/** Marks a profile complete once its required documents are in (after Add staff uploads them). */
export async function submitStaffProfile(staffId: string): Promise<{ error?: string }> {
  const session = await auth();
  if (session?.user.role !== "SCHOOL_ADMIN") return { error: "Only a School Admin can do this." };
  const sdb = await getScopedDb();
  const staff = await sdb.staffProfile.findFirst({ where: { id: staffId }, select: { id: true } });
  if (!staff) return { error: "Staff member not found." };
  const missing = await missingRequiredDocs(staffId);
  if (missing.length) return { error: `Staff added as a draft. Upload these documents to complete the profile: ${missing.join(", ")}.` };
  await sdb.staffProfile.update({ where: { id: staffId }, data: { profileStatus: "SUBMITTED", profileSubmittedAt: new Date() } });
  revalidate(staffId);
  return {};
}

/** Edit profile (School Admin). "Save draft" checks formats only; "Save and submit" checks every required field and document. */
export async function updateStaffApplication(_prev: StaffProfileFormState, formData: FormData): Promise<StaffProfileFormState> {
  const session = await auth();
  if (session?.user.role !== "SCHOOL_ADMIN") return { error: "Only a School Admin can change a staff profile." };
  const sdb = await getScopedDb();
  const staffId = String(formData.get("staffId") ?? "");
  const staff = await sdb.staffProfile.findFirst({ where: { id: staffId }, select: { id: true, userId: true, idProofType: true, idProofNumber: true, bankAccountNumber: true, profileStatus: true } });
  if (!staff) return { error: "Staff member not found." };

  const submit = formData.get("intent") === "submit";
  const { errors, clean } = validateSchoolStaffForm(formInput(formData), { submit, mode: "edit", existing: staff });
  if (!clean.employee.name && !errors.name) errors.name = "Full name is required.";
  if (submit) {
    const missing = await missingRequiredDocs(staffId);
    if (missing.length) errors.documents = `Upload these documents before you submit: ${missing.join(", ")}.`;
  }
  await checkUnique(sdb, clean, errors, { staffId, userId: staff.userId });
  if (Object.keys(errors).length) return failed(errors, submit);

  const status = submit ? (staff.profileStatus === "VERIFIED" ? "VERIFIED" : "SUBMITTED") : staff.profileStatus === "NOT_STARTED" ? "DRAFT" : staff.profileStatus;
  await sdb.user.update({ where: { id: staff.userId }, data: { name: clean.employee.name!, email: clean.email, phone: clean.employee.phone } });
  await sdb.staffProfile.update({
    where: { id: staffId },
    data: { ...profileData(clean, "edit"), profileStatus: status, ...(submit && status === "SUBMITTED" ? { profileSubmittedAt: new Date() } : {}) },
  });
  revalidate(staffId);
  return { saved: submit ? "submitted" : "draft", staffId, at: Date.now() };
}

/** My profile (the staff member). Any change after submitting or verifying goes back to the School Admin for review. */
export async function saveMyStaffProfile(_prev: StaffProfileFormState, formData: FormData): Promise<StaffProfileFormState> {
  const session = await auth();
  if (session?.user.role !== "STAFF") return { error: "Only staff can fill in their own profile." };
  const sdb = await getScopedDb();
  const staff = await sdb.staffProfile.findFirst({ where: { userId: session.user.id }, select: { id: true, userId: true, idProofType: true, idProofNumber: true, bankAccountNumber: true } });
  if (!staff) return { error: "Your staff profile wasn't found." };

  const submit = formData.get("intent") === "submit";
  const { errors, clean } = validateSchoolStaffForm(formInput(formData), { submit, mode: "self", existing: staff });
  if (submit) {
    const missing = await missingRequiredDocs(staff.id);
    if (missing.length) errors.documents = `Upload these documents before you submit: ${missing.join(", ")}.`;
  }
  await checkUnique(sdb, clean, errors, { staffId: staff.id, userId: staff.userId });
  if (Object.keys(errors).length) return failed(errors, submit);

  await sdb.user.update({ where: { id: staff.userId }, data: { ...(clean.employee.name ? { name: clean.employee.name } : {}), ...(clean.email ? { email: clean.email } : {}), phone: clean.employee.phone } });
  await sdb.staffProfile.update({
    where: { id: staff.id },
    data: { ...profileData(clean, "self"), profileStatus: submit ? "SUBMITTED" : "DRAFT", ...(submit ? { profileSubmittedAt: new Date() } : {}), profileVerifiedAt: null },
  });
  revalidate(staff.id);
  return { saved: submit ? "submitted" : "draft", staffId: staff.id, at: Date.now() };
}

export async function reviewSchoolStaffProfile(staffId: string, decision: "verify" | "changes", note: string): Promise<{ error?: string }> {
  const session = await auth();
  if (session?.user.role !== "SCHOOL_ADMIN") return { error: "Only a School Admin can review staff profiles." };
  const sdb = await getScopedDb();
  const staff = await sdb.staffProfile.findFirst({ where: { id: staffId }, select: { id: true, profileStatus: true } });
  if (!staff) return { error: "Staff member not found." };

  const trimmed = note.trim().slice(0, 1000);
  if (decision === "changes") {
    if (trimmed.length < 5) return { error: "Say what should change (at least a few words)." };
    await sdb.staffProfile.update({ where: { id: staff.id }, data: { profileStatus: "CHANGES_REQUESTED", profileReviewNote: trimmed, profileVerifiedAt: null } });
  } else {
    if (staff.profileStatus !== "SUBMITTED") return { error: "Only a submitted profile can be verified." };
    await sdb.staffProfile.update({ where: { id: staff.id }, data: { profileStatus: "VERIFIED", profileVerifiedAt: new Date(), profileReviewNote: null } });
    await sdb.staffProfileDocument.updateMany({ where: { staffId: staff.id, status: "TO_REVIEW" }, data: { status: "VERIFIED", reviewedAt: new Date() } });
  }
  revalidate(staffId);
  return {};
}

export async function setStaffProfileDocumentStatus(documentId: string, status: "VERIFIED" | "TO_REVIEW"): Promise<{ error?: string }> {
  const session = await auth();
  if (session?.user.role !== "SCHOOL_ADMIN") return { error: "Only a School Admin can verify documents." };
  const sdb = await getScopedDb();
  const doc = await sdb.staffProfileDocument.findFirst({ where: { id: documentId }, select: { id: true, staffId: true } });
  if (!doc) return { error: "Document not found." };
  await sdb.staffProfileDocument.update({ where: { id: doc.id }, data: { status, reviewedAt: status === "VERIFIED" ? new Date() : null } });
  revalidate(doc.staffId);
  return {};
}

/** Removes a document. The School Admin can remove any; the staff member only their own, not yet verified, files. */
export async function deleteStaffProfileDocument(documentId: string): Promise<{ error?: string }> {
  const session = await auth();
  const role = session?.user.role;
  if (role !== "SCHOOL_ADMIN" && role !== "STAFF") return { error: "Not allowed." };
  const sdb = await getScopedDb();
  const doc = await sdb.staffProfileDocument.findFirst({ where: { id: documentId }, include: { staff: { select: { userId: true } } } });
  if (!doc) return { error: "Document not found." };
  if (role === "STAFF") {
    if (doc.staff.userId !== session!.user.id) return { error: "Document not found." };
    if (doc.status === "VERIFIED") return { error: "This document is verified. Ask your School Admin if it needs to change." };
  }
  await sdb.staffProfileDocument.delete({ where: { id: doc.id } });
  await deleteUploadedFile(doc.storagePath).catch(() => undefined);
  revalidate(doc.staffId);
  return {};
}
