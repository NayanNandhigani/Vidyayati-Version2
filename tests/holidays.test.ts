import { describe, expect, it } from "vitest";
import { attendancePercent, formatAttendancePercent } from "@/lib/attendance";
import {
  DEFAULT_WEEKLY_OFFS, SPECIAL_WORKING_DAY, appliesToText, calendarDay, countWorkingDays, dateRangeText, dayLabel, dayStatus, eachDate, longDate, monthSummary, openDayNote, parseWeeklyOffs,
  reviewSavedAttendance, validateHoliday, weeklyOffsFromOptions, weeklyOptionsFrom,
  type Audience, type HolidayEntry, type HolidayInput, type SchoolCalendar,
} from "@/lib/holidays";

let n = 0;
const h = (name: string, from: string, x: Partial<HolidayEntry> = {}): HolidayEntry => ({
  id: `h${++n}`, name, type: "Public Holiday", from, to: x.to ?? from, dayType: "FULL_DAY", appliesTo: "ENTIRE_SCHOOL", classIds: [], academicYearId: null, nonWorkingDay: true, description: "", cancelled: false, ...x,
});
const cal = (holidays: HolidayEntry[], weeklyOffs = DEFAULT_WEEKLY_OFFS): SchoolCalendar => ({ holidays, weeklyOffs });
const staff: Audience = { group: "staff" };
const cls = (classId: string): Audience => ({ group: "students", classId });
const classes = [
  { id: "5a", grade: "5", section: "A" }, { id: "6a", grade: "6", section: "A" }, { id: "6b", grade: "6", section: "B" },
  { id: "7a", grade: "7", section: "A" }, { id: "8a", grade: "8", section: "A" }, { id: "10a", grade: "10", section: "A" },
];

describe("attendance percentage (Nayan's example)", () => {
  it("30 days, 4 Sundays, 3 holidays: 23 working days, 21 present = 91.30%", () => {
    const c = cal([h("A", "2026-09-04"), h("B", "2026-09-14"), h("C", "2026-09-21")]);
    const m = monthSummary(c, "2026-09", cls("6a"));
    expect([m.total, m.weeklyOffs, m.holidays, m.working]).toEqual([30, 4, 3, 23]);
    // Marked on all 30 days, absent on two working days: closed dates must drop out.
    const rows = eachDate("2026-09-01", "2026-09-30").map((date) => ({ date, status: ["2026-09-08", "2026-09-23"].includes(date) ? ("ABSENT" as const) : ("PRESENT" as const), audience: cls("6a") }));
    const counts = countWorkingDays(c, rows);
    expect(counts).toEqual({ PRESENT: 21, ABSENT: 2, HALF_DAY: 0 });
    expect(formatAttendancePercent(attendancePercent(counts)!)).toBe("91.30%");
  });
  it("is null with no working day marked", () => expect(attendancePercent({ PRESENT: 0, ABSENT: 0, HALF_DAY: 0 })).toBeNull());
});

describe("dayStatus", () => {
  it("closes an entire-school holiday for everyone", () => {
    const c = cal([h("Christmas", "2026-12-25")]);
    expect(dayStatus(c, "2026-12-25", cls("6a"))).toMatchObject({ closed: true, reportAs: "holiday", name: "Christmas" });
    expect(dayStatus(c, "2026-12-25", staff).closed).toBe(true);
    expect(dayStatus(c, "2026-12-24", staff).closed).toBe(false);
    expect(dayLabel(c, "2026-12-25", staff)).toBe("Holiday: Christmas");
  });
  it("keeps staff attendance open on a students-only holiday, and the reverse", () => {
    const c = cal([h("Training", "2027-01-20", { appliesTo: "STUDENTS" }), h("Staff day", "2027-01-21", { appliesTo: "STAFF" })]);
    expect(dayStatus(c, "2027-01-20", staff).closed).toBe(false);
    expect(openDayNote(c, "2027-01-20", staff)?.name).toBe("Training");
    expect(dayStatus(c, "2027-01-20", cls("6a")).closed).toBe(true);
    expect(dayStatus(c, "2027-01-21", staff).closed).toBe(true);
    expect(dayStatus(c, "2027-01-21", cls("6a")).closed).toBe(false);
  });
  it("closes only the selected class", () => {
    const c = cal([h("Trip", "2027-02-12", { appliesTo: "CLASSES", classIds: ["6a"] })]);
    expect([cls("6a"), cls("6b"), cls("7a"), staff, { group: "students", classId: null } as Audience].map((a) => dayStatus(c, "2027-02-12", a).closed)).toEqual([true, false, false, false, false]);
  });
  it("covers the full range of a vacation, counting its Sunday as a weekly off", () => {
    const c = cal([h("Break", "2027-01-12", { to: "2027-01-18" })]);
    expect(eachDate("2027-01-11", "2027-01-19").map((d) => dayStatus(c, d, staff).closed)).toEqual([false, true, true, true, true, true, true, true, false]);
    expect(dayStatus(c, "2027-01-17", staff)).toMatchObject({ reportAs: "weeklyOff", name: "Break" });
  });
  it("lets a special working day override a weekly off and a holiday", () => {
    const offs = weeklyOffsFromOptions({ sunday: true, secondSaturday: true, fourthSaturday: true });
    const c = cal([h("Sat", "2027-01-09", { type: SPECIAL_WORKING_DAY, nonWorkingDay: false }), h("Break", "2027-01-12", { to: "2027-01-16" }), h("Reopened", "2027-01-13", { type: SPECIAL_WORKING_DAY, nonWorkingDay: false })], offs);
    expect(dayStatus(c, "2027-01-09", staff).closed).toBe(false);
    expect(dayStatus(c, "2027-01-23", staff).closed).toBe(true);
    expect(dayStatus(c, "2027-01-13", staff).closed).toBe(false);
    expect(dayStatus(c, "2027-01-14", staff).closed).toBe(true);
  });
  it("stays open on half days and events, and after a holiday is cancelled", () => {
    const c = cal([h("Half", "2026-12-31", { dayType: "HALF_DAY", nonWorkingDay: false }), h("Sports", "2027-01-25", { type: "Special Event", nonWorkingDay: false }), h("Off", "2027-01-26", { cancelled: true })]);
    for (const d of ["2026-12-31", "2027-01-25", "2027-01-26"]) expect(dayStatus(c, d, staff).closed).toBe(false);
    expect(openDayNote(c, "2026-12-31", staff)?.name).toBe("Half");
  });
});

describe("calendar colours", () => {
  const c = cal([h("Hol", "2026-12-25"), h("Half", "2026-12-31", { dayType: "HALF_DAY", nonWorkingDay: false }), h("Sports", "2027-01-25", { type: "Special Event", nonWorkingDay: false }), h("8 works", "2026-12-25", { type: SPECIAL_WORKING_DAY, nonWorkingDay: false, appliesTo: "CLASSES", classIds: ["8a"] })]);
  it("one kind per date", () => expect(["2026-12-24", "2026-12-25", "2026-12-31", "2026-12-27", "2027-01-25"].map((d) => calendarDay(c, d).kind)).toEqual(["work", "holiday", "half", "off", "event"]));
});

describe("weekly offs", () => {
  it("defaults to Sundays, keeps an empty choice, drops junk", () => {
    expect(parseWeeklyOffs(null)).toEqual(DEFAULT_WEEKLY_OFFS);
    expect(parseWeeklyOffs([])).toEqual([]);
    expect(parseWeeklyOffs(["6-2", "6-2", "9-1", 4])).toEqual(["6-2"]);
  });
  it("round-trips the tick boxes and spots a custom schedule", () => {
    const o = { sunday: true, secondSaturday: true, fourthSaturday: false };
    expect(weeklyOptionsFrom(weeklyOffsFromOptions(o))).toEqual(o);
    expect(weeklyOptionsFrom(["0-1"])).toBeNull();
    expect(weeklyOptionsFrom([...DEFAULT_WEEKLY_OFFS, "3-1"])).toBeNull();
  });
});

describe("text", () => {
  it("dates", () => {
    expect(longDate("2026-12-25")).toBe("Friday, 25 December 2026");
    expect([dateRangeText("2026-12-25", "2026-12-25"), dateRangeText("2027-01-12", "2027-01-16"), dateRangeText("2026-12-28", "2027-01-02")]).toEqual(["25 Dec 2026", "12–16 Jan 2027", "28 Dec 2026 – 2 Jan 2027"]);
  });
  it("applies to", () => {
    const t = (classIds: string[]) => appliesToText({ appliesTo: "CLASSES", classIds }, classes);
    expect([t(["6a", "6b", "7a", "8a"]), t(["6a"]), t(["6a", "6b", "10a"]), t(["gone"])]).toEqual(["Class 6–8", "Class 6-A", "Class 6, 10", "Selected classes"]);
    expect(appliesToText({ appliesTo: "STUDENTS", classIds: [] }, classes)).toBe("Students Only");
  });
});

describe("validateHoliday", () => {
  const ok: HolidayInput = { id: null, name: "Diwali", type: "Public Holiday", from: "2026-11-08", to: "2026-11-08", dayType: "FULL_DAY", appliesTo: "ENTIRE_SCHOOL", classIds: [], academicYearId: null, nonWorkingDay: true, description: "" };
  it("accepts a good holiday and names each problem", () => {
    expect(validateHoliday(ok)).toEqual({});
    expect(validateHoliday({ ...ok, name: " ", type: "", from: "", to: "" })).toEqual({ name: "Enter the holiday name.", type: "Select the holiday type.", from: "Select the start date.", to: "Select the end date." });
    expect(validateHoliday({ ...ok, to: "2026-11-07" }).to).toBe("The end date must be on or after the start date.");
    expect(validateHoliday({ ...ok, appliesTo: "CLASSES" }).classIds).toBe("Select at least one class.");
  });
});

describe("reviewSavedAttendance", () => {
  const saved = [
    { date: "2026-12-18", classId: "6a", group: "students" as const, status: "PRESENT" as const, count: 5 },
    { date: "2026-12-18", classId: "6a", group: "students" as const, status: "ABSENT" as const, count: 1 },
    { date: "2026-12-18", classId: null, group: "staff" as const, status: "PRESENT" as const, count: 9 },
  ];
  it("flags records a late holiday stops counting, and only those", () => {
    const r = reviewSavedAttendance(cal([]), cal([h("Rain", "2026-12-18", { appliesTo: "STUDENTS" })]), saved, classes)!;
    expect(r.newlyClosed).toBe(6);
    expect(r.rows).toEqual([{ label: "Class 6-A", present: 5, absent: 1, half: 0, notCounted: 6, total: 6 }, { label: "Staff", present: 9, absent: 0, half: 0, notCounted: 0, total: 9 }]);
  });
  it("lists only the records a weekly-off change affects", () => {
    const sat = { ...saved[0]!, date: "2026-12-12" };
    const r = reviewSavedAttendance(cal([]), cal([], [...DEFAULT_WEEKLY_OFFS, "6-2"]), [...saved, sat, { ...sat, date: "2026-12-13" }], classes, true)!;
    expect(r.rows).toEqual([{ label: "Class 6-A", present: 5, absent: 0, half: 0, notCounted: 5, total: 5 }]);
  });
  it("needs no review when nothing changes for saved records", () => {
    const c = cal([h("Rain", "2026-12-18")]);
    expect(reviewSavedAttendance(c, c, saved, classes)).toBeNull();
    expect(reviewSavedAttendance(cal([]), cal([h("Class 7", "2026-12-18", { appliesTo: "CLASSES", classIds: ["7a"] })]), saved, classes)).toBeNull();
  });
});
