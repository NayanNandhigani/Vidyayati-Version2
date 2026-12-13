import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { hasFeature } from "@/lib/feature-flags";

// Read-only helpers for server components. Deliberately NOT a "use server"
// file: anything exported from a "use server" file becomes an endpoint the
// browser can call directly, skipping the page's own access checks. Keeping
// these here means only server code that has already checked access can
// call them (security review, 2026-12).

async function schoolId() {
  const session = await auth();
  return session!.user.schoolId!;
}

/** Siblings = other active students sharing at least one guardian, via the existing StudentParentLink table — no new relationship model needed. */
export async function getSiblings(studentId: string) {
  const sdb = await getScopedDb();
  const enabled = await hasFeature(await schoolId(), "students.siblings");
  if (!enabled) return [];

  const links = await sdb.studentParentLink.findMany({ where: { studentId }, select: { parentId: true } });
  const parentIds = links.map((l) => l.parentId);
  if (parentIds.length === 0) return [];

  const siblingLinks = await sdb.studentParentLink.findMany({
    where: { parentId: { in: parentIds }, studentId: { not: studentId } },
    include: { student: { include: { class: true } } },
    distinct: ["studentId"],
  });

  return siblingLinks.map((l) => ({
    id: l.student.id,
    name: `${l.student.firstName} ${l.student.surname}`,
    className: `${l.student.class.grade}-${l.student.class.section}`,
    admissionNo: l.student.admissionNo,
  }));
}
