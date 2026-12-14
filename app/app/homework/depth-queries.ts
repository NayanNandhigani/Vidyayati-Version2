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

/** Every still-pending (by due date, not yet submitted) homework item across a parent's linked students — for the overdue dashboard. */
export async function getOverdueHomework(studentIds: string[]) {
  const enabled = await hasFeature(await schoolId(), "homework.attachmentsAndDigest");
  if (!enabled || studentIds.length === 0) return [];

  const sdb = await getScopedDb();
  const overdue = await sdb.homeworkSubmission.findMany({
    where: { studentId: { in: studentIds }, status: "PENDING", assignment: { dueDate: { lt: new Date() } } },
    include: { assignment: { include: { subject: true } }, student: true },
    orderBy: { assignment: { dueDate: "asc" } },
  });

  return overdue.map((o) => ({
    id: o.id,
    studentName: `${o.student.firstName} ${o.student.surname}`,
    title: o.assignment.title,
    subject: o.assignment.subject.name,
    dueDate: o.assignment.dueDate.toISOString(),
  }));
}
