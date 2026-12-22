import type { Holiday, Prisma } from "@prisma/client";
import { dateOnlyString, parseDateOnly } from "./ist";
import type { ScopedDb } from "./tenant-db";
import { parseWeeklyOffs, type HolidayEntry, type SavedMarks, type SchoolCalendar } from "./holidays";

export function toHolidayEntry(h: Holiday): HolidayEntry {
  return {
    id: h.id,
    name: h.name,
    type: h.holidayType,
    from: dateOnlyString(h.startDate),
    to: dateOnlyString(h.endDate),
    dayType: h.dayType,
    appliesTo: h.appliesTo,
    classIds: h.classIds,
    academicYearId: h.academicYearId,
    nonWorkingDay: h.nonWorkingDay,
    description: h.description ?? "",
    cancelled: h.cancelledAt !== null,
  };
}

/** The school's holidays (cancelled ones included, marked as such) and weekly offs. Pass from/to to load only the holidays touching those dates. */
export async function loadSchoolCalendar(sdb: ScopedDb, schoolId: string, range?: { from: string; to: string }): Promise<SchoolCalendar> {
  const [holidays, school] = await Promise.all([
    sdb.holiday.findMany({
      where: range ? { startDate: { lte: parseDateOnly(range.to)! }, endDate: { gte: parseDateOnly(range.from)! } } : {},
      orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
    }),
    sdb.school.findUnique({ where: { id: schoolId }, select: { weeklyOffs: true } }),
  ]);
  return { holidays: holidays.map(toHolidayEntry), weeklyOffs: parseWeeklyOffs(school?.weeklyOffs) };
}

/** Saved attendance counted by date, class and status, for reviewing a calendar change. No range = every saved date. */
export async function loadSavedMarks(sdb: ScopedDb, range?: { from: string; to: string }): Promise<SavedMarks[]> {
  const date: Prisma.DateTimeFilter | undefined = range ? { gte: parseDateOnly(range.from)!, lte: parseDateOnly(range.to)! } : undefined;
  const [students, staff] = await Promise.all([
    sdb.attendance.groupBy({ by: ["date", "classId", "status"], where: { date }, _count: true }),
    sdb.staffAttendance.groupBy({ by: ["date", "status"], where: { date }, _count: true }),
  ]);
  return [
    ...students.map((r) => ({ date: dateOnlyString(r.date), classId: r.classId, group: "students" as const, status: r.status, count: r._count })),
    ...staff.map((r) => ({ date: dateOnlyString(r.date), classId: null, group: "staff" as const, status: r.status, count: r._count })),
  ];
}
