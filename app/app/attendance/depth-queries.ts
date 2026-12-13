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

/** Students below the configured attendance % threshold, or with N+ consecutive absences ending today. */
export async function getAttendanceFlags(classId?: string) {
  const sid = await schoolId();
  const enabled = await hasFeature(sid, "attendance.defaulterAlerts");
  if (!enabled) return { defaulters: [], consecutiveAbsentees: [] };

  const sdb = await getScopedDb();
  const school = await sdb.school.findUniqueOrThrow({ where: { id: sid } });
  const students = await sdb.student.findMany({
    where: { status: "ACTIVE", ...(classId ? { classId } : {}) },
    include: { attendance: { orderBy: { date: "desc" } }, class: true },
  });

  const defaulters: { id: string; name: string; className: string; pct: number }[] = [];
  const consecutiveAbsentees: { id: string; name: string; className: string; streak: number }[] = [];

  for (const s of students) {
    const total = s.attendance.length;
    const present = s.attendance.filter((a) => a.status === "PRESENT").length;
    const pct = total ? Math.round((present / total) * 100) : 100;

    if (school.attendanceDefaulterThresholdPct != null && total > 0 && pct < school.attendanceDefaulterThresholdPct) {
      defaulters.push({ id: s.id, name: `${s.firstName} ${s.surname}`, className: `${s.class.grade}-${s.class.section}`, pct });
    }

    if (school.consecutiveAbsenceAlertDays != null) {
      let streak = 0;
      for (const a of s.attendance) {
        if (a.status === "ABSENT") streak++;
        else break;
      }
      if (streak >= school.consecutiveAbsenceAlertDays) {
        consecutiveAbsentees.push({ id: s.id, name: `${s.firstName} ${s.surname}`, className: `${s.class.grade}-${s.class.section}`, streak });
      }
    }
  }

  return { defaulters, consecutiveAbsentees };
}
