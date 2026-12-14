import { describe, it, expect } from "vitest";
import { parseOnboarding, academicYearOptions, academicYearEnd, sectionLetters } from "@/lib/school-onboarding";

const TODAY = new Date(2026, 11, 14); // 14 Dec 2026

function form(overrides: Record<string, string | string[]> = {}) {
  const base: Record<string, string | string[]> = {
    name: "Riverdale Public School",
    schoolType: "Private",
    affiliationBoard: "CBSE",
    yearEstablished: "1998",
    email: "Office@Riverdale.in",
    affiliationNumber: "3630123",
    country: "India",
    state: "Telangana",
    city: "Hyderabad",
    area: "Banjara Hills",
    addressLine: "14 MG Road",
    postalCode: "500034",
    principalName: "Sunita Rao",
    principalEmail: "principal@riverdale.in",
    adminName: "Anil Kumar",
    adminUsername: "Anil.Kumar",
    adminEmail: "",
    academicYear: "2026–27",
    academicYearStart: "2026-06-01",
    ...overrides,
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(base)) for (const x of Array.isArray(v) ? v : [v]) fd.append(k, x);
  return fd;
}

describe("academic year helpers", () => {
  it("offers the running year and the next one", () => {
    expect(academicYearOptions(TODAY).map((o) => o.label)).toEqual(["2026–27", "2027–28"]);
    expect(academicYearOptions(new Date(2027, 2, 1)).map((o) => o.label)).toEqual(["2026–27", "2027–28"]);
  });
  it("ends the day before the same date next year", () => {
    expect(academicYearEnd(new Date(Date.UTC(2026, 5, 1))).toISOString().slice(0, 10)).toBe("2027-05-31");
  });
  it("names sections A, B, C", () => {
    expect(sectionLetters(3)).toEqual(["A", "B", "C"]);
  });
});

describe("parseOnboarding", () => {
  it("accepts a full form and cleans it", () => {
    const r = parseOnboarding(form({ classesOffered: ["LKG", "1", "10"], sections_LKG: "2", sections_1: "3" }), TODAY);
    expect(r.error).toBeUndefined();
    expect(r.data).toMatchObject({ email: "office@riverdale.in", adminUsername: "anil.kumar", yearEstablished: 1998, adminEmail: null, academicYearLabel: "2026–27" });
    expect(r.data!.classes).toEqual([
      { grade: "LKG", sections: ["A", "B"] },
      { grade: "1", sections: ["A", "B", "C"] },
      { grade: "10", sections: ["A"] },
    ]);
  });

  it("allows the optional fields and no classes", () => {
    const r = parseOnboarding(form({ schoolType: "", affiliationBoard: "", yearEstablished: "", email: "", affiliationNumber: "", area: "" }), TODAY);
    expect(r.data).toMatchObject({ schoolType: null, affiliationBoard: null, yearEstablished: null, email: null, affiliationNumber: null, area: null, classes: [] });
  });

  it.each([
    ["country", ""],
    ["state", ""],
    ["city", ""],
    ["addressLine", ""],
    ["postalCode", ""],
    ["principalName", ""],
    ["principalEmail", ""],
    ["academicYearStart", ""],
  ])("requires %s", (field, value) => {
    expect(parseOnboarding(form({ [field]: value }), TODAY).error).toBeTruthy();
  });

  it("rejects bad values", () => {
    const bads: Record<string, string | string[]>[] = [
      { schoolType: "Charter" },
      { affiliationBoard: "IB" },
      { yearEstablished: "2099" },
      { email: "nope" },
      { affiliationNumber: "AB12" },
      { postalCode: "012345" },
      { principalEmail: "x@" },
      { academicYear: "2030–31" },
      { academicYearStart: "2027-02-30" },
      { academicYearStart: "2027-06-01" },
      { classesOffered: ["13"] },
      { classesOffered: ["5"], sections_5: "11" },
    ];
    for (const bad of bads) {
      expect(parseOnboarding(form(bad), TODAY).error, JSON.stringify(bad)).toBeTruthy();
    }
  });
});

describe("academic year end date", () => {
  it("defaults to one year after the start when blank", () => {
    const r = parseOnboarding(form({ academicYearEnd: "" }), TODAY);
    expect(r.data!.academicYearEnd.toISOString().slice(0, 10)).toBe("2027-05-31");
  });
  it("uses the date given", () => {
    const r = parseOnboarding(form({ academicYearEnd: "2027-04-30" }), TODAY);
    expect(r.data!.academicYearEnd.toISOString().slice(0, 10)).toBe("2027-04-30");
  });
  it("rejects an end on or before the start, or too far out", () => {
    for (const v of ["2026-06-01", "2026-05-01", "2028-06-01", "2027-13-01"]) {
      expect(parseOnboarding(form({ academicYearEnd: v }), TODAY).error, v).toBeTruthy();
    }
  });
});
