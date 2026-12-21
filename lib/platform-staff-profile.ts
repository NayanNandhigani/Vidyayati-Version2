// Platform staff (Vidya Yati's own employees) profile: field lists and
// validation shared by the employee's My profile form, the Super Admin
// profile page and their server actions. Pure functions only, so tests
// can call them without a database.
//
// Agreed with Nayan (2026-12-21, from the approved mockup):
// - The employee fills in Personal, Address, Identification, Payroll (bank)
//   and Emergency contact, plus documents.
// - Super Admin fills in Employment (employee ID, joining date,
//   designation, department, employment type) and salary.
// - PAN, ID number, bank details and salary are seen only by Super Admin
//   and the employee.
// - Required to submit: all personal, address, PAN, ID proof, bank and
//   emergency fields, plus the PAN card, identity proof and bank proof
//   documents.

import { ageOnIST, isFutureDateIST, parseDateOnly } from "./ist";
import { normalizeIndianMobile, parseMoney } from "./validation";
import { INDIAN_STATES_AND_UTS, normalizeAadhaar } from "./indian";

export const GENDERS = ["Male", "Female", "Other", "Prefer not to say"] as const;
export const ID_PROOF_TYPES = ["Aadhaar card", "Passport", "Voter ID", "Driving licence"] as const;
export const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Intern", "Consultant"] as const;
export const RELATIONSHIPS = ["Father", "Mother", "Spouse", "Brother", "Sister", "Son", "Daughter", "Friend", "Other"] as const;
export const INDIAN_STATES = INDIAN_STATES_AND_UTS;

export const PROFILE_STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: "Not started",
  DRAFT: "Draft",
  SUBMITTED: "Submitted, awaiting review",
  CHANGES_REQUESTED: "Changes requested",
  VERIFIED: "Verified",
};

export type StaffDocumentType =
  | "PAN_CARD"
  | "IDENTITY_PROOF"
  | "ADDRESS_PROOF"
  | "PHOTOGRAPH"
  | "RESUME"
  | "EDUCATION_CERTIFICATE"
  | "PREVIOUS_EMPLOYMENT_LETTER"
  | "BANK_PROOF"
  | "APPOINTMENT_LETTER"
  | "PF_UAN";

export const STAFF_DOCUMENTS: { type: StaffDocumentType; label: string; requirement: string; hint?: string; required: boolean; multiple?: boolean }[] = [
  { type: "PAN_CARD", label: "PAN card", requirement: "Required for payroll", required: true },
  { type: "IDENTITY_PROOF", label: "Identity proof", requirement: "Verification", hint: "The ID you entered in Identification", required: true },
  { type: "ADDRESS_PROOF", label: "Address proof", requirement: "Recommended", hint: "Utility bill, rental agreement or similar", required: false },
  { type: "PHOTOGRAPH", label: "Photograph", requirement: "Optional", hint: "Passport-size photo", required: false },
  { type: "RESUME", label: "Resume", requirement: "Recommended", required: false },
  { type: "EDUCATION_CERTIFICATE", label: "Educational certificates", requirement: "Role dependent", hint: "You can upload more than one", required: false, multiple: true },
  { type: "PREVIOUS_EMPLOYMENT_LETTER", label: "Previous employment letter", requirement: "Recommended", hint: "Relieving or experience letter", required: false },
  { type: "BANK_PROOF", label: "Bank proof / cancelled cheque", requirement: "Payroll", required: true },
  { type: "APPOINTMENT_LETTER", label: "Signed appointment letter", requirement: "Employment record", required: false },
  { type: "PF_UAN", label: "PF / UAN details", requirement: "If applicable", required: false },
];

export function isStaffDocumentType(v: string): v is StaffDocumentType {
  return STAFF_DOCUMENTS.some((d) => d.type === v);
}

// Vercel caps a request body at 4.5 MB, so files are kept under 4 MB.
export const MAX_STAFF_DOCUMENT_BYTES = 4 * 1024 * 1024;

/** Detects PDF, JPG or PNG from the file's first bytes; anything else is refused. */
export function sniffStaffDocumentType(bytes: Uint8Array): "application/pdf" | "image/jpeg" | "image/png" | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  return null;
}

// ---------------------------------------------------------------- formats

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PIN_RE = /^[1-9][0-9]{5}$/;
export const ACCOUNT_RE = /^[0-9]{9,18}$/;
export const UAN_RE = /^[0-9]{12}$/;
export const EMPLOYEE_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/;
const NAME_RE = /^[A-Za-z][A-Za-z .'-]*$/;

const ID_FORMATS: Record<string, { re: RegExp; message: string }> = {
  "Aadhaar card": { re: /^[2-9][0-9]{11}$/, message: "Aadhaar number must be 12 digits and can't start with 0 or 1." },
  Passport: { re: /^[A-Z][0-9]{7}$/, message: "Passport number must be 1 letter followed by 7 digits, like A1234567." },
  "Voter ID": { re: /^[A-Z]{3}[0-9]{7}$/, message: "Voter ID must be 3 letters followed by 7 digits, like ABC1234567." },
  "Driving licence": { re: /^[A-Z]{2}[0-9]{13}$/, message: "Driving licence number must be 2 letters and 13 digits, like TS0920190001234." },
};

/** Uppercases and strips spaces and dashes, for codes like PAN, IFSC and ID numbers. */
export function compactCode(v: string): string {
  return v.toUpperCase().replace(/[\s-]/g, "");
}

/** Masks all but the last 4 characters, e.g. "XXXXXX5512". */
export function maskTail(v: string | null | undefined, keep = 4): string {
  if (!v) return "";
  if (v.length <= keep) return v;
  return "X".repeat(v.length - keep) + v.slice(-keep);
}

/** How a saved ID number is shown: Aadhaar as XXXXXXXX + its last 4 digits (all that is kept), others in full. */
export function idProofDisplay(type: string | null | undefined, num: string | null | undefined): string {
  if (!num) return "";
  return type === "Aadhaar card" ? `XXXXXXXX${num}` : num;
}

// ------------------------------------------------------- employee section

export type EmployeeProfileInput = Record<
  | "name" | "dateOfBirth" | "gender" | "phone"
  | "currentAddress" | "currentCity" | "currentState" | "currentPin"
  | "sameAsCurrent" | "permanentAddress" | "permanentCity" | "permanentState" | "permanentPin"
  | "panNumber" | "idProofType" | "idProofNumber"
  | "bankAccountName" | "bankAccountNumber" | "bankAccountNumberConfirm" | "bankIfsc"
  | "emergencyName" | "emergencyRelation" | "emergencyPhone" | "uanNumber",
  string
>;

export type EmployeeProfileClean = {
  name: string | null;
  dateOfBirth: string | null; // YYYY-MM-DD
  gender: string | null;
  phone: string | null;
  currentAddress: string | null;
  currentCity: string | null;
  currentState: string | null;
  currentPin: string | null;
  permanentAddress: string | null;
  permanentCity: string | null;
  permanentState: string | null;
  permanentPin: string | null;
  panNumber: string | null;
  idProofType: string | null;
  idProofNumber: string | null; // Aadhaar: last 4 digits only
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  emergencyName: string | null;
  emergencyRelation: string | null;
  emergencyPhone: string | null;
  uanNumber: string | null;
};

export type FieldErrors = Partial<Record<string, string>>;

const REQUIRED_TO_SUBMIT: { key: keyof EmployeeProfileInput; label: string }[] = [
  { key: "name", label: "Full name" },
  { key: "dateOfBirth", label: "Date of birth" },
  { key: "gender", label: "Gender" },
  { key: "phone", label: "Mobile number" },
  { key: "currentAddress", label: "Current address" },
  { key: "currentPin", label: "Current PIN code" },
  { key: "permanentAddress", label: "Permanent address" },
  { key: "permanentPin", label: "Permanent PIN code" },
  { key: "panNumber", label: "PAN number" },
  { key: "idProofType", label: "Identity proof type" },
  { key: "idProofNumber", label: "Identity proof number" },
  { key: "bankAccountName", label: "Name on bank account" },
  { key: "bankAccountNumber", label: "Account number" },
  { key: "bankIfsc", label: "IFSC code" },
  { key: "emergencyName", label: "Emergency contact name" },
  { key: "emergencyRelation", label: "Relationship" },
  { key: "emergencyPhone", label: "Emergency contact mobile" },
];

/**
 * Checks the employee's own sections. A draft (`submit` false) only checks
 * the format of what was typed; submitting also needs every required field.
 * `existing` lets an already-saved Aadhaar (last 4 only) or account number
 * stay as it is when the employee leaves that box unchanged.
 */
export function validateEmployeeProfile(
  input: EmployeeProfileInput,
  opts: { submit: boolean; existing?: { idProofType: string | null; idProofNumber: string | null; bankAccountNumber: string | null } }
): { errors: FieldErrors; clean: EmployeeProfileClean } {
  const errors: FieldErrors = {};
  const t = (k: keyof EmployeeProfileInput) => (input[k] ?? "").trim();

  const same = input.sameAsCurrent === "on" || input.sameAsCurrent === "true";
  const v: EmployeeProfileInput = { ...input };
  if (same) {
    v.permanentAddress = input.currentAddress;
    v.permanentCity = input.currentCity;
    v.permanentState = input.currentState;
    v.permanentPin = input.currentPin;
  }
  const g = (k: keyof EmployeeProfileInput) => (v[k] ?? "").trim();

  if (opts.submit) {
    for (const { key, label } of REQUIRED_TO_SUBMIT) {
      if (!g(key)) errors[key] = `${label} is required.`;
    }
  }

  // Personal
  const name = g("name").replace(/\s+/g, " ");
  if (name) {
    if (name.length < 2 || name.length > 100) errors.name = "Full name must be 2 to 100 characters.";
    else if (!NAME_RE.test(name)) errors.name = "Full name can only have letters, spaces, dots, apostrophes and dashes.";
  }
  const dob = g("dateOfBirth");
  if (dob) {
    if (!parseDateOnly(dob)) errors.dateOfBirth = "Date of birth isn't a valid date.";
    else if (isFutureDateIST(dob)) errors.dateOfBirth = "Date of birth can't be in the future.";
    else {
      const age = ageOnIST(dob);
      if (age < 18 || age > 80) errors.dateOfBirth = `Date of birth gives an age of ${age}. Employees must be between 18 and 80.`;
    }
  }
  const gender = g("gender");
  if (gender && !(GENDERS as readonly string[]).includes(gender)) errors.gender = "Choose a gender from the list.";
  const phoneRaw = g("phone");
  const phone = phoneRaw ? normalizeIndianMobile(phoneRaw) : null;
  if (phoneRaw && !phone) errors.phone = "Mobile number must be a 10-digit Indian mobile number starting with 6, 7, 8 or 9.";

  // Address
  for (const k of ["currentAddress", "permanentAddress"] as const) {
    const a = g(k);
    if (a && (a.length < 10 || a.length > 300)) errors[k] = "Address must be 10 to 300 characters. Include house number, street and area.";
  }
  for (const k of ["currentCity", "permanentCity"] as const) {
    const c = g(k);
    if (c && (c.length > 60 || !/^[A-Za-z][A-Za-z .'-]*$/.test(c))) errors[k] = "City can only have letters, spaces, dots and dashes.";
  }
  for (const k of ["currentState", "permanentState"] as const) {
    const s = g(k);
    if (s && !(INDIAN_STATES as readonly string[]).includes(s)) errors[k] = "Choose a state from the list.";
  }
  for (const k of ["currentPin", "permanentPin"] as const) {
    const p = g(k).replace(/\s/g, "");
    if (p && !PIN_RE.test(p)) errors[k] = "PIN code must be 6 digits and can't start with 0.";
  }
  if (same) {
    // Show problems on the current address boxes, which the employee typed.
    for (const [from, to] of [["permanentAddress", "currentAddress"], ["permanentPin", "currentPin"], ["permanentCity", "currentCity"], ["permanentState", "currentState"]] as const) {
      if (errors[from] && !errors[to]) errors[to] = errors[from]!.replace("Permanent", "Current");
      delete errors[from];
    }
  }

  // Identification
  const pan = compactCode(g("panNumber"));
  if (pan && !PAN_RE.test(pan)) errors.panNumber = "PAN must be 5 letters, 4 digits and 1 letter, like ABCDE1234F.";
  const idType = g("idProofType");
  if (idType && !(ID_PROOF_TYPES as readonly string[]).includes(idType)) errors.idProofType = "Choose an identity proof type from the list.";
  let idNumber: string | null = compactCode(g("idProofNumber")) || null;
  // A saved Aadhaar is only its last 4 digits, shown back as XXXXXXXX1234;
  // leaving that box unchanged keeps it.
  const keepSavedId = !!(opts.existing?.idProofNumber && opts.existing.idProofType === "Aadhaar card" && idType === "Aadhaar card" && idNumber === idProofDisplay(opts.existing.idProofType, opts.existing.idProofNumber));
  if (keepSavedId) idNumber = opts.existing!.idProofNumber;
  else if (idNumber && idType && ID_FORMATS[idType]) {
    if (!ID_FORMATS[idType].re.test(idNumber)) errors.idProofNumber = ID_FORMATS[idType].message;
    else if (idType === "Aadhaar card") {
      if (!normalizeAadhaar(idNumber)) errors.idProofNumber = "This isn't a valid Aadhaar number. Check the digits.";
      else idNumber = idNumber.slice(-4); // keep only the last 4 digits
    }
  } else if (idNumber && !idType) errors.idProofType = "Choose the identity proof type for this number.";

  // Payroll
  const accName = g("bankAccountName").replace(/\s+/g, " ");
  if (accName && (accName.length < 2 || accName.length > 100 || !NAME_RE.test(accName))) errors.bankAccountName = "Name on account can only have letters, spaces, dots, apostrophes and dashes.";
  let account = g("bankAccountNumber").replace(/\s/g, "");
  const confirm = g("bankAccountNumberConfirm").replace(/\s/g, "");
  const keepSavedAccount = !!(opts.existing?.bankAccountNumber && account === maskTail(opts.existing.bankAccountNumber));
  if (keepSavedAccount) account = opts.existing!.bankAccountNumber!;
  else if (account) {
    if (!ACCOUNT_RE.test(account)) errors.bankAccountNumber = "Account number must be 9 to 18 digits.";
    else if (account !== confirm) errors.bankAccountNumberConfirm = "Account numbers don't match. Type the same number in both boxes.";
  }
  const ifsc = compactCode(g("bankIfsc"));
  if (ifsc && !IFSC_RE.test(ifsc)) errors.bankIfsc = "IFSC must be 11 characters: 4 letters, a zero, then 6 letters or digits, like HDFC0001234.";

  // Emergency
  const eName = g("emergencyName").replace(/\s+/g, " ");
  if (eName && (eName.length < 2 || eName.length > 100 || !NAME_RE.test(eName))) errors.emergencyName = "Contact name can only have letters, spaces, dots, apostrophes and dashes.";
  const rel = g("emergencyRelation");
  if (rel && !(RELATIONSHIPS as readonly string[]).includes(rel)) errors.emergencyRelation = "Choose a relationship from the list.";
  const ePhoneRaw = g("emergencyPhone");
  const ePhone = ePhoneRaw ? normalizeIndianMobile(ePhoneRaw) : null;
  if (ePhoneRaw && !ePhone) errors.emergencyPhone = "Mobile number must be a 10-digit Indian mobile number starting with 6, 7, 8 or 9.";
  else if (ePhone && phone && ePhone === phone) errors.emergencyPhone = "Emergency contact needs a different number from your own.";

  const uan = t("uanNumber").replace(/\s/g, "");
  if (uan && !UAN_RE.test(uan)) errors.uanNumber = "UAN must be 12 digits.";

  const orNull = (s: string) => (s ? s : null);
  return {
    errors,
    clean: {
      name: orNull(name),
      dateOfBirth: orNull(dob),
      gender: orNull(gender),
      phone,
      currentAddress: orNull(g("currentAddress")),
      currentCity: orNull(g("currentCity")),
      currentState: orNull(g("currentState")),
      currentPin: orNull(g("currentPin").replace(/\s/g, "")),
      permanentAddress: orNull(g("permanentAddress")),
      permanentCity: orNull(g("permanentCity")),
      permanentState: orNull(g("permanentState")),
      permanentPin: orNull(g("permanentPin").replace(/\s/g, "")),
      panNumber: orNull(pan),
      idProofType: orNull(idType),
      idProofNumber: idNumber,
      bankAccountName: orNull(accName),
      bankAccountNumber: orNull(account),
      bankIfsc: orNull(ifsc),
      emergencyName: orNull(eName),
      emergencyRelation: orNull(rel),
      emergencyPhone: ePhone,
      uanNumber: orNull(uan),
    },
  };
}

// --------------------------------------------- Super Admin employment part

export type EmploymentInput = Record<"employeeCode" | "dateJoined" | "title" | "department" | "employmentType" | "monthlySalary", string>;

export function validateEmployment(input: EmploymentInput): {
  errors: FieldErrors;
  clean: { employeeCode: string | null; dateJoined: string | null; title: string | null; department: string | null; employmentType: string | null; monthlySalary: number | null };
} {
  const errors: FieldErrors = {};
  const g = (k: keyof EmploymentInput) => (input[k] ?? "").trim();

  const code = g("employeeCode").toUpperCase();
  if (code && !EMPLOYEE_CODE_RE.test(code)) errors.employeeCode = "Employee ID can have up to 20 letters, digits and dashes, like VY-EMP-0007.";
  const joined = g("dateJoined");
  if (joined) {
    if (!parseDateOnly(joined)) errors.dateJoined = "Joining date isn't a valid date.";
    else if (joined < "2000-01-01") errors.dateJoined = "Joining date looks too early. Check the year.";
  }
  const title = g("title").replace(/\s+/g, " ");
  if (title.length > 80) errors.title = "Designation can be at most 80 characters.";
  const department = g("department").replace(/\s+/g, " ");
  if (department.length > 80) errors.department = "Department can be at most 80 characters.";
  const type = g("employmentType");
  if (type && !(EMPLOYMENT_TYPES as readonly string[]).includes(type)) errors.employmentType = "Choose an employment type from the list.";
  const salary = parseMoney(g("monthlySalary"), "Salary");
  if (salary.error) errors.monthlySalary = salary.error;

  return {
    errors,
    clean: {
      employeeCode: code || null,
      dateJoined: joined || null,
      title: title || null,
      department: department || null,
      employmentType: type || null,
      monthlySalary: salary.value ?? null,
    },
  };
}
