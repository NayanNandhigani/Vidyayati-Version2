import { describe, expect, it } from "vitest";
import { genderFromEnum, genderToEnum, sectionComplete, sectionOfField, validateOtherDetails, validateSchoolStaffForm } from "@/lib/school-staff-profile";

const AADHAAR = "234123412346"; // passes the Verhoeff check; test data only

function form(over: Record<string, string> = {}): Record<string, string> {
  return {
    name: "Priya Kapoor",
    email: "priya.k@example.com",
    dateOfBirth: "1990-04-12",
    gender: "Female",
    phone: "98480 12345",
    currentAddress: "12-4, Lakshmi Nagar, Hanamkonda",
    currentCity: "Warangal",
    currentState: "Telangana",
    currentPin: "506001",
    sameAsCurrent: "on",
    panNumber: "abcpk1234f",
    idProofType: "Aadhaar card",
    idProofNumber: AADHAAR,
    employeeId: "emp-0007",
    dateJoined: "2024-06-03",
    designation: "Maths Teacher",
    department: "Academics",
    employmentType: "Full-time",
    staffCategory: "TEACHING",
    username: "priya.kapoor",
    monthlySalary: "38000",
    bankAccountName: "Priya Kapoor",
    bankAccountNumber: "123456789012",
    bankAccountNumberConfirm: "123456789012",
    bankIfsc: "sbin0001234",
    emergencyName: "Rahul Kapoor",
    emergencyRelation: "Spouse",
    emergencyPhone: "98490 54321",
    ...over,
  };
}

describe("validateSchoolStaffForm", () => {
  it("accepts a complete Add staff form and cleans it up", () => {
    const { errors, clean } = validateSchoolStaffForm(form(), { submit: true, mode: "add" });
    expect(errors).toEqual({});
    expect(clean.employee.panNumber).toBe("ABCPK1234F");
    expect(clean.employee.idProofNumber).toBe("2346"); // Aadhaar: last 4 only
    expect(clean.employee.permanentPin).toBe("506001"); // same as current
    expect(clean.employment).toMatchObject({ employeeId: "EMP-0007", staffCategory: "TEACHING", username: "priya.kapoor", monthlySalary: 38000 });
    expect(clean.email).toBe("priya.k@example.com");
  });

  it("needs every required field to submit, but a draft only needs the login", () => {
    const empty = { name: "Priya Kapoor", username: "priya.kapoor", staffCategory: "NON_TEACHING" };
    expect(Object.keys(validateSchoolStaffForm(empty, { submit: false, mode: "add" }).errors)).toEqual([]);
    const { errors } = validateSchoolStaffForm(empty, { submit: true, mode: "add" });
    for (const k of ["dateOfBirth", "gender", "phone", "email", "currentAddress", "panNumber", "idProofType", "bankIfsc", "emergencyRelation"]) expect(errors[k]).toBeTruthy();
  });

  it("requires the login fields when adding staff", () => {
    const { errors } = validateSchoolStaffForm({}, { submit: false, mode: "add" });
    expect(errors.name).toBeTruthy();
    expect(errors.username).toBeTruthy();
    expect(errors.staffCategory).toBeTruthy();
    expect(validateSchoolStaffForm(form({ username: "Priya Kapoor" }), { submit: false, mode: "add" }).errors.username).toBeTruthy();
  });

  it("checks formats", () => {
    const { errors } = validateSchoolStaffForm(
      form({ email: "nope", panNumber: "12345", currentPin: "012345", sameAsCurrent: "", permanentAddress: "Somewhere far away", permanentPin: "500081", bankAccountNumberConfirm: "999", gender: "Prefer not to say", emergencyPhone: "98480 12345" }),
      { submit: true, mode: "add" }
    );
    expect(errors.email).toMatch(/valid email/);
    expect(errors.panNumber).toBeTruthy();
    expect(errors.currentPin).toBeTruthy();
    expect(errors.bankAccountNumberConfirm).toMatch(/don't match/);
    expect(errors.gender).toMatch(/Male, Female or Other/);
    expect(errors.emergencyPhone).toMatch(/staff member's own/);
  });

  it("ignores employment and salary on the staff member's own form", () => {
    const { errors, clean } = validateSchoolStaffForm(form({ staffCategory: "", monthlySalary: "abc", email: "" }), { submit: true, mode: "self" });
    expect(errors).toEqual({});
    expect(clean.employment.monthlySalary).toBeNull();
  });

  it("keeps a saved Aadhaar and account number left unchanged", () => {
    const existing = { idProofType: "Aadhaar card", idProofNumber: "2346", bankAccountNumber: "123456789012" };
    const { errors, clean } = validateSchoolStaffForm(form({ idProofNumber: "XXXXXXXX2346", bankAccountNumber: "XXXXXXXX9012", bankAccountNumberConfirm: "XXXXXXXX9012" }), { submit: true, mode: "edit", existing });
    expect(errors).toEqual({});
    expect(clean.employee.idProofNumber).toBe("2346");
    expect(clean.employee.bankAccountNumber).toBe("123456789012");
  });
});

describe("validateOtherDetails", () => {
  it("accepts the school's existing extra fields", () => {
    const { errors, clean } = validateOtherDetails({ bloodGroup: "O+", maritalStatus: "Married", yearsOfExperience: "6", esiNumber: "1234567890", shiftStart: "08:30", pfNumber: "ap/hyd/12345" });
    expect(errors).toEqual({});
    expect(clean.yearsOfExperience).toBe(6);
    expect(clean.pfNumber).toBe("AP/HYD/12345");
  });
  it("rejects bad values", () => {
    const { errors } = validateOtherDetails({ bloodGroup: "Z", yearsOfExperience: "99", esiNumber: "12", shiftStart: "25:00", mobileAlternate: "12345" });
    expect(Object.keys(errors).sort()).toEqual(["bloodGroup", "esiNumber", "mobileAlternate", "shiftStart", "yearsOfExperience"]);
  });
});

describe("helpers", () => {
  it("maps gender to the school enum and back", () => {
    expect(genderToEnum("Female")).toBe("FEMALE");
    expect(genderToEnum("Prefer not to say")).toBeNull();
    expect(genderFromEnum("OTHER")).toBe("Other");
  });
  it("knows each field's section and when a section is complete", () => {
    expect(sectionOfField("bankIfsc")).toBe("payroll");
    expect(sectionOfField("username")).toBe("employment");
    expect(sectionOfField("bloodGroup")).toBe("other");
    expect(sectionComplete(form(), "address", [])).toBe(true);
    expect(sectionComplete(form(), "documents", ["PAN_CARD", "IDENTITY_PROOF"])).toBe(false);
  });
});
