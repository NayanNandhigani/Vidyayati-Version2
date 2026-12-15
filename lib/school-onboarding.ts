// Super Admin "Onboard a school" form (Nayan's spec, 2026-12-14): the field
// lists, the academic-year helpers and the server-side parsing. Plain
// functions with no server imports so the form and tests can use them too.

import { isValidPinCode } from "./indian";
import { validateEmail, validateOptionalEmail } from "./validation";
import { parsePricing, type PricingData } from "./subscription-pricing";

export const SCHOOL_TYPES = ["Government", "Private", "International"] as const;

/** Board dropdown on the onboarding form. "State" is stored as "State Board" to match School settings. */
export const ONBOARDING_BOARDS = [
  { value: "CBSE", label: "CBSE" },
  { value: "ICSE", label: "ICSE" },
  { value: "State Board", label: "State" },
  { value: "Other", label: "Other" },
] as const;

/** Classes a school can offer, in order. Labels pass the class-name check in Institute (1-12, Nursery, LKG, UKG). */
export const OFFERED_CLASSES = ["Nursery", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"] as const;

export const MAX_SECTIONS_PER_CLASS = 10;
export const EARLIEST_ESTABLISHED_YEAR = 1800;

/** "2026–27" for a year starting in 2026. */
export function academicYearLabel(startYear: number): string {
  return `${startYear}–${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/**
 * Academic Year dropdown: the year running today (Indian years start in
 * June, so Jan-May still belongs to the year that started last calendar
 * year) and the next one.
 */
export function academicYearOptions(today: Date): { startYear: number; label: string }[] {
  const y = today.getFullYear();
  const current = today.getMonth() < 5 ? y - 1 : y;
  return [current, current + 1].map((startYear) => ({ startYear, label: academicYearLabel(startYear) }));
}

/** Section letters for a class with n sections: 3 → A, B, C. */
export function sectionLetters(n: number): string[] {
  return Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
}

/** Last day of an academic year: one day before the same date a year later. */
export function academicYearEnd(start: Date): Date {
  const end = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), start.getUTCDate()));
  end.setUTCDate(end.getUTCDate() - 1);
  return end;
}

export type OnboardingData = {
  name: string;
  schoolType: string | null;
  affiliationBoard: string | null;
  yearEstablished: number | null;
  email: string | null;
  affiliationNumber: string | null;
  country: string;
  state: string;
  city: string;
  area: string | null;
  addressLine: string;
  postalCode: string;
  principalName: string;
  principalEmail: string;
  adminName: string;
  adminUsername: string;
  adminEmail: string | null;
  academicYearLabel: string;
  academicYearStart: Date;
  academicYearEnd: Date;
  /** Each offered class with its section letters, in OFFERED_CLASSES order. */
  classes: { grade: string; sections: string[] }[];
  /** 5. Pricing and billing: free trial, or paid (lib/subscription-pricing.ts). */
  pricing: PricingData;
};

export function parseOnboarding(formData: FormData, today: Date = new Date()): { data: OnboardingData; error?: undefined } | { error: string; data?: undefined } {
  const get = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const opt = (k: string) => get(k) || null;

  // 1. School information
  const name = get("name");
  if (!name) return { error: "School name is required." };
  if (name.length > 150) return { error: "School name must be 150 characters or fewer." };

  const schoolType = opt("schoolType");
  if (schoolType && !(SCHOOL_TYPES as readonly string[]).includes(schoolType)) return { error: "Choose a school type from the list." };

  const affiliationBoard = opt("affiliationBoard");
  if (affiliationBoard && !ONBOARDING_BOARDS.some((b) => b.value === affiliationBoard)) return { error: "Choose an education board from the list." };

  let yearEstablished: number | null = null;
  const yearRaw = get("yearEstablished");
  if (yearRaw) {
    const n = Number(yearRaw);
    if (!Number.isInteger(n) || n < EARLIEST_ESTABLISHED_YEAR || n > today.getFullYear()) return { error: "Year established isn't a valid year." };
    yearEstablished = n;
  }

  const email = get("email").toLowerCase() || null;
  if (email) {
    const e = validateOptionalEmail(email, "School email");
    if (e) return { error: e };
  }

  const affiliationNumber = get("affiliationNumber").replace(/\s/g, "") || null;
  if (affiliationNumber && !/^\d{1,20}$/.test(affiliationNumber)) return { error: "Board affiliation number must be digits only." };

  // 2. Registered address
  const country = get("country");
  const state = get("state");
  const city = get("city");
  const addressLine = get("addressLine");
  const postalCode = get("postalCode");
  if (!country) return { error: "Country is required." };
  if (!state) return { error: "State is required." };
  if (!city) return { error: "City is required." };
  if (!addressLine) return { error: "Address line 1 is required." };
  if (!postalCode) return { error: "PIN code is required." };
  if (!isValidPinCode(postalCode)) return { error: "PIN code must be 6 digits and can't start with 0." };

  // 3. School management details
  const principalName = get("principalName");
  const principalEmail = get("principalEmail").toLowerCase();
  if (!principalName) return { error: "Principal name is required." };
  if (!principalEmail) return { error: "Principal email is required." };
  const pe = validateEmail(principalEmail, "Principal email");
  if (pe) return { error: pe };

  const adminName = get("adminName");
  const adminUsername = get("adminUsername").toLowerCase();
  if (!adminName) return { error: "School Admin name is required (it is the name on the admin login)." };
  if (!adminUsername) return { error: "Admin username is required." };
  const adminEmail = get("adminEmail").toLowerCase() || null;
  if (adminEmail) {
    const ae = validateOptionalEmail(adminEmail, "School Admin email");
    if (ae) return { error: ae };
  }

  // 4. Academic information
  const yearOptions = academicYearOptions(today);
  const chosenYear = yearOptions.find((o) => o.label === get("academicYear"));
  if (!chosenYear) return { error: "Choose an academic year." };
  const startRaw = get("academicYearStart");
  if (!startRaw) return { error: "Academic year start date is required." };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startRaw);
  const start = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
  if (!start || Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== startRaw) return { error: "Academic year start date isn't a valid date." };
  if (start.getUTCFullYear() !== chosenYear.startYear) return { error: `The start date must be in ${chosenYear.startYear} for academic year ${chosenYear.label}.` };

  // End date is required (Nayan 2026-12-14).
  const endRaw = get("academicYearEnd");
  if (!endRaw) return { error: "Academic year end date is required." };
  let end: Date;
  {
    const em = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endRaw);
    const parsedEnd = em ? new Date(Date.UTC(Number(em[1]), Number(em[2]) - 1, Number(em[3]))) : null;
    if (!parsedEnd || Number.isNaN(parsedEnd.getTime()) || parsedEnd.toISOString().slice(0, 10) !== endRaw) return { error: "Academic year end date isn't a valid date." };
    if (parsedEnd <= start) return { error: "Academic year end date must be after the start date." };
    const latest = new Date(Date.UTC(start.getUTCFullYear() + 2, start.getUTCMonth(), start.getUTCDate()));
    if (parsedEnd >= latest) return { error: "Academic year end date must be within 2 years of the start date." };
    end = parsedEnd;
  }

  const offered = new Set(formData.getAll("classesOffered").filter((v): v is string => typeof v === "string"));
  const classes: OnboardingData["classes"] = [];
  for (const grade of OFFERED_CLASSES) {
    if (!offered.has(grade)) continue;
    const raw = get(`sections_${grade}`) || "1";
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > MAX_SECTIONS_PER_CLASS) return { error: `Sections for class ${grade} must be a whole number from 1 to ${MAX_SECTIONS_PER_CLASS}.` };
    classes.push({ grade, sections: sectionLetters(n) });
  }
  for (const v of offered) {
    if (!(OFFERED_CLASSES as readonly string[]).includes(v)) return { error: `"${v}" isn't a class on the list.` };
  }

  // 5. Pricing and billing
  const pricing = parsePricing(get);
  if (pricing.error !== undefined) return { error: pricing.error };

  return {
    data: {
      name,
      schoolType,
      affiliationBoard,
      yearEstablished,
      email,
      affiliationNumber,
      country,
      state,
      city,
      area: opt("area"),
      addressLine,
      postalCode,
      principalName,
      principalEmail,
      adminName,
      adminUsername,
      adminEmail,
      academicYearLabel: chosenYear.label,
      academicYearStart: start,
      academicYearEnd: end,
      classes,
      pricing: pricing.data,
    },
  };
}
