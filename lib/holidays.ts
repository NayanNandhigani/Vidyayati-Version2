// Holidays and weekly offs: the one place that decides whether a date is
// closed, and for whom. Pure functions with no database access, so the
// server actions, the reports and the browser calendar all agree.
//
// Dates are "YYYY-MM-DD" strings (see lib/ist.ts); they sort and compare as
// plain text.

import type { AttendanceStatus, HolidayAppliesTo, HolidayDayType } from "@prisma/client";
import { parseDateOnly } from "./ist";

export const SPECIAL_WORKING_DAY = "Special Working Day";
export const SPECIAL_EVENT = "Special Event";
export const WEEKLY_OFF = "Weekly Off";

export const HOLIDAY_TYPES = [
  "Public Holiday",
  "State Holiday",
  "Festival Holiday",
  "School Holiday",
  "Summer Vacation",
  "Winter Vacation",
  WEEKLY_OFF,
  "Emergency Closure",
  "Staff Development",
  SPECIAL_EVENT,
  SPECIAL_WORKING_DAY,
  "Other",
] as const;

export type HolidayEntry = {
  id: string;
  name: string;
  type: string;
  from: string;
  to: string;
  dayType: HolidayDayType;
  appliesTo: HolidayAppliesTo;
  classIds: string[];
  academicYearId: string | null;
  nonWorkingDay: boolean;
  description: string;
  cancelled: boolean;
};

export type SchoolCalendar = { holidays: HolidayEntry[]; weeklyOffs: string[] };

/** Whose attendance is being asked about. */
export type Audience = { group: "staff" } | { group: "students"; classId: string | null };

export type ClassRef = { id: string; grade: string; section: string; yearId?: string };

// ---------------------------------------------------------------- Weekly offs

/** Every Sunday: what a school has until it saves its own weekly holidays. */
export const DEFAULT_WEEKLY_OFFS = ["0-1", "0-2", "0-3", "0-4", "0-5"];

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "6-2" for the 2nd Saturday of a month: weekday, then which one of the month it is. */
function weeklyKey(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  return `${d.getUTCDay()}-${Math.ceil(d.getUTCDate() / 7)}`;
}

/** Reads School.weeklyOffs. Null (never saved) means every Sunday; anything that isn't a valid key is dropped. */
export function parseWeeklyOffs(value: unknown): string[] {
  if (!Array.isArray(value)) return DEFAULT_WEEKLY_OFFS;
  return [...new Set(value.filter((k): k is string => typeof k === "string" && /^[0-6]-[1-5]$/.test(k)))].sort();
}

export type WeeklyOptions = { sunday: boolean; secondSaturday: boolean; fourthSaturday: boolean };

export function weeklyOffsFromOptions(o: WeeklyOptions): string[] {
  return [...(o.sunday ? DEFAULT_WEEKLY_OFFS : []), ...(o.secondSaturday ? ["6-2"] : []), ...(o.fourthSaturday ? ["6-4"] : [])];
}

/** The simple tick boxes that describe these weekly offs, or null when only the custom grid can. */
export function weeklyOptionsFrom(offs: string[]): WeeklyOptions | null {
  const options = { sunday: offs.includes("0-1"), secondSaturday: offs.includes("6-2"), fourthSaturday: offs.includes("6-4") };
  const same = weeklyOffsFromOptions(options);
  return same.length === offs.length && same.every((k) => offs.includes(k)) ? options : null;
}

// ------------------------------------------------------------- What a date is

export type DayKind = "work" | "holiday" | "half" | "event" | "off";

/** What an entry makes of its dates; decides the calendar colour. */
export function kindOf(h: HolidayEntry): DayKind {
  if (h.type === SPECIAL_WORKING_DAY) return "work";
  if (h.dayType === "HALF_DAY") return "half";
  if (!h.nonWorkingDay) return "event";
  return h.type === WEEKLY_OFF ? "off" : "holiday";
}

const covers = (h: HolidayEntry, date: string) => !h.cancelled && h.from <= date && date <= h.to;

export function appliesToAudience(h: HolidayEntry, a: Audience): boolean {
  if (h.appliesTo === "ENTIRE_SCHOOL") return true;
  if (a.group === "staff") return h.appliesTo === "STAFF";
  return h.appliesTo === "STUDENTS" || (h.appliesTo === "CLASSES" && a.classId !== null && h.classIds.includes(a.classId));
}

export type DayStatus =
  | { closed: false; entry: null }
  /** `reportAs` is how reports count it: a weekly off inside a vacation is still a weekly off. `entry` is null for a plain weekly off. */
  | { closed: true; reportAs: "holiday" | "weeklyOff"; name: string; entry: HolidayEntry | null };

/** Is attendance closed on this date for these people? A Special Working Day always opens it. */
export function dayStatus(cal: SchoolCalendar, date: string, audience: Audience): DayStatus {
  const entries = cal.holidays.filter((h) => covers(h, date) && appliesToAudience(h, audience));
  if (entries.some((h) => kindOf(h) === "work")) return { closed: false, entry: null };
  const weekly = cal.weeklyOffs.includes(weeklyKey(date));
  const entry = entries.find((h) => kindOf(h) === "holiday") ?? entries.find((h) => kindOf(h) === "off") ?? null;
  if (!entry && !weekly) return { closed: false, entry: null };
  return { closed: true, reportAs: weekly || kindOf(entry!) === "off" ? "weeklyOff" : "holiday", name: entry?.name ?? "Weekly off", entry };
}

/** Something worth telling the person marking an open date: a half day, a school event, or a holiday for other people. */
export function openDayNote(cal: SchoolCalendar, date: string, audience: Audience): HolidayEntry | null {
  const entries = cal.holidays.filter((h) => covers(h, date) && kindOf(h) !== "off");
  const own = entries.filter((h) => appliesToAudience(h, audience));
  return own.find((h) => kindOf(h) === "work") ?? own.find((h) => kindOf(h) === "half") ?? own.find((h) => kindOf(h) === "event") ?? entries.find((h) => kindOf(h) === "holiday" && !own.includes(h)) ?? null;
}

/** The entry that gives a date its look on the school-wide calendar. A working day for only some people doesn't hide a holiday for the rest. */
export function calendarDay(cal: SchoolCalendar, date: string): { kind: DayKind; entry: HolidayEntry | null } {
  const rank = (h: HolidayEntry) => (kindOf(h) === "work" ? (h.appliesTo === "ENTIRE_SCHOOL" ? 0 : 4) : { holiday: 1, half: 2, event: 3, off: 5 }[kindOf(h) as "holiday" | "half" | "event" | "off"]);
  const best = cal.holidays.filter((h) => covers(h, date)).sort((a, b) => rank(a) - rank(b))[0];
  const weekly = cal.weeklyOffs.includes(weeklyKey(date));
  if (best) return { kind: kindOf(best), entry: best };
  return { kind: weekly ? "off" : "work", entry: null };
}

// ------------------------------------------------------------------- Counting

export type AttendanceCounts = Record<AttendanceStatus, number>;

/** Attendance totals over working days only: marks saved on a date that is now closed are left out. */
export function countWorkingDays(cal: SchoolCalendar, rows: { date: string; status: AttendanceStatus; audience: Audience }[]): AttendanceCounts {
  const counts: AttendanceCounts = { PRESENT: 0, ABSENT: 0, HALF_DAY: 0 };
  for (const r of rows) if (!dayStatus(cal, r.date, r.audience).closed) counts[r.status] += 1;
  return counts;
}

/** Every date from `from` to `to`, both included. */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  const end = new Date(`${to}T00:00:00.000Z`).getTime();
  for (let t = new Date(`${from}T00:00:00.000Z`).getTime(); t <= end; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** The first and last date of a "YYYY-MM" month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return { from: `${month}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

export function monthSummary(cal: SchoolCalendar, month: string, audience: Audience) {
  const { from, to } = monthRange(month);
  const days = eachDate(from, to).map((date) => ({ date, status: dayStatus(cal, date, audience) }));
  const weeklyOffs = days.filter((d) => d.status.closed && d.status.reportAs === "weeklyOff").length;
  const holidays = days.filter((d) => d.status.closed && d.status.reportAs === "holiday").length;
  return { days, total: days.length, weeklyOffs, holidays, working: days.length - weeklyOffs - holidays };
}

/** How reports name a date: "Working day", "Weekly off" or "Holiday: Christmas". */
export function dayLabel(cal: SchoolCalendar, date: string, audience: Audience): string {
  const s = dayStatus(cal, date, audience);
  return !s.closed ? "Working day" : s.reportAs === "weeklyOff" ? "Weekly off" : `Holiday: ${s.name}`;
}

// ----------------------------------------------------------------------- Text

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const parts = (date: string) => date.split("-").map(Number) as [number, number, number];

/** "Friday, 25 December 2026" */
export function longDate(date: string): string {
  const [y, m, d] = parts(date);
  return `${WEEKDAY_NAMES[new Date(`${date}T00:00:00.000Z`).getUTCDay()]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

/** "25 Dec 2026" */
export function shortDate(date: string): string {
  const [y, m, d] = parts(date);
  return `${d} ${MONTHS[m - 1]!.slice(0, 3)} ${y}`;
}

/** "25 Dec 2026", "12–16 Jan 2027" or "28 Dec 2026 – 2 Jan 2027" */
export function dateRangeText(from: string, to: string): string {
  if (from === to) return shortDate(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${parts(from)[2]}–${shortDate(to)}` : `${shortDate(from)} – ${shortDate(to)}`;
}

/** "December 2026" from "2026-12" */
export function monthText(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
}

const byGrade = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** "Class 6–8" when whole grades are picked, "Class 6-A, 7-B" for single sections. */
export function classListText(classIds: string[], classes: ClassRef[]): string {
  const picked = classes.filter((c) => classIds.includes(c.id));
  if (picked.length === 0) return "Selected classes";
  const grades = [...new Set(picked.map((c) => c.grade))].sort(byGrade);
  const whole = grades.filter((g) => {
    const years = new Set(picked.filter((c) => c.grade === g).map((c) => c.yearId));
    return classes.filter((c) => c.grade === g && years.has(c.yearId)).every((c) => classIds.includes(c.id));
  });
  const names: string[] = [];
  for (let i = 0; i < grades.length; i++) {
    const g = grades[i]!;
    if (!whole.includes(g)) {
      names.push(...[...new Set(picked.filter((c) => c.grade === g).map((c) => `${g}-${c.section}`))].sort(byGrade));
      continue;
    }
    let j = i;
    while (whole.includes(grades[j + 1] ?? "") && /^\d+$/.test(grades[j]!) && Number(grades[j + 1]) === Number(grades[j]) + 1) j++;
    if (j - i >= 2) {
      names.push(`${g}–${grades[j]}`);
      i = j;
    } else names.push(g);
  }
  return `Class ${names.join(", ")}`;
}

export function appliesToText(h: Pick<HolidayEntry, "appliesTo" | "classIds">, classes: ClassRef[]): string {
  if (h.appliesTo === "ENTIRE_SCHOOL") return "Entire School";
  if (h.appliesTo === "STUDENTS") return "Students Only";
  if (h.appliesTo === "STAFF") return "Staff Only";
  return classListText(h.classIds, classes);
}

// ----------------------------------------------------------------- Validation

export type HolidayInput = {
  id: string | null;
  name: string;
  type: string;
  from: string;
  to: string;
  dayType: HolidayDayType;
  appliesTo: HolidayAppliesTo;
  classIds: string[];
  academicYearId: string | null;
  nonWorkingDay: boolean;
  description: string;
};

export type HolidayFieldErrors = Partial<Record<"name" | "type" | "from" | "to" | "classIds" | "description", string>>;

/** A half day, or a Special Working Day, is always a working day. */
export const forcesWorkingDay = (h: Pick<HolidayInput, "type" | "dayType">) => h.dayType === "HALF_DAY" || h.type === SPECIAL_WORKING_DAY;

const MAX_DAYS = 366;

export function validateHoliday(input: HolidayInput): HolidayFieldErrors {
  const e: HolidayFieldErrors = {};
  if (!input.name.trim()) e.name = "Enter the holiday name.";
  else if (input.name.trim().length > 100) e.name = "Keep the holiday name under 100 characters.";
  if (!input.type) e.type = "Select the holiday type.";
  else if (!(HOLIDAY_TYPES as readonly string[]).includes(input.type)) e.type = "Select a holiday type from the list.";
  if (!parseDateOnly(input.from)) e.from = "Select the start date.";
  if (!parseDateOnly(input.to)) e.to = "Select the end date.";
  if (!e.from && !e.to) {
    if (input.to < input.from) e.to = "The end date must be on or after the start date.";
    else if (eachDate(input.from, input.to).length > MAX_DAYS) e.to = "A holiday can't be longer than one year.";
  }
  if (input.appliesTo === "CLASSES" && input.classIds.length === 0) e.classIds = "Select at least one class.";
  if (input.description.length > 500) e.description = "Keep the description under 500 characters.";
  return e;
}

// --------------------------------------------- Attendance saved before a change

export type SavedMarks = { date: string; classId: string | null; group: "students" | "staff"; status: AttendanceStatus; count: number };

export type ReviewRow = { label: string; present: number; absent: number; half: number; notCounted: number; total: number };

/**
 * What a calendar change does to attendance that is already saved. Returns
 * null when no saved record stops counting, so there is nothing to review.
 * `onlyChanged` leaves out records the change makes no difference to (used
 * for weekly offs, which touch the whole calendar).
 */
export function reviewSavedAttendance(before: SchoolCalendar, after: SchoolCalendar, saved: SavedMarks[], classes: ClassRef[], onlyChanged = false): { rows: ReviewRow[]; newlyClosed: number } | null {
  const rows = new Map<string, ReviewRow>();
  let newlyClosed = 0;
  for (const s of saved) {
    const audience: Audience = s.group === "staff" ? { group: "staff" } : { group: "students", classId: s.classId };
    const closedAfter = dayStatus(after, s.date, audience).closed;
    const stopsCounting = closedAfter && !dayStatus(before, s.date, audience).closed;
    if (onlyChanged && !stopsCounting) continue;
    const key = s.group === "staff" ? "staff" : (s.classId ?? "none");
    const c = classes.find((x) => x.id === s.classId);
    const row = rows.get(key) ?? { label: s.group === "staff" ? "Staff" : c ? `Class ${c.grade}-${c.section}` : "Other students", present: 0, absent: 0, half: 0, notCounted: 0, total: 0 };
    row[s.status === "PRESENT" ? "present" : s.status === "ABSENT" ? "absent" : "half"] += s.count;
    row.total += s.count;
    if (closedAfter) row.notCounted += s.count;
    if (stopsCounting) newlyClosed += s.count;
    rows.set(key, row);
  }
  if (newlyClosed === 0) return null;
  return { newlyClosed, rows: [...rows.values()].sort((a, b) => (a.label === "Staff" ? 1 : b.label === "Staff" ? -1 : byGrade(a.label, b.label))) };
}
