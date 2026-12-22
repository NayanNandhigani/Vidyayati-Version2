import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db: { $extends: () => "scoped-client" } }));

import { getSchoolToolsDb } from "@/lib/school-tools";

describe("school tools are Super Admin only", () => {
  beforeEach(() => auth.mockReset());

  it.each(["SCHOOL_ADMIN", "STAFF", "PARENT", "PLATFORM_STAFF"])("refuses %s", async (role) => {
    auth.mockResolvedValue({ user: { id: "u1", role, schoolId: "s1" } });
    await expect(getSchoolToolsDb("s1")).rejects.toThrow("Only a Super Admin");
  });

  it("refuses a signed-out visitor", async () => {
    auth.mockResolvedValue(null);
    await expect(getSchoolToolsDb("s1")).rejects.toThrow("Only a Super Admin");
  });

  it("allows a Super Admin", async () => {
    auth.mockResolvedValue({ user: { id: "u1", role: "SUPER_ADMIN", schoolId: null } });
    await expect(getSchoolToolsDb("s1")).resolves.toBe("scoped-client");
  });

  // Every exported action in these files must go through the guard.
  it.each([
    ["app/super-admin/schools/[id]/grading-actions.ts", "getSchoolToolsDb("],
    ["app/super-admin/schools/[id]/document-editor-actions.ts", "getSchoolToolsDb("],
    ["app/super-admin/schools/[id]/id-card-actions.ts", "getSchoolToolsDb("],
    ["app/site/[code]/actions.ts", "websiteDb("],
  ])("guards every action in %s", (file, guard) => {
    const src = readFileSync(path.resolve(__dirname, "..", file), "utf8");
    const actions = src.split(/^export async function /m).slice(1);
    expect(actions.length).toBeGreaterThan(0);
    for (const a of actions) expect(a, a.slice(0, 40)).toContain(guard);
  });
});
