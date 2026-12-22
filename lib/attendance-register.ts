import type { AttendanceStatus } from "@prisma/client";
import { attendancePercent, formatAttendancePercent } from "./attendance";
import { studentName } from "./format";
import { loadSchoolCalendar } from "./holiday-calendar";
import { countWorkingDays, monthRange, monthSummary, type Audience } from "./holidays";
import { dateOnlyString, parseDateOnly } from "./ist";
import type { ScopedDb } from "./tenant-db";

export type RegisterMark = "P" | "A" | "½" | "HL" | "WO" | "–";
export const MARK_LETTER: Record<AttendanceStatus, RegisterMark> = { PRESENT: "P", ABSENT: "A", HALF_DAY: "½" };

export const isMonth = (v: string | null | undefined): v is string => !!v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** One class's month: a mark per student per day, with holidays (HL) and weekly offs (WO) left out of the totals and the percentage. */
export async function getMonthlyRegister(sdb: ScopedDb, schoolId: string, classId: string, month: string) {
  const { from, to } = monthRange(month);
  const [cls, calendar, school, records, current] = await Promise.all([
    sdb.class.findFirst({ where: { id: classId } }),
    loadSchoolCalendar(sdb, schoolId, { from, to }),
    sdb.school.findUnique({ where: { id: schoolId }, select: { halfDayAttendanceWeight: true } }),
    // classId is stamped when attendance is saved; older rows without it use the student's class.
    sdb.attendance.findMany({
      where: { date: { gte: parseDateOnly(from)!, lte: parseDateOnly(to)! }, OR: [{ classId }, { classId: null, student: { classId } }] },
      select: { date: true, status: true, student: { select: { id: true, firstName: true, surname: true } } },
    }),
    sdb.student.findMany({ where: { classId, status: "ACTIVE" }, select: { id: true, firstName: true, surname: true } }),
  ]);
  if (!cls) return null;

  const audience: Audience = { group: "students", classId };
  const summary = monthSummary(calendar, month, audience);
  const halfDayWeight = school ? Number(school.halfDayAttendanceWeight) : 0.5;
  const people = new Map([...current, ...records.map((r) => r.student)].map((s) => [s.id, studentName(s)]));
  const byStudent = new Map<string, Map<string, AttendanceStatus>>();
  for (const r of records) byStudent.set(r.student.id, (byStudent.get(r.student.id) ?? new Map()).set(dateOnlyString(r.date), r.status));

  const students = [...people].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => {
    const marks = byStudent.get(id) ?? new Map<string, AttendanceStatus>();
    const cells = summary.days.map(({ date, status }): RegisterMark => (status.closed ? (status.reportAs === "weeklyOff" ? "WO" : "HL") : marks.has(date) ? MARK_LETTER[marks.get(date)!] : "–"));
    const counts = countWorkingDays(calendar, [...marks].map(([date, status]) => ({ date, status, audience })));
    const pct = attendancePercent(counts, halfDayWeight);
    return { id, name, cells, counts, percent: pct === null ? "—" : formatAttendancePercent(pct) };
  });

  return { className: `Class ${cls.grade}-${cls.section}`, summary, students, halfDayWeight, onlySundaysOff: calendar.weeklyOffs.every((k) => k.startsWith("0-")) };
}

export type MonthlyRegister = NonNullable<Awaited<ReturnType<typeof getMonthlyRegister>>>;
