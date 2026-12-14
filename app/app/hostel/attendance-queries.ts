import { HostelAttendanceSession } from "@prisma/client";
import { todayIST } from "@/lib/ist";
import { getScopedDb } from "@/lib/tenant-db";
import { studentName } from "@/lib/format";

// Read-only helpers for server components. Deliberately NOT a "use server"
// file: anything exported from a "use server" file becomes an endpoint the
// browser can call directly, skipping the page's own access checks. Keeping
// these here means only server code that has already checked access can
// call them (security review, 2026-12).

/** Today's absentees (any session) + a 30-day present % per resident — feeds the Attendance tab's reports panel. */
export async function getHostelAttendanceSummary() {
  const sdb = await getScopedDb();

  const residents = await sdb.student.findMany({
    where: { hostelAllocations: { some: {} } },
    include: { hostelAttendance: { orderBy: { date: "desc" }, take: 90 } },
  });

  const todayKey = todayIST();

  const absentToday: { id: string; name: string; session: HostelAttendanceSession }[] = [];
  const summary: { id: string; name: string; pct: number; marked: number }[] = [];

  for (const s of residents) {
    const todaysMarks = s.hostelAttendance.filter((a) => a.date.toISOString().slice(0, 10) === todayKey);
    for (const m of todaysMarks) {
      if (m.status === "ABSENT") absentToday.push({ id: s.id, name: studentName(s), session: m.session });
    }

    const recent = s.hostelAttendance.slice(0, 90);
    const present = recent.filter((a) => a.status !== "ABSENT").length;
    const pct = recent.length ? Math.round((present / recent.length) * 100) : 100;
    summary.push({ id: s.id, name: studentName(s), pct, marked: recent.length });
  }

  return { absentToday, summary };
}
