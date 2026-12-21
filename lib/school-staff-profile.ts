// School staff application form and profile (School Admin › Employees).
// Nayan, 2026-12-21: "same as the Vidya Yati staff form" — the same seven
// sections, fields, validations and documents as the platform staff profile
// (lib/platform-staff-profile.ts), plus:
//   - Staff type (teaching / non-teaching) and Login username in Employment,
//     because a school needs them (staff type decides student-data access).
//   - Section 8 "Other details": the fields today's school form already had
//     that the Vidya Yati form doesn't. Kept so nothing is removed.
// Pure functions only, so tests can call them without a database.

import { normalizeIndianMobile } from "./validation";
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

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const MARITAL_STATUSES = ["Single", "Married", "Divorced", "Widowed"] as const;

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

// ------------------------------------------------------------ section 8

export type OtherKey =
  | "bloodGroup" | "maritalStatus" | "nationality" | "mobileAlternate"
  | "reportingManagerId" | "workLocation" | "driversLicenseNo"
  | "qualifications" | "specialization" | "teachingCertification" | "yearsOfExperience"
  | "previousEmployerName" | "previousDesignation"
  | "salaryPayGrade" | "bankName" | "pfNumber" | "esiNumber" | "shiftStart";

/**
 * Section 8 fields. `admin`: only the School Admin can change it (the staff
 * member sees it read-only). `private`: seen only by the School Admin and
 * the staff member themself, like PAN and bank details.
 */
export const OTHER_FIELDS: { key: OtherKey; label: string; admin?: boolean; private?: boolean; kind?: "select" | "textarea" | "number" | "time" | "manager"; options?: readonly string[]; hint?: string }[] = [
  { key: "bloodGroup", label: "Blood group", kind: "select", options: BLOOD_GROUPS },
  { key: "maritalStatus", label: "Marital status", kind: "select", options: MARITAL_STATUSES },
  { key: "nationality", label: "Nationality" },
  { key: "mobileAlternate", label: "Alternate mobile" },
  { key: "reportingManagerId", label: "Reporting manager", admin: true, kind: "manager" },
  { key: "workLocation", label: "Work location", admin: true },
  { key: "driversLicenseNo", label: "Driving licence number", private: true, hint: "Drivers and transport staff" },
  { key: "qualifications", label: "Qualifications", kind: "textarea" },
  { key: "specialization", label: "Specialization" },
  { key: "teachingCertification", label: "Teaching certification", hint: "For example B.Ed" },
  { key: "yearsOfExperience", label: "Years of experience", kind: "number" },
  { key: "previousEmployerName", label: "Previous employer" },
  { key: "previousDesignation", label: "Previous designation" },
  { key: "salaryPayGrade", label: "Pay grade", admin: true, private: true },
  { key: "bankName", label: "Bank name", private: true },
  { key: "pfNumber", label: "PF number", private: true },
  { key: "esiNumber", label: "ESI number", private: true },
  { key: "shiftStart", label: "Shift start", admin: true, kind: "time" },
];

export type OtherClean = {
  bloodGroup: string | null;
  maritalStatus: string | null;
  nationality: string | null;
  mobileAlternate: string | null;
  reportingManagerId: string | null;
  workLocation: string | null;
  driversLicenseNo: string | null;
  qualifications: string | null;
  specialization: string | null;
  teachingCertification: string | null;
  yearsOfExperience: number | null;
  previousEmployerName: string | null;
  previousDesignation: string | null;
  salaryPayGrade: string | null;
  bankName: string | null;
  pfNumber: string | null;
  esiNumber: string | null;
  shiftStart: string | null;
};

const TEXT_LIMITS: Partial<Record<OtherKey, number>> = {
  nationality: 40,
  workLocation: 80,
  qualifications: 300,
  specialization: 120,
  teachingCertification: 80,
  previousEmployerName: 100,
  previousDesignation: 80,
  salaryPayGrade: 40,
  bankName: 80,
};

export function validateOtherDetails(input: Partial<Record<OtherKey, string>>, opts: { primaryPhone?: string | null } = {}): { errors: FieldErrors; clean: OtherClean } {
  const errors: FieldErrors = {};
  const g = (k: OtherKey) => (input[k] ?? "").trim().replace(/[ \t]+/g, " ");
  const orNull = (v: string) => (v ? v : null);

  for (const [k, max] of Object.entries(TEXT_LIMITS) as [OtherKey, number][]) {
    if (g(k).length > max) errors[k] = `${OTHER_FIELDS.find((f) => f.key === k)!.label} can be at most ${max} characters.`;
  }

  const blood = g("bloodGroup");
  if (blood && !(BLOOD_GROUPS as readonly string[]).includes(blood)) errors.bloodGroup = "Choose a blood group from the list.";
  const marital = g("maritalStatus");
  if (marital && !(MARITAL_STATUSES as readonly string[]).includes(marital)) errors.maritalStatus = "Choose a marital status from the list.";
  const nationality = g("nationality");
  if (nationality && !/^[A-Za-z][A-Za-z .-]*$/.test(nationality)) errors.nationality = "Nationality can only have letters, spaces, dots and dashes.";

  const altRaw = g("mobileAlternate");
  const alt = altRaw ? normalizeIndianMobile(altRaw) : null;
  if (altRaw && !alt) errors.mobileAlternate = "Alternate mobile must be a 10-digit Indian mobile number starting with 6, 7, 8 or 9.";
  else if (alt && opts.primaryPhone && alt === opts.primaryPhone) errors.mobileAlternate = "Alternate mobile must be different from the main mobile number.";

  const dl = g("driversLicenseNo").toUpperCase();
  if (dl && !/^[A-Z0-9][A-Z0-9 -]{4,19}$/.test(dl)) errors.driversLicenseNo = "Driving licence number can have 5 to 20 letters and digits, like TS0920190001234.";

  const yearsRaw = g("yearsOfExperience");
  let years: number | null = null;
  if (yearsRaw) {
    if (!/^\d{1,2}$/.test(yearsRaw) || Number(yearsRaw) > 50) errors.yearsOfExperience = "Years of experience must be a whole number from 0 to 50.";
    else years = Number(yearsRaw);
  }

  const pf = g("pfNumber").toUpperCase();
  if (pf && !/^[A-Z0-9][A-Z0-9/ -]{4,29}$/.test(pf)) errors.pfNumber = "PF number can have 5 to 30 letters, digits and slashes.";
  const esi = g("esiNumber").replace(/\s/g, "");
  if (esi && !/^\d{10}(\d{7})?$/.test(esi)) errors.esiNumber = "ESI number must be 10 or 17 digits.";

  const shift = g("shiftStart");
  if (shift && !/^([01]\d|2[0-3]):[0-5]\d$/.test(shift)) errors.shiftStart = "Shift start must be a time like 08:30.";

  return {
    errors,
    clean: {
      bloodGroup: orNull(blood),
      maritalStatus: orNull(marital),
      nationality: orNull(nationality),
      mobileAlternate: alt,
      reportingManagerId: orNull(g("reportingManagerId")),
      workLocation: orNull(g("workLocation")),
      driversLicenseNo: orNull(dl),
      qualifications: orNull((input.qualifications ?? "").trim()),
      specialization: orNull(g("specialization")),
      teachingCertification: orNull(g("teachingCertification")),
      yearsOfExperience: years,
      previousEmployerName: orNull(g("previousEmployerName")),
      previousDesignation: orNull(g("previousDesignation")),
      salaryPayGrade: orNull(g("salaryPayGrade")),
      bankName: orNull(g("bankName")),
      pfNumber: orNull(pf),
      esiNumber: orNull(esi),
      shiftStart: orNull(shift),
    },
  };
}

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
  };
  other: OtherClean;
};

/** The section each field sits in, so the form can open the first section with a problem. */
export function sectionOfField(key: string): string {
  if (["name", "dateOfBirth", "gender", "phone", "email"].includes(key)) return "personal";
  if (/^(current|permanent)/.test(key) || key === "sameAsCurrent") return "address";
  if (["panNumber", "idProofType", "idProofNumber"].includes(key)) return "identification";
  if (["employeeId", "dateJoined", "designation", "department", "employmentType", "staffCategory", "username"].includes(key)) return "employment";
  if (["bankAccountName", "bankAccountNumber", "bankAccountNumberConfirm", "bankIfsc", "monthlySalary"].includes(key)) return "payroll";
  if (key.startsWith("emergency")) return "emergency";
  if (key === "uanNumber" || key === "documents") return "documents";
  return "other";
}

/**
 * Checks the whole school staff form. `submit` false = a draft: only the
 * format of what was typed (and the login fields when creating). `submit`
 * true = every required field, as on the Vidya Yati form, plus email.
 * `mode` "self": the staff member's own form, where employment, salary and
 * the admin-only section 8 fields are not read from the form.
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

  let employment: SchoolStaffClean["employment"] = { employeeId: null, dateJoined: null, designation: null, department: null, employmentType: null, monthlySalary: null, staffCategory: null, username: null };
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
    employment = {
      employeeId: e.clean.employeeCode,
      dateJoined: e.clean.dateJoined,
      designation: e.clean.title,
      department: e.clean.department,
      employmentType: e.clean.employmentType,
      monthlySalary: e.clean.monthlySalary,
      staffCategory: cat === "TEACHING" || cat === "NON_TEACHING" ? cat : null,
      username: username || null,
    };
  }

  const otherInput = Object.fromEntries(OTHER_FIELDS.map((f) => [f.key, input[f.key] ?? ""])) as Record<OtherKey, string>;
  const other = validateOtherDetails(otherInput, { primaryPhone: employee.phone });
  Object.assign(errors, other.errors);

  return { errors, clean: { employee, email: email || null, employment, other: other.clean } };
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
