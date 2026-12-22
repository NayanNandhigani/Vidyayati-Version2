import { describe, it, expect } from "vitest";
import { SCHOOL_MODULES, isSchoolModule } from "@/lib/school-modules";
import { NAV_MENUS } from "@/components/sidebar-config";

describe("Super Admin module toggles", () => {
  it("covers every school module in the sidebar, so each one can be switched off per school", () => {
    const sidebarModules = Object.values(NAV_MENUS)
      .flat()
      .flatMap((g) => g.items)
      .flatMap((i) => i.pages.map((p) => p.module))
      .filter((m): m is string => !!m && m !== "Teaching"); // Teaching is behind a code-level flag, not a per-school toggle
    for (const m of sidebarModules) expect(SCHOOL_MODULES).toContain(m);
  });

  it("accepts Hostel and Inventory (previously rejected as unknown)", () => {
    expect(isSchoolModule("Hostel")).toBe(true);
    expect(isSchoolModule("Inventory")).toBe(true);
    expect(isSchoolModule("Nonsense")).toBe(false);
  });
});
