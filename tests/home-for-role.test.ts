import { describe, it, expect } from "vitest";
import { homeForRole } from "@/lib/home-for-role";

describe("homeForRole", () => {
  it("sends platform roles to the Super Admin portal", () => {
    expect(homeForRole("SUPER_ADMIN")).toBe("/super-admin/dashboard");
    expect(homeForRole("PLATFORM_STAFF")).toBe("/super-admin/dashboard");
  });
  it("sends school roles to the school portal", () => {
    expect(homeForRole("SCHOOL_ADMIN")).toBe("/app/dashboard");
    expect(homeForRole("STAFF")).toBe("/app/dashboard");
    expect(homeForRole("PARENT")).toBe("/app/dashboard");
    expect(homeForRole(undefined)).toBe("/app/dashboard");
  });
});
