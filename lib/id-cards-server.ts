import type { ScopedDb } from "@/lib/tenant-db";
import { staffMergeContext, studentMergeContext } from "@/lib/id-cards";

/** What fills a student's card: the merge-field values and their photo. */
export async function studentCardContext(sdb: ScopedDb, schoolId: string, studentId: string) {
  const [student, school] = await Promise.all([
    sdb.student.findUniqueOrThrow({ where: { id: studentId }, include: { class: true, parentLinks: { include: { parent: true } } } }),
    sdb.school.findUniqueOrThrow({ where: { id: schoolId } }),
  ]);
  const guardian =
    student.parentLinks.find((l) => l.relation === "FATHER") ??
    student.parentLinks.find((l) => l.relation === "MOTHER") ??
    student.parentLinks[0];
  return { ctx: studentMergeContext(student, school, guardian ? { name: guardian.parent.name, phone: guardian.parent.phone } : null), photoPath: student.photoPath };
}

/** What fills a staff member's card: the merge-field values and their photo. */
export async function staffCardContext(sdb: ScopedDb, schoolId: string, staffId: string) {
  const [staff, school] = await Promise.all([
    sdb.staffProfile.findUniqueOrThrow({ where: { id: staffId }, include: { user: true } }),
    sdb.school.findUniqueOrThrow({ where: { id: schoolId } }),
  ]);
  return { ctx: staffMergeContext(staff, school), photoPath: staff.photoPath };
}
