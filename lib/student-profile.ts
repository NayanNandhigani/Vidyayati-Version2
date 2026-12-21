import { cleanPhone, validateDob, validateOptionalEmail } from "./validation";
import { isIndianState, isValidPinCode, isValidUdiseCode, normalizeAadhaar, BLOOD_GROUPS } from "./indian";
import { parseDateOnly } from "./ist";

// The sectioned student details Nayan specified on 2026-12-21. One list of
// fields drives the Add student form, the profile's Edit details, the
// Admissions application form, its printable copy and the profile view,
// so all of them show the same sections in the same order.
//
// Every field here is optional. "Add student" separately requires first
// name, last name and class (Nayan, 2026-12-21); the application form has
// no required fields.

export const PROFILE_KEYS = [
  "firstName",
  "lastName",
  "aadhaarNumber",
  "gender",
  "dob",
  "bloodGroup",
  "motherTongue",
  "nationality",
  "nativeState",
  "religion",
  "caste",
  "subCaste",
  "fatherName",
  "fatherMobile",
  "fatherOccupation",
  "fatherEmail",
  "fatherAadhaar",
  "motherName",
  "motherMobile",
  "motherOccupation",
  "motherEmail",
  "motherAadhaar",
  "addressLine1",
  "addressLine2",
  "village",
  "mandal",
  "district",
  "addressState",
  "country",
  "pinCode",
  "allergies",
  "medicalConditions",
  "emergencyContactName",
  "emergencyContactNumber",
  "familyDoctorContact",
  "penNumber",
  "udiseNumber",
  "identificationMark1",
  "identificationMark2",
] as const;

export type ProfileKey = (typeof PROFILE_KEYS)[number];
export type ProfileValues = Record<ProfileKey, string>;
export type ProfileErrors = Partial<Record<ProfileKey, string>>;

export type FieldKind = "text" | "textarea" | "date" | "gender" | "bloodGroup" | "state" | "mobile" | "email" | "aadhaar" | "pin" | "digits";

export type FieldDef = { key: ProfileKey; label: string; kind: FieldKind; hint?: string; placeholder?: string; optionalNote?: string };

export type SectionDef = {
  id: string;
  title: string;
  // Parent details are two side-by-side groups; every other section is one.
  groups: { title?: string; fields: FieldDef[] }[];
};

const MOBILE_HINT = "10-digit Indian mobile";
const AADHAAR_HINT = "12 digits";

export const PROFILE_SECTIONS: SectionDef[] = [
  {
    id: "student",
    title: "Student details",
    groups: [
      {
        fields: [
          { key: "firstName", label: "Student first name", kind: "text", placeholder: "Aarav" },
          { key: "lastName", label: "Student last name", kind: "text", placeholder: "Reddy" },
          { key: "aadhaarNumber", label: "Aadhaar card number", kind: "aadhaar", hint: AADHAAR_HINT, placeholder: "1234 5678 9012" },
          { key: "gender", label: "Gender", kind: "gender" },
          { key: "dob", label: "Date of birth", kind: "date" },
          { key: "bloodGroup", label: "Blood group", kind: "bloodGroup" },
          { key: "motherTongue", label: "Mother tongue", kind: "text", placeholder: "Telugu" },
        ],
      },
    ],
  },
  {
    id: "background",
    title: "Background",
    groups: [
      {
        fields: [
          { key: "nationality", label: "Nationality", kind: "text", placeholder: "Indian" },
          { key: "nativeState", label: "State", kind: "state", hint: "State of origin" },
          { key: "religion", label: "Religion", kind: "text" },
          { key: "caste", label: "Caste", kind: "text" },
          { key: "subCaste", label: "Sub caste", kind: "text", optionalNote: "(if applicable)" },
        ],
      },
    ],
  },
  {
    id: "parents",
    title: "Parent details",
    groups: [
      {
        title: "Father / Guardian 1",
        fields: [
          { key: "fatherName", label: "Name", kind: "text" },
          { key: "fatherMobile", label: "Contact number", kind: "mobile", hint: MOBILE_HINT, placeholder: "98765 43210" },
          { key: "fatherOccupation", label: "Occupation", kind: "text" },
          { key: "fatherEmail", label: "Email address", kind: "email", placeholder: "name@example.com" },
          { key: "fatherAadhaar", label: "Aadhaar number", kind: "aadhaar", hint: AADHAAR_HINT, placeholder: "1234 5678 9012" },
        ],
      },
      {
        title: "Mother / Guardian 2",
        fields: [
          { key: "motherName", label: "Name", kind: "text" },
          { key: "motherMobile", label: "Contact number", kind: "mobile", hint: MOBILE_HINT, placeholder: "98765 43210" },
          { key: "motherOccupation", label: "Occupation", kind: "text" },
          { key: "motherEmail", label: "Email address", kind: "email", placeholder: "name@example.com" },
          { key: "motherAadhaar", label: "Aadhaar number", kind: "aadhaar", hint: AADHAAR_HINT, placeholder: "1234 5678 9012" },
        ],
      },
    ],
  },
  {
    id: "address",
    title: "Residential address",
    groups: [
      {
        fields: [
          { key: "addressLine1", label: "Address line 1", kind: "text", placeholder: "House no., street" },
          { key: "addressLine2", label: "Address line 2", kind: "text", placeholder: "Area, landmark" },
          { key: "village", label: "Village", kind: "text" },
          { key: "mandal", label: "Mandal", kind: "text" },
          { key: "district", label: "District", kind: "text" },
          { key: "addressState", label: "State", kind: "state" },
          { key: "country", label: "Country", kind: "text", placeholder: "India" },
          { key: "pinCode", label: "Pincode", kind: "pin", hint: "6 digits", placeholder: "500001" },
        ],
      },
    ],
  },
  {
    id: "health",
    title: "Health / emergency",
    groups: [
      {
        fields: [
          { key: "allergies", label: "Allergies", kind: "textarea", optionalNote: "(if any)" },
          { key: "medicalConditions", label: "Medical conditions", kind: "textarea", optionalNote: "(if any)" },
          { key: "emergencyContactName", label: "Emergency contact name", kind: "text" },
          { key: "emergencyContactNumber", label: "Emergency contact number", kind: "mobile", hint: MOBILE_HINT, placeholder: "98765 43210" },
          { key: "familyDoctorContact", label: "Family doctor contact", kind: "mobile", hint: MOBILE_HINT, placeholder: "98765 43210" },
        ],
      },
    ],
  },
  {
    id: "education",
    title: "Education details",
    groups: [
      {
        fields: [
          { key: "penNumber", label: "PEN number", kind: "digits", hint: "Numbers only" },
          { key: "udiseNumber", label: "UDISE number", kind: "digits", hint: "11 digits" },
        ],
      },
    ],
  },
  {
    id: "identification",
    title: "Identification marks",
    groups: [
      {
        fields: [
          { key: "identificationMark1", label: "Identification mark 1", kind: "text", placeholder: "e.g. Mole on left cheek" },
          { key: "identificationMark2", label: "Identification mark 2", kind: "text", placeholder: "e.g. Scar on right hand" },
        ],
      },
    ],
  },
];

export const EMPTY_PROFILE: ProfileValues = Object.fromEntries(PROFILE_KEYS.map((k) => [k, ""])) as ProfileValues;

/** Turns stored values (null for blank, Date for dates) into form strings. */
export function profileFromRecord(r: Partial<Record<ProfileKey, string | Date | null | undefined>>): ProfileValues {
  const out = { ...EMPTY_PROFILE };
  for (const k of PROFILE_KEYS) {
    const v = r[k];
    out[k] = v instanceof Date ? v.toISOString().slice(0, 10) : (v ?? "");
  }
  return out;
}

const NAME_MAX = 80;
const TEXT_MAX = 120;
const LONG_MAX = 1000;

export type ParsedProfile = Omit<Record<ProfileKey, string | null>, "dob" | "gender"> & { dob: Date | null; gender: "MALE" | "FEMALE" | "OTHER" | null };

/**
 * Checks every field and returns either per-field messages or the values
 * to store (null for blank; phones as 10 digits, Aadhaar as 12 digits).
 */
export function parseProfile(f: ProfileValues): { errors: ProfileErrors; data?: undefined } | { errors: null; data: ParsedProfile } {
  const errors: ProfileErrors = {};
  const data = {} as Record<ProfileKey, string | null>;
  const labelOf = new Map(PROFILE_SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.fields.map((fd) => [fd.key, fd] as const))));

  for (const key of PROFILE_KEYS) {
    const def = labelOf.get(key)!;
    const raw = (f[key] ?? "").trim();
    data[key] = raw || null;
    if (!raw) continue;
    const who = def.label === "Name" || def.label === "Contact number" || def.label === "Email address" || def.label === "Aadhaar number" ? `${key.startsWith("father") ? "Father / Guardian 1" : "Mother / Guardian 2"} ${def.label.toLowerCase()}` : def.label;

    switch (def.kind) {
      case "text": {
        const max = key === "firstName" || key === "lastName" || key.endsWith("Name") ? NAME_MAX : TEXT_MAX;
        if (raw.length > max) errors[key] = `${who} is too long (${max} characters at most).`;
        else if ((key === "firstName" || key === "lastName" || key.endsWith("Name")) && /\d/.test(raw)) errors[key] = `${who} can't contain numbers.`;
        break;
      }
      case "textarea":
        if (raw.length > LONG_MAX) errors[key] = `${who} is too long (${LONG_MAX} characters at most).`;
        break;
      case "date": {
        const err = validateDob(raw, 2, 25);
        if (err) errors[key] = err;
        break;
      }
      case "gender":
        if (!["MALE", "FEMALE", "OTHER"].includes(raw)) errors[key] = "Pick a gender from the list.";
        break;
      case "bloodGroup":
        if (!(BLOOD_GROUPS as readonly string[]).includes(raw)) errors[key] = "Pick a blood group from the list.";
        break;
      case "state":
        if (!isIndianState(raw)) errors[key] = "Pick a state or union territory from the list.";
        break;
      case "mobile": {
        const r = cleanPhone(raw, who);
        if (r.error) errors[key] = r.error;
        else data[key] = r.value ?? null;
        break;
      }
      case "email": {
        const err = validateOptionalEmail(raw, who);
        if (err) errors[key] = err;
        break;
      }
      case "aadhaar": {
        const n = normalizeAadhaar(raw);
        if (!n) errors[key] = `${who} isn't valid. It has 12 digits and doesn't start with 0 or 1.`;
        else data[key] = n;
        break;
      }
      case "pin":
        if (!isValidPinCode(raw)) errors[key] = "Pincode must be 6 digits and can't start with 0.";
        break;
      case "digits":
        if (key === "udiseNumber" && !isValidUdiseCode(raw)) errors[key] = "UDISE number must be 11 digits.";
        else if (key === "penNumber" && !/^\d{1,20}$/.test(raw)) errors[key] = "PEN number can only contain digits (20 at most).";
        break;
    }
  }

  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors: null,
    data: { ...data, dob: parseDateOnly(f.dob), gender: (data.gender || null) as ParsedProfile["gender"] },
  };
}

/** Age in whole years from a date of birth, or null when there is none. */
export function ageFromDob(dob: Date | null | undefined, now: Date = new Date()): number | null {
  if (!dob) return null;
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  const [by, bm, bd] = dob.toISOString().slice(0, 10).split("-").map(Number) as [number, number, number];
  const age = ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
  return age >= 0 ? age : null;
}

// --- Column mapping. The Student table keeps its older names for a few
// fields (surname, state, pinCode); the application table for others
// (studentAadhaarNumber, pincode). Everything else has the same name.

type StudentProfileColumns = Omit<ParsedProfile, "lastName" | "addressState"> & { surname?: string; state: string | null };

/** Parsed values -> Student columns. lastName is only written when given (surname is NOT NULL). */
export function toStudentColumns(p: ParsedProfile): StudentProfileColumns {
  const { lastName, addressState, ...rest } = p;
  return { ...rest, state: addressState, ...(lastName != null ? { surname: lastName } : {}) };
}

/** Student row -> the profile's field values. */
export function studentToProfile(s: Record<string, unknown>): ProfileValues {
  return profileFromRecord({ ...(s as Partial<Record<ProfileKey, string | Date | null>>), lastName: s.surname as string, addressState: s.state as string | null });
}

/** Parsed values -> AdmissionEnquiry columns. */
export function toEnquiryColumns(p: ParsedProfile) {
  const { aadhaarNumber, pinCode, ...rest } = p;
  return { ...rest, studentAadhaarNumber: aadhaarNumber, pincode: pinCode };
}

/** AdmissionEnquiry row -> the profile's field values. Older application fields fill new ones that are still blank. */
export function enquiryToProfile(e: Record<string, unknown>): ProfileValues {
  const v = profileFromRecord({ ...(e as Partial<Record<ProfileKey, string | Date | null>>), aadhaarNumber: e.studentAadhaarNumber as string | null, pinCode: e.pincode as string | null });
  if (!v.firstName && !v.lastName && typeof e.applicantName === "string") {
    const parts = e.applicantName.trim().split(/\s+/);
    v.lastName = parts.length > 1 ? parts.pop()! : "";
    v.firstName = parts.join(" ");
  }
  const old = (k: string) => (typeof e[k] === "string" ? (e[k] as string) : "");
  if (!v.allergies && !v.medicalConditions) v.medicalConditions = old("allergiesConditions");
  if (!v.fatherAadhaar && !v.motherAadhaar) v.fatherAadhaar = old("parentAadhaarNumber");
  if (!v.fatherEmail && !v.motherEmail) v.fatherEmail = old("email");
  if (!v.addressLine1) v.addressLine1 = old("permanentAddress") || old("address");
  return v;
}
