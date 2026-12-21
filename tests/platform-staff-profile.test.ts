import { describe, expect, it } from "vitest";
import { idProofDisplay, maskTail, sniffStaffDocumentType, validateEmployeeProfile, validateEmployment, type EmployeeProfileInput } from "@/lib/platform-staff-profile";

// A valid Aadhaar (passes the Verhoeff check) used only as test data.
const AADHAAR = "234123412346";

function input(over: Partial<EmployeeProfileInput> = {}): EmployeeProfileInput {
  return {
    name: "Arjun Malhotra",
    dateOfBirth: "1994-03-14",
    gender: "Male",
    phone: "+91 98765 43210",
    currentAddress: "Flat 402, Sai Residency, Madhapur",
    currentCity: "Hyderabad",
    currentState: "Telangana",
    currentPin: "500081",
    sameAsCurrent: "",
    permanentAddress: "H.No 3-12, Gandhi Nagar",
    permanentCity: "Warangal",
    permanentState: "Telangana",
    permanentPin: "506002",
    panNumber: "abcde1234f",
    idProofType: "Passport",
    idProofNumber: "A1234567",
    bankAccountName: "Arjun Malhotra",
    bankAccountNumber: "50100012345512",
    bankAccountNumberConfirm: "50100012345512",
    bankIfsc: "hdfc0001234",
    emergencyName: "Sunita Malhotra",
    emergencyRelation: "Mother",
    emergencyPhone: "9912345678",
    uanNumber: "",
    ...over,
  };
}

describe("validateEmployeeProfile", () => {
  it("accepts a complete profile and cleans it", () => {
    const { errors, clean } = validateEmployeeProfile(input(), { submit: true });
    expect(errors).toEqual({});
    expect(clean.panNumber).toBe("ABCDE1234F");
    expect(clean.bankIfsc).toBe("HDFC0001234");
    expect(clean.phone).toBe("9876543210");
  });

  it("lets a draft be empty but a submit needs the required fields", () => {
    const empty = Object.fromEntries(Object.keys(input()).map((k) => [k, ""])) as EmployeeProfileInput;
    expect(validateEmployeeProfile(empty, { submit: false }).errors).toEqual({});
    const { errors } = validateEmployeeProfile(empty, { submit: true });
    expect(errors.panNumber).toMatch(/required/);
    expect(errors.emergencyPhone).toMatch(/required/);
    expect(errors.currentCity).toBeUndefined(); // city is optional
  });

  it("checks formats even on a draft", () => {
    const { errors } = validateEmployeeProfile(input({ panNumber: "ABCD1234F", bankIfsc: "HDFC1001234", currentPin: "012345", phone: "12345", uanNumber: "123" }), { submit: false });
    expect(errors.panNumber).toBeDefined();
    expect(errors.bankIfsc).toBeDefined();
    expect(errors.currentPin).toBeDefined();
    expect(errors.phone).toBeDefined();
    expect(errors.uanNumber).toBeDefined();
  });

  it("refuses under-18 employees and mismatched account numbers", () => {
    const { errors } = validateEmployeeProfile(input({ dateOfBirth: "2015-01-01", bankAccountNumberConfirm: "50100012345513" }), { submit: true });
    expect(errors.dateOfBirth).toMatch(/18/);
    expect(errors.bankAccountNumberConfirm).toMatch(/match/);
  });

  it("needs an emergency number different from the employee's own", () => {
    const { errors } = validateEmployeeProfile(input({ emergencyPhone: "9876543210" }), { submit: true });
    expect(errors.emergencyPhone).toMatch(/different/);
  });

  it("copies the current address when permanent is the same", () => {
    const { errors, clean } = validateEmployeeProfile(input({ sameAsCurrent: "on", permanentAddress: "", permanentPin: "" }), { submit: true });
    expect(errors).toEqual({});
    expect(clean.permanentPin).toBe("500081");
  });

  it("keeps only the last 4 digits of an Aadhaar and checks its checksum", () => {
    const ok = validateEmployeeProfile(input({ idProofType: "Aadhaar card", idProofNumber: AADHAAR.replace(/(\d{4})/g, "$1 ").trim() }), { submit: true });
    expect(ok.errors).toEqual({});
    expect(ok.clean.idProofNumber).toBe("2346");
    const bad = validateEmployeeProfile(input({ idProofType: "Aadhaar card", idProofNumber: "234123412345" }), { submit: true });
    expect(bad.errors.idProofNumber).toBeDefined();
  });

  it("keeps a saved Aadhaar and account number when their masked values come back unchanged", () => {
    const existing = { idProofType: "Aadhaar card", idProofNumber: "2346", bankAccountNumber: "50100012345512" };
    const { errors, clean } = validateEmployeeProfile(
      input({ idProofType: "Aadhaar card", idProofNumber: idProofDisplay("Aadhaar card", "2346"), bankAccountNumber: maskTail(existing.bankAccountNumber), bankAccountNumberConfirm: maskTail(existing.bankAccountNumber) }),
      { submit: true, existing }
    );
    expect(errors).toEqual({});
    expect(clean.idProofNumber).toBe("2346");
    expect(clean.bankAccountNumber).toBe("50100012345512");
  });
});

describe("validateEmployment", () => {
  it("accepts valid values and rejects bad ones", () => {
    expect(validateEmployment({ employeeCode: "vy-emp-0007", dateJoined: "2027-01-02", title: "Onboarding Manager", department: "Sales", employmentType: "Full-time", monthlySalary: "45,000" })).toEqual({
      errors: {},
      clean: { employeeCode: "VY-EMP-0007", dateJoined: "2027-01-02", title: "Onboarding Manager", department: "Sales", employmentType: "Full-time", monthlySalary: 45000 },
    });
    const { errors } = validateEmployment({ employeeCode: "VY EMP", dateJoined: "1990-01-01", title: "", department: "", employmentType: "Boss", monthlySalary: "-5" });
    expect(Object.keys(errors).sort()).toEqual(["dateJoined", "employeeCode", "employmentType", "monthlySalary"]);
  });
});

describe("sniffStaffDocumentType", () => {
  it("detects PDF, JPG and PNG only", () => {
    expect(sniffStaffDocumentType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffStaffDocumentType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffStaffDocumentType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffStaffDocumentType(new TextEncoder().encode("<html>"))).toBeNull();
  });
});
