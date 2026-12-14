import { formatIST } from "@/lib/ist";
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

export async function getSeating(examId: string) {
  const sdb = await getScopedDb();
  const seats = await sdb.examSeating.findMany({
    where: { examId },
    include: { student: true, room: true },
    orderBy: [{ room: { name: "asc" } }, { seatNo: "asc" }],
  });
  return seats.map((s) => ({ id: s.id, studentName: `${s.student.firstName} ${s.student.surname}`, roomName: s.room?.name ?? "Unassigned", seatNo: s.seatNo }));
}

/** Whether a parent should currently see this exam's marks for this student. */
export async function canViewExamResults(examId: string, studentId: string): Promise<{ visible: boolean; reason?: string }> {
  const sdb = await getScopedDb();
  const sid = await schoolId();

  // Not yet approved by a School Admin = not "successfully scheduled" —
  // this check applies regardless of the exams.resultRelease feature flag,
  // unlike the release-date/fee-lock checks below which are that feature's
  // own depth behaviour.
  const examStatus = await sdb.exam.findUnique({ where: { id: examId }, select: { approvalStatus: true } });
  if (examStatus?.approvalStatus !== "APPROVED") {
    return { visible: false, reason: "This exam hasn't been approved yet." };
  }

  const enabled = await hasFeature(sid, "exams.resultRelease");
  if (!enabled) return { visible: true };

  const [exam, school] = await Promise.all([
    sdb.exam.findUnique({ where: { id: examId }, select: { resultReleaseAt: true } }),
    sdb.school.findUniqueOrThrow({ where: { id: sid }, select: { resultsLockUntilFeesCleared: true } }),
  ]);

  if (exam?.resultReleaseAt && exam.resultReleaseAt > new Date()) {
    return { visible: false, reason: `Results release on ${formatIST(exam.resultReleaseAt, { day: "2-digit", month: "short", year: "numeric" })}.` };
  }

  if (school.resultsLockUntilFeesCleared) {
    const [instalments, payments] = await Promise.all([
      sdb.feeInstalment.findMany({ where: { studentId } }),
      sdb.feePayment.findMany({ where: { studentId } }),
    ]);
    const totalDue = instalments.reduce((s, f) => s + Number(f.amount), 0);
    const totalPaid = payments.reduce((s, p) => s + Number(p.amount), 0);
    if (totalPaid < totalDue) {
      return { visible: false, reason: "Clear pending fee dues to view exam results." };
    }
  }

  return { visible: true };
}
