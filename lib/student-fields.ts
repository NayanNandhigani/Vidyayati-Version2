import type { StudentCategory } from "@prisma/client";
import { cleanPhone, validateOptionalEmail } from "./validation";
import { isFutureDateIST, parseDateOnly } from "./ist";
import { normalizeApaarId, STUDENT_CATEGORIES } from "./indian";
import { EMPTY_PROFILE, parseProfile, toStudentColumns, type ProfileValues } from "./student-profile";

// One definition of a student's editable details, shared by "Add student"
// and the profile's "Edit details" so both validate and store identically.
// The sectioned fields (Nayan, 2026-12-21) live in lib/student-profile.ts;
// the "Other details" below are the older fields Nayan chose to keep.

export type OtherStudentDetails = {
  guardianName: string;
  primaryMobile: string;
  email: string;
  address: string; // current / correspondence address, if different from the residential one
  apaarId: string;
  category: StudentCategory | "";
  previousSchoolName: string;
  admissionDate: string; // "YYYY-MM-DD" or ""
  rteQuota: boolean;
  medicalNotes: string;
  rollNumber: string;
};

export type StudentDetails = ProfileValues & OtherStudentDetails;

export type StudentDetailErrors = Partial<Record<keyof StudentDetails | "admissionNo" | "classId", string>>;

export const EMPTY_OTHER_DETAILS: OtherStudentDetails = {
  guardianName: "",
  primaryMobile: "",
  email: "",
  address: "",
  apaarId: "",
  category: "",
  previousSchoolName: "",
  admissionDate: "",
  rteQuota: false,
  medicalNotes: "",
  rollNumber: "",
};

export const EMPTY_STUDENT_DETAILS: StudentDetails = { ...EMPTY_PROFILE, ...EMPTY_OTHER_DETAILS };

/**
 * Validates a student's details and returns either per-field messages or
 * the column values to store. First name and last name are required (as
 * is the class, checked by the caller); everything else is optional.
 */
export function parseStudentDetails(f: StudentDetails) {
  const errors: StudentDetailErrors = {};
  const t = (v: string) => (v ?? "").trim();

  const profile = parseProfile(f);
  if (profile.errors) Object.assign(errors, profile.errors);
  if (!t(f.firstName)) errors.firstName = "Enter the first name.";
  if (!t(f.lastName)) errors.lastName = "Enter the last name.";

  const mobile = cleanPhone(f.primaryMobile, "Primary mobile");
  if (mobile.error) errors.primaryMobile = mobile.error;
  const emailError = validateOptionalEmail(f.email);
  if (emailError) errors.email = emailError;
  if (t(f.guardianName).length > 80) errors.guardianName = "Guardian's name is too long (80 characters at most).";
  if (t(f.address).length > 500) errors.address = "Address is too long (500 characters at most).";
  if (t(f.previousSchoolName).length > 160) errors.previousSchoolName = "Previous school is too long (160 characters at most).";

  let apaar: string | null = null;
  if (t(f.apaarId)) {
    apaar = normalizeApaarId(f.apaarId);
    if (!apaar) errors.apaarId = "APAAR ID must be 12 digits.";
  }
  if (f.category && !STUDENT_CATEGORIES.some((c) => c.value === f.category)) errors.category = "Pick a category from the list.";

  let admissionDate: Date | null = null;
  if (f.admissionDate) {
    admissionDate = parseDateOnly(f.admissionDate);
    if (!admissionDate) errors.admissionDate = "Admission date isn't a valid date.";
    else if (isFutureDateIST(f.admissionDate)) errors.admissionDate = "Admission date can't be in the future.";
  }

  if (Object.keys(errors).length > 0 || !profile.data) return { errors };

  const opt = (v: string) => t(v) || null;
  const cols = toStudentColumns(profile.data);
  return {
    errors: null,
    data: {
      ...cols,
      firstName: t(f.firstName),
      surname: t(f.lastName),
      guardianName: opt(f.guardianName),
      primaryMobile: mobile.value ?? null,
      email: opt(f.email),
      address: opt(f.address),
      apaarId: apaar,
      category: (f.category || null) as StudentCategory | null,
      previousSchoolName: opt(f.previousSchoolName),
      admissionDate,
      rteQuota: !!f.rteQuota,
      medicalNotes: opt(f.medicalNotes),
    },
    rollNumber: opt(f.rollNumber),
  };
}
