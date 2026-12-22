"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { runAction, UserError } from "@/lib/action-result";
import { loadSavedMarks, loadSchoolCalendar } from "@/lib/holiday-calendar";
import {
  SPECIAL_WORKING_DAY, WEEKDAY_NAMES, calendarDay, forcesWorkingDay, longDate, parseWeeklyOffs, reviewSavedAttendance, validateHoliday,
  type HolidayEntry, type HolidayFieldErrors, type HolidayInput, type ReviewRow, type SchoolCalendar,
} from "@/lib/holidays";
import { parseDateOnly } from "@/lib/ist";
import { requireModuleAccess } from "@/lib/permissions";
import { getScopedDb, scopedCreateData, type ScopedDb } from "@/lib/tenant-db";

// Holidays are added, changed, cancelled and restored by the School Admin
// only. Any change that would stop saved attendance from counting is sent
// back once as `review`, and only saved when the admin confirms it. No
// attendance record is ever changed or deleted here.

export type HolidayActionResult = { error?: string; fieldErrors?: HolidayFieldErrors; review?: ReviewRow[]; saved?: boolean };

async function requireHolidayAdmin() {
  const session = await auth();
  if (session?.user?.role !== "SCHOOL_ADMIN") throw new UserError("Only a School Admin can change holidays.");
  await requireModuleAccess("Attendance", "EDIT");
  return { schoolId: session.user.schoolId!, userId: session.user.id, sdb: await getScopedDb() };
}

function refresh() {
  // Attendance, dashboards, profiles and reports all depend on the calendar.
  revalidatePath("/app", "layout");
}

async function reviewChange(sdb: ScopedDb, before: SchoolCalendar, after: SchoolCalendar, range?: { from: string; to: string }, onlyChanged = false): Promise<ReviewRow[] | null> {
  const [saved, classes] = await Promise.all([loadSavedMarks(sdb, range), sdb.class.findMany({ select: { id: true, grade: true, section: true } })]);
  return reviewSavedAttendance(before, after, saved, classes, onlyChanged)?.rows ?? null;
}

const spanOf = (...entries: (HolidayEntry | undefined)[]) => {
  const list = entries.filter((e): e is HolidayEntry => !!e);
  return { from: list.map((e) => e.from).sort()[0]!, to: list.map((e) => e.to).sort().at(-1)! };
};

export async function saveHoliday(raw: HolidayInput, confirmed = false): Promise<HolidayActionResult> {
  return runAction(async (): Promise<HolidayActionResult> => {
    const { schoolId, userId, sdb } = await requireHolidayAdmin();
    const input: HolidayInput = {
      id: raw.id ? String(raw.id) : null,
      name: String(raw.name ?? "").trim(),
      type: String(raw.type ?? ""),
      from: String(raw.from ?? ""),
      to: String(raw.to ?? ""),
      dayType: raw.dayType === "HALF_DAY" ? "HALF_DAY" : "FULL_DAY",
      appliesTo: raw.appliesTo === "STUDENTS" || raw.appliesTo === "STAFF" || raw.appliesTo === "CLASSES" ? raw.appliesTo : "ENTIRE_SCHOOL",
      classIds: raw.appliesTo === "CLASSES" && Array.isArray(raw.classIds) ? [...new Set(raw.classIds.map(String))] : [],
      academicYearId: raw.academicYearId ? String(raw.academicYearId) : null,
      nonWorkingDay: raw.nonWorkingDay !== false,
      description: String(raw.description ?? "").trim(),
    };
    if (forcesWorkingDay(input)) input.nonWorkingDay = false;

    const fieldErrors = validateHoliday(input);
    if (Object.keys(fieldErrors).length) throw new UserError("Please fix the highlighted fields.", fieldErrors);

    // Ids come from the browser: only this school's own classes and years are kept.
    const [classCount, year, calendar] = await Promise.all([
      input.classIds.length ? sdb.class.count({ where: { id: { in: input.classIds } } }) : 0,
      input.academicYearId ? sdb.academicYear.findFirst({ where: { id: input.academicYearId }, select: { id: true } }) : null,
      loadSchoolCalendar(sdb, schoolId),
    ]);
    if (classCount !== input.classIds.length) throw new UserError("One of the selected classes no longer exists. Please select the classes again.", { classIds: "Select the classes again." });
    if (input.academicYearId && !year) throw new UserError("That academic year no longer exists. Please select another one.");

    const old = input.id ? calendar.holidays.find((h) => h.id === input.id) : undefined;
    if (input.id && !old) throw new UserError("This holiday no longer exists. Please refresh the page.");

    const next: HolidayEntry = { ...input, id: input.id ?? "new", cancelled: old?.cancelled ?? false };
    if (!confirmed) {
      const after = { ...calendar, holidays: [...calendar.holidays.filter((h) => h.id !== input.id), next] };
      const review = await reviewChange(sdb, calendar, after, spanOf(old, next));
      if (review) return { review };
    }

    const data = {
      name: input.name,
      holidayType: input.type,
      startDate: parseDateOnly(input.from)!,
      endDate: parseDateOnly(input.to)!,
      dayType: input.dayType,
      appliesTo: input.appliesTo,
      classIds: input.classIds,
      academicYearId: input.academicYearId,
      nonWorkingDay: input.nonWorkingDay,
      description: input.description || null,
    };
    if (input.id) await sdb.holiday.update({ where: { id: input.id }, data });
    else await sdb.holiday.create({ data: scopedCreateData<Prisma.HolidayUncheckedCreateInput>({ ...data, createdById: userId }) });
    refresh();
    return { saved: true };
  }, "saveHoliday");
}

/** Cancels a holiday (its dates open again and saved records count again) or restores it. */
export async function setHolidayCancelled(id: string, cancelled: boolean, confirmed = false): Promise<HolidayActionResult> {
  return runAction(async (): Promise<HolidayActionResult> => {
    const { schoolId, sdb } = await requireHolidayAdmin();
    const calendar = await loadSchoolCalendar(sdb, schoolId);
    const old = calendar.holidays.find((h) => h.id === id);
    if (!old) throw new UserError("This holiday no longer exists. Please refresh the page.");
    if (!confirmed) {
      const after = { ...calendar, holidays: calendar.holidays.map((h) => (h.id === id ? { ...h, cancelled } : h)) };
      const review = await reviewChange(sdb, calendar, after, spanOf(old));
      if (review) return { review };
    }
    await sdb.holiday.update({ where: { id }, data: { cancelledAt: cancelled ? new Date() : null } });
    refresh();
    return { saved: true };
  }, "setHolidayCancelled");
}

/** Opens one closed date for attendance by adding a Special Working Day for it. The holiday itself stays as it is for its other dates. */
export async function reopenAttendanceDate(date: string): Promise<HolidayActionResult> {
  return runAction(async (): Promise<HolidayActionResult> => {
    const { schoolId, userId, sdb } = await requireHolidayAdmin();
    const day = parseDateOnly(date);
    if (!day) throw new UserError("Pick a valid date.");
    const calendar = await loadSchoolCalendar(sdb, schoolId, { from: date, to: date });
    const already = calendarDay(calendar, date);
    if (already.kind !== "work" || already.entry?.appliesTo !== "ENTIRE_SCHOOL") {
      const year = await sdb.academicYear.findFirst({ where: { startDate: { lte: day }, endDate: { gte: day } }, select: { id: true } });
      await sdb.holiday.create({
        data: scopedCreateData<Prisma.HolidayUncheckedCreateInput>({
          name: "Attendance reopened",
          holidayType: SPECIAL_WORKING_DAY,
          startDate: day,
          endDate: day,
          nonWorkingDay: false,
          academicYearId: year?.id ?? null,
          description: `Attendance reopened for ${longDate(date)}.`,
          createdById: userId,
        }),
      });
    }
    refresh();
    return { saved: true };
  }, "reopenAttendanceDate");
}

/** Settings → Academic Calendar: which days of the week are off. */
export async function saveWeeklyOffs(offs: string[], confirmed = false): Promise<HolidayActionResult> {
  return runAction(async (): Promise<HolidayActionResult> => {
    const { schoolId, sdb } = await requireHolidayAdmin();
    if (!Array.isArray(offs)) throw new UserError("Pick the weekly holidays again.");
    const weeklyOffs = parseWeeklyOffs(offs);
    if (WEEKDAY_NAMES.every((_, d) => [1, 2, 3, 4, 5].every((n) => weeklyOffs.includes(`${d}-${n}`)))) throw new UserError("At least one day must be a working day.");
    const calendar = await loadSchoolCalendar(sdb, schoolId);
    if (!confirmed) {
      const review = await reviewChange(sdb, calendar, { ...calendar, weeklyOffs }, undefined, true);
      if (review) return { review };
    }
    await sdb.school.update({ where: { id: schoolId }, data: { weeklyOffs } });
    refresh();
    return { saved: true };
  }, "saveWeeklyOffs");
}
