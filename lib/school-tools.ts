import { auth } from "@/auth";
import { scopedDb, type ScopedDb } from "@/lib/tenant-db";

// Website Builder, ID card templates, Grading, Document Editor and the
// school's Audit Log are managed ONLY by a Super Admin, per school, from
// Super Admin → Schools → [school] (Nayan, 2026-12-22). Schools use the
// result (issue certificates, get grades, print cards) but can't change it,
// and Vidya Yati platform staff can't either.

export async function isSuperAdmin(): Promise<boolean> {
  const session = await auth();
  return session?.user?.role === "SUPER_ADMIN";
}

/**
 * The guard + database client for every school-tool page and action: throws
 * unless the caller is a Super Admin, then returns a client scoped to the
 * given school, so these queries keep the same tenant isolation (and audit
 * trail) as the school portal's own.
 */
export async function getSchoolToolsDb(schoolId: string): Promise<ScopedDb> {
  const session = await auth();
  if (session?.user?.role !== "SUPER_ADMIN") throw new Error("Only a Super Admin can manage this.");
  if (typeof schoolId !== "string" || !schoolId) throw new Error("Missing school.");
  return scopedDb(schoolId, session.user.id);
}
