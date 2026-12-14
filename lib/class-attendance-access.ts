import type { Prisma } from "@prisma/client";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";

// Read-only helpers for server components. Deliberately NOT a "use server"
// file: anything exported from a "use server" file becomes an endpoint the
// browser can call directly, skipping the page's own access checks. Keeping
// these here means only server code that has already checked access can
// call them (security review, 2026-12).

export async function grantClassAttendanceAccess(sdb: Awaited<ReturnType<typeof getScopedDb>>, staffId: string, classId: string) {
  await sdb.staffPermission.upsert({
    where: { staffId_moduleName_classId: { staffId, moduleName: "Attendance", classId } },
    update: { accessLevel: "EDIT" },
    create: scopedCreateData<Prisma.StaffPermissionUncheckedCreateInput>({ staffId, moduleName: "Attendance", classId, accessLevel: "EDIT" }),
  });
}

export async function revokeClassAttendanceAccess(sdb: Awaited<ReturnType<typeof getScopedDb>>, staffId: string, classId: string) {
  await sdb.staffPermission.deleteMany({ where: { staffId, moduleName: "Attendance", classId } });
}
