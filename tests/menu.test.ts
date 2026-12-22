import { describe, it, expect } from "vitest";
import { NAV_MENUS, findActive, itemHref, itemLabel, menuFor, moduleLabelForPath, type SchoolRole } from "@/components/sidebar-config";

const labels = (role: SchoolRole, disabled: string[] = [], granted: string[] | null = null) =>
  menuFor(role, new Set(disabled), granted && new Set(granted)).flatMap((g) => g.items.map((i) => itemLabel(i, role)));

describe("school menus", () => {
  it("gives the School Admin the approved menu, with only the add-ons in use", () => {
    expect(labels("SCHOOL_ADMIN", ["Hostel", "Inventory"])).toEqual([
      "Home", "Attendance", "Fees", "Students", "Admissions", "Notices and Events", "Homework", "Timetable", "Exams and Results", "Staff", "Income and Expenses", "Reports", "Transport", "Library", "School Setup",
    ]);
    expect(menuFor("SCHOOL_ADMIN", new Set(["Transport", "Hostel", "Library", "Inventory"]), null).map((g) => g.label)).not.toContain("Add-ons");
  });

  it("shows staff only what they were granted", () => {
    expect(labels("STAFF", [], [])).toEqual(["Home", "My profile"]);
    expect(labels("STAFF", [], ["Attendance", "Homework", "Exams", "Timetable", "Communication", "Events"])).toEqual(["Home", "Attendance", "Homework", "Marks", "Timetable", "Notices", "My profile"]);
    expect(labels("STAFF", [], ["Fees", "Library", "Communication"])).toEqual(["Home", "Fees", "Library", "Notices", "My profile"]);
    expect(labels("STAFF", [], ["Certificates"])).toEqual(["Home", "Certificates", "My profile"]);
    expect(labels("STAFF", ["Library"], ["Fees", "Library"])).toEqual(["Home", "Fees", "My profile"]);
  });

  it("never offers staff the School Admin's setup pages", () => {
    const hrefs = NAV_MENUS.STAFF.flatMap((g) => g.items).flatMap((i) => i.pages.map((p) => p.href));
    expect(hrefs.filter((h) => h.startsWith("/app/institute") || h.startsWith("/app/settings"))).toEqual([]);
  });

  it("gives parents seven items, with the rest under More", () => {
    expect(labels("PARENT")).toEqual(["Home", "Fees", "Attendance and Leave", "Homework", "Results", "Notices and Events", "More"]);
    expect(labels("PARENT", ["Timetable", "Transport", "Hostel", "Library", "Certificates"])).not.toContain("More");
    expect(labels("PARENT", ["Timetable", "Transport", "Hostel", "Library"])).toContain("More");
  });

  it("names an item after its page when only one of its pages is left", () => {
    expect(labels("SCHOOL_ADMIN", ["Students"])).toContain("Certificates");
    expect(labels("STAFF", [], ["Events"])).toContain("Events");
    const menu = menuFor("SCHOOL_ADMIN", new Set(["Students"]), null);
    expect(itemHref(findActive(menu, "/app/certificates", null)!.item)).toBe("/app/certificates");
  });
});

describe("findActive", () => {
  const admin = menuFor("SCHOOL_ADMIN", new Set(), null);
  const at = (path: string, panel: string | null = null) => {
    const a = findActive(admin, path, panel);
    return a && [a.item.label, a.page?.label];
  };
  it("matches the page, its sub-pages and shared pages", () => {
    expect(at("/app/students/abc")).toEqual(["Students", "Students"]);
    expect(at("/app/certificates")).toEqual(["Students", "Certificates"]);
    expect(at("/app/institute")).toEqual(["School Setup", "Academic Management"]);
    expect(at("/app/institute", "subjects")).toEqual(["School Setup", "Academic Management"]);
    expect(at("/app/institute", "fees")).toEqual(["Fees", "Fee Structure"]);
    expect(at("/app/change-password")).toBeNull();
  });
  it("marks More for the parent's hub and the pages in it", () => {
    const parent = menuFor("PARENT", new Set(), null);
    expect(findActive(parent, "/app/more", null)).toMatchObject({ item: { label: "More" }, page: null });
    expect(findActive(parent, "/app/library", null)).toMatchObject({ item: { label: "More" }, page: { label: "Library" } });
  });
});

it("keeps the activity log's module names", () => {
  expect(moduleLabelForPath("/app/employees/1")).toBe("Employees");
  expect(moduleLabelForPath("/app/communication")).toBe("Communication");
  expect(moduleLabelForPath("/app/dashboard")).toBe("Dashboard");
  expect(moduleLabelForPath("/app/more")).toBeNull();
});
