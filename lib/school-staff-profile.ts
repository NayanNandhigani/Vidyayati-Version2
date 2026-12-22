// School staff application form and profile (School Admin › Employees).
// Nayan, 2026-12-21: "same as the Vidya Yati staff form" — the same seven
// sections, fields, validations and documents as the platform staff profile
// (lib/platform-staff-profile.ts), plus:
//   - Staff type (teaching / non-teaching) and Login username in Employment,
//     because a school needs them (staff type decides student-data access).
//   - Shift start in Employment: attendance uses it to mark late check-ins.
// The old school-only "Other details" fields (blood group, qualifications,
// PF/ESI and so on) were removed from the form and profile on 2026-12-22
// (Nayan: "remove the old school fields if not used"). Their columns stay in
// the database, untouched, so no saved data is lost.
// Pure functions only, so tests can call them without a database.

import {
  validateEmployeeProfile,
  validateEmployment,
  type EmployeeProfileInput,
  type EmployeeProfileClean,
  type FieldErrors,
} from "./platform-staff-profile";

export {
  ID_PROOF_TYPES,
  EMPLOYMENT_TYPES,
  RELATIONSHIPS,
  INDIAN_STATES,
  PROFILE_STATUS_LABEL,
  STAFF_DOCUMENTS,
  MAX_STAFF_DOCUMENT_BYTES,
  isStaffDocumentType,
  sniffStaffDocumentType,
  maskTail,
  idProofDisplay,
  type FieldErrors,
} from "./platform-staff-profile";

// The school's Gender column is an enum without "Prefer not to say".
export const SCHOOL_GENDERS = ["Male", "Female", "Other"] as const;
const GENDER_TO_ENUM: Record<string, "MALE" | "FEMALE" | "OTHER"> = { Male: "MALE", Female: "FEMALE", Other: "OTHER" };
const ENUM_TO_GENDER: Record<string, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };
export const genderToEnum = (g: string | null) => (g ? GENDER_TO_ENUM[g] ?? null : null);
export const genderFromEnum = (g: string | null | undefined) => (g ? ENUM_TO_GENDER[g] ?? "" : "");

export const STAFF_TYPES = [
  { value: "TEACHING", label: "Teaching" },
  { value: "NON_TEACHING", label: "Non-teaching" },
] as const;

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

export const SHIFT_START_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// ------------------------------------------------------- whole form check

export const EMPLOYEE_KEYS: (keyof EmployeeProfileInput)[] = [
  "name", "dateOfBirth", "gender", "phone",
  "currentAddress", "currentCity", "currentState", "currentPin",
  "sameAsCurrent", "permanentAddress", "permanentCity", "permanentState", "permanentPin",
  "panNumber", "idProofType", "idProofNumber",
  "bankAccountName", "bankAccountNumber", "bankAccountNumberConfirm", "bankIfsc",
  "emergencyName", "emergencyRelation", "emergencyPhone", "uanNumber",
];

export type SchoolStaffFormInput = Record<string, string>;

export type SchoolStaffClean = {
  employee: EmployeeProfileClean;
  email: string | null;
  employment: {
    employeeId: string | null;
    dateJoined: string | null;
    designation: string | null;
    department: string | null;
    employmentType: string | null;
    monthlySalary: number | null;
    staffCategory: "TEACHING" | "NON_TEACHING" | null;
    username: string | null;
    shiftStart: string | null;
  };
};

/** The section each field sits in, so the form can open the first section with a problem. */
export function sectionOfField(key: string): string {
  if (["name", "dateOfBirth", "gender", "phone", "email"].includes(key)) return "personal";
  if (/^(current|permanent)/.test(key) || key === "sameAsCurrent") return "address";
  if (["panNumber", "idProofType", "idProofNumber"].includes(key)) return "identification";
  if (["employeeId", "dateJoined", "designation", "department", "employmentType", "staffCategory", "username", "shiftStart"].includes(key)) return "employment";
  if (["bankAccountName", "bankAccountNumber", "bankAccountNumberConfirm", "bankIfsc", "monthlySalary"].includes(key)) return "payroll";
  if (key.startsWith("emergency")) return "emergency";
  if (key === "uanNumber" || key === "documents") return "documents";
  return "personal";
}

/**
 * Checks the whole school staff form. `submit` false = a draft: only the
 * format of what was typed (and the login fields when creating). `submit`
 * true = every required field, as on the Vidya Yati form, plus email.
 * `mode` "self": the staff member's own form, where employment and salary
 * are not read from the form.
 */
export function validateSchoolStaffForm(
  input: SchoolStaffFormInput,
  opts: {
    submit: boolean;
    mode: "add" | "edit" | "self";
    existing?: { idProofType: string | null; idProofNumber: string | null; bankAccountNumber: string | null };
  }
): { errors: FieldErrors; clean: SchoolStaffClean } {
  const v = (k: string) => (input[k] ?? "").trim();
  const empInput = Object.fromEntries(EMPLOYEE_KEYS.map((k) => [k, input[k] ?? ""])) as EmployeeProfileInput;
  const { errors, clean: employee } = validateEmployeeProfile(empInput, { submit: opts.submit, existing: opts.existing });
  // The platform text speaks to the employee ("your own"); a School Admin fills this form too.
  if (errors.emergencyPhone?.includes("your own")) errors.emergencyPhone = "Emergency contact needs a different number from the staff member's own.";
  if (errors.dateOfBirth?.startsWith("Date of birth gives an age")) errors.dateOfBirth = errors.dateOfBirth.replace("Employees must", "Staff must");

  // Login: name is always needed to create the account.
  if (opts.mode === "add" && !employee.name && !errors.name) errors.name = "Full name is required.";
  const gender = v("gender");
  if (gender && !(SCHOOL_GENDERS as readonly string[]).includes(gender)) errors.gender = "Choose Male, Female or Other.";

  const email = v("email").toLowerCase();
  if (email) {
    if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = "Enter a valid email address, like name@example.com.";
  } else if (opts.submit && opts.mode !== "self") errors.email = "Email is required.";

  let employment: SchoolStaffClean["employment"] = { employeeId: null, dateJoined: null, designation: null, department: null, employmentType: null, monthlySalary: null, staffCategory: null, username: null, shiftStart: null };
  if (opts.mode !== "self") {
    const e = validateEmployment({
      employeeCode: v("employeeId"),
      dateJoined: v("dateJoined"),
      title: v("designation"),
      department: v("department"),
      employmentType: v("employmentType"),
      monthlySalary: v("monthlySalary"),
    });
    for (const [k, msg] of Object.entries(e.errors)) {
      const key = k === "employeeCode" ? "employeeId" : k === "title" ? "designation" : k;
      errors[key] = msg?.replace("like VY-EMP-0007", "like EMP-0007");
    }
    const cat = v("staffCategory");
    if (!cat) errors.staffCategory = "Choose teaching or non-teaching.";
    else if (cat !== "TEACHING" && cat !== "NON_TEACHING") errors.staffCategory = "Choose teaching or non-teaching.";
    let username: string | null = null;
    if (opts.mode === "add") {
      username = v("username").toLowerCase();
      if (!username) errors.username = "Login username is required.";
      else if (!USERNAME_RE.test(username)) errors.username = "Username must be 3 to 40 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit.";
    }
    const shift = v("shiftStart");
    if (shift && !SHIFT_START_RE.test(shift)) errors.shiftStart = "Shift start must be a time like 08:30.";
    employment = {
      employeeId: e.clean.employeeCode,
      dateJoined: e.clean.dateJoined,
      designation: e.clean.title,
      department: e.clean.department,
      employmentType: e.clean.employmentType,
      monthlySalary: e.clean.monthlySalary,
      staffCategory: cat === "TEACHING" || cat === "NON_TEACHING" ? cat : null,
      username: username || null,
      shiftStart: shift || null,
    };
  }

  return { errors, clean: { employee, email: email || null, employment } };
}

/** Fields required before a profile counts as complete, per section (for the progress dots). */
export function sectionComplete(d: Record<string, string>, id: string, docTypes: string[]): boolean {
  const has = (...k: string[]) => k.every((x) => !!(d[x] ?? "").trim());
  switch (id) {
    case "personal":
      return has("name", "dateOfBirth", "gender", "phone", "email");
    case "address":
      return has("currentAddress", "currentPin") && (d.sameAsCurrent === "on" || has("permanentAddress", "permanentPin"));
    case "identification":
      return has("panNumber", "idProofType", "idProofNumber");
    case "employment":
      return has("staffCategory");
    case "payroll":
      return has("bankAccountName", "bankAccountNumber", "bankIfsc");
    case "emergency":
      return has("emergencyName", "emergencyRelation", "emergencyPhone");
    case "documents":
      return ["PAN_CARD", "IDENTITY_PROOF", "BANK_PROOF"].every((t) => docTypes.includes(t));
    default:
      return true;
  }
}
