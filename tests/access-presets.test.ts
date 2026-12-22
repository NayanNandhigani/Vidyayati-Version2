import { describe, it, expect } from "vitest";
import { CLASS_SCOPED_MODULES, effectivePermissions, presetNeedsClasses, presetSummary, type PresetModule } from "@/lib/access-presets";
import { isSchoolModule } from "@/lib/school-modules";

const teacher: PresetModule[] = [
  { moduleName: "Students", accessLevel: "VIEW" },
  { moduleName: "Attendance", accessLevel: "EDIT" },
];
const librarian: PresetModule[] = [{ moduleName: "Library", accessLevel: "EDIT" }];

describe("access presets", () => {
  it("gives nothing without a grant", () => {
    expect(effectivePermissions([])).toEqual([]);
  });

  it("gives class modules only for the picked classes, never school-wide", () => {
    const rows = effectivePermissions([{ classIds: ["7A", "7B"], modules: teacher }]);
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.classId !== null)).toBe(true);
    expect(rows).toContainEqual({ moduleName: "Attendance", classId: "7A", accessLevel: "EDIT" });
  });

  it("gives nothing in class modules when no class is picked", () => {
    expect(effectivePermissions([{ classIds: [], modules: teacher }])).toEqual([]);
  });

  it("adds up several presets for one person", () => {
    const rows = effectivePermissions([{ classIds: ["7A"], modules: teacher }, { classIds: [], modules: librarian }]);
    expect(rows).toContainEqual({ moduleName: "Library", classId: null, accessLevel: "EDIT" });
    expect(rows).toHaveLength(3);
  });

  it("uses the higher level where presets overlap, class by class", () => {
    const viewer: PresetModule[] = [{ moduleName: "Attendance", accessLevel: "VIEW" }];
    for (const grants of [
      [{ classIds: ["7A"], modules: teacher }, { classIds: ["7A", "8A"], modules: viewer }],
      [{ classIds: ["7A", "8A"], modules: viewer }, { classIds: ["7A"], modules: teacher }],
    ]) {
      const rows = effectivePermissions(grants).filter((r) => r.moduleName === "Attendance");
      expect(rows.find((r) => r.classId === "7A")?.accessLevel).toBe("EDIT");
      expect(rows.find((r) => r.classId === "8A")?.accessLevel).toBe("VIEW");
    }
  });

  it("knows which presets need classes, and lists modules in menu order", () => {
    expect(presetNeedsClasses(teacher)).toBe(true);
    expect(presetNeedsClasses(librarian)).toBe(false);
    expect(presetSummary([...teacher].reverse())).toBe("Students, Attendance");
    expect(CLASS_SCOPED_MODULES.every(isSchoolModule)).toBe(true);
  });
});
