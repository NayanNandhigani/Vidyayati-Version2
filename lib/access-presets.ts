import type { AccessLevel } from "@prisma/client";
import { SCHOOL_MODULES } from "@/lib/school-modules";

// Access presets (Nayan, 2026-12-22): only the Super Admin defines presets
// and grants them to a school's staff. A staff member's access is exactly
// the sum of the presets they hold, worked out here on every request, so a
// changed preset applies to everyone who holds it at once.

/** Modules that act on one class at a time. A preset gives these only for the classes picked on the grant. */
export const CLASS_SCOPED_MODULES = ["Students", "Attendance", "Exams", "Homework", "Timetable"] as const;

export type PresetModule = { moduleName: string; accessLevel: AccessLevel };
export type AccessPresetData = { id: string; name: string; modules: PresetModule[] };
export type GrantInput = { presetId: string; classIds: string[] };
export type PermissionRow = { moduleName: string; classId: string | null; accessLevel: AccessLevel };

const RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function isClassScoped(moduleName: string): boolean {
  return (CLASS_SCOPED_MODULES as readonly string[]).includes(moduleName);
}

export function presetNeedsClasses(modules: PresetModule[]): boolean {
  return modules.some((m) => m.accessLevel !== "NONE" && isClassScoped(m.moduleName));
}

/** One row per module (or per module and class). Where two presets overlap, the higher level wins. */
export function effectivePermissions(grants: { classIds: string[]; modules: PresetModule[] }[]): PermissionRow[] {
  const rows = new Map<string, PermissionRow>();
  for (const grant of grants) {
    for (const { moduleName, accessLevel } of grant.modules) {
      if (accessLevel === "NONE") continue;
      for (const classId of isClassScoped(moduleName) ? grant.classIds : [null]) {
        const key = `${moduleName}:${classId ?? ""}`;
        const current = rows.get(key);
        if (!current || RANK[accessLevel] > RANK[current.accessLevel]) rows.set(key, { moduleName, classId, accessLevel });
      }
    }
  }
  return [...rows.values()];
}

/** Modules a preset opens, in menu order. */
export function presetSummary(modules: PresetModule[]): string {
  const on = new Set(modules.filter((m) => m.accessLevel !== "NONE").map((m) => m.moduleName));
  return SCHOOL_MODULES.filter((m) => on.has(m)).join(", ") || "Nothing allowed yet";
}
