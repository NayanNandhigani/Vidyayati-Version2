import { describe, expect, it } from "vitest";
import { isValidPinCode, maskAadhaar, normalizeAadhaar, normalizeApaarId, isIndianState, INDIAN_STATES_AND_UTS } from "@/lib/indian";
import { EMPTY_STUDENT_DETAILS, parseStudentDetails } from "@/lib/student-fields";
import { EMPTY_PROFILE, ageFromDob, enquiryToProfile, parseProfile } from "@/lib/student-profile";

// The only valid Aadhaar ending for a prefix (Verhoeff check digit).
const validAadhaar = (prefix: string) => [..."0123456789"].map((d) => prefix + d).find((n) => normalizeAadhaar(n))!;

describe("Indian reference data", () => {
  it("lists 28 states and 8 union territories", () => expect(INDIAN_STATES_AND_UTS).toHaveLength(36));
  it("checks states", () => {
    expect(isIndianState("Karnataka")).toBe(true);
    expect(isIndianState("Queensland")).toBe(false);
  });
  it("PIN codes", () => {
    expect(isValidPinCode("560001")).toBe(true);
    expect(isValidPinCode("060001")).toBe(false);
    expect(isValidPinCode("56001")).toBe(false);
  });
  it("Aadhaar has exactly one valid check digit and is masked", () => {
    const n = validAadhaar("23412341234");
    expect([..."0123456789"].filter((d) => normalizeAadhaar("23412341234" + d))).toHaveLength(1);
    expect(normalizeAadhaar(`${n.slice(0, 4)} ${n.slice(4, 8)} ${n.slice(8)}`)).toBe(n);
    expect(normalizeAadhaar("123412341234")).toBeNull(); // can't start with 1
    expect(maskAadhaar(n)).toBe(`XXXX XXXX ${n.slice(-4)}`);
  });
  it("APAAR ID is 12 digits", () => {
    expect(normalizeApaarId("1234 5678 9012")).toBe("123456789012");
    expect(normalizeApaarId("12345")).toBeNull();
  });
});

describe("parseStudentDetails", () => {
  const base = { ...EMPTY_STUDENT_DETAILS, firstName: "Aarav", lastName: "Mehta" };
  it("accepts a minimal student (everything but the names optional)", () => {
    const r = parseStudentDetails(base);
    expect(r.errors).toBeNull();
    expect(r.data).toMatchObject({ firstName: "Aarav", surname: "Mehta", primaryMobile: null, aadhaarNumber: null, rteQuota: false, village: null });
  });
  it("requires first and last name", () => {
    const r = parseStudentDetails(EMPTY_STUDENT_DETAILS);
    expect(Object.keys(r.errors ?? {}).sort()).toEqual(["firstName", "lastName"]);
  });
  it("rejects a future date of birth and bad fields, per field", () => {
    const r = parseStudentDetails({ ...base, dob: "2099-01-01", primaryMobile: "0412345678", pinCode: "12", aadhaarNumber: "1111", addressState: "Texas", fatherMobile: "123", motherEmail: "nope", udiseNumber: "12" });
    expect(Object.keys(r.errors ?? {}).sort()).toEqual(["aadhaarNumber", "addressState", "dob", "fatherMobile", "motherEmail", "pinCode", "primaryMobile", "udiseNumber"]);
    expect(r.errors!.dob).toMatch(/future/);
  });
  it("cleans phones and Aadhaar numbers before storing", () => {
    const n = validAadhaar("98765432109");
    const spaced = `${n.slice(0, 4)} ${n.slice(4, 8)} ${n.slice(8)}`;
    const r = parseStudentDetails({ ...base, primaryMobile: "+91 98765 43210", aadhaarNumber: spaced, fatherAadhaar: spaced, motherMobile: "098765 43210", category: "OBC", addressState: "Telangana" });
    expect(r.data).toMatchObject({ primaryMobile: "9876543210", aadhaarNumber: n, fatherAadhaar: n, motherMobile: "9876543210", category: "OBC", state: "Telangana" });
  });
});

describe("student profile helpers", () => {
  it("works out age from date of birth in IST", () => {
    expect(ageFromDob(new Date("2016-03-14"), new Date("2026-03-13T12:00:00Z"))).toBe(9);
    expect(ageFromDob(new Date("2016-03-14"), new Date("2026-03-14T12:00:00Z"))).toBe(10);
    expect(ageFromDob(null)).toBeNull();
  });
  it("the application form has no required fields", () => {
    expect(parseProfile(EMPTY_PROFILE).errors).toBeNull();
  });
  it("fills new application fields from the older ones", () => {
    const v = enquiryToProfile({ applicantName: "Aarav Kumar Reddy", allergiesConditions: "Asthma", parentAadhaarNumber: "x", email: "a@b.in", permanentAddress: "1 Main St", pincode: "500001" });
    expect(v).toMatchObject({ firstName: "Aarav Kumar", lastName: "Reddy", medicalConditions: "Asthma", fatherAadhaar: "x", fatherEmail: "a@b.in", addressLine1: "1 Main St", pinCode: "500001" });
  });
});
