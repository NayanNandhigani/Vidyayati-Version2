import type { ScopedDb } from "@/lib/tenant-db";
import type { SchoolCalendar } from "@/lib/holidays";
import { dayStatus } from "@/lib/holidays";
import { classAveragePercent, subjectAveragePercent, type MarkCell } from "@/lib/exam-rules";
import { dateOnlyString, todayIST, todayISTDate } from "@/lib/ist";
import { AttendanceByClassChart, CashFlowChart, ResultsByClassChart } from "./DashboardCharts";
import { NotesPanel, RemindersPanel } from "./DashboardWidgets";

/** Reminders, notes and the school-wide charts, below the School Admin's daily list. School Admin only: it shows money and the whole school. */
export default async function SchoolOverview({ sdb, calendar }: { sdb: ScopedDb; calendar: SchoolCalendar }) {
  // Date-only columns are stored as UTC midnight of the calendar date, so
  // they're compared with the IST calendar date.
  const now = new Date();
  const today = todayISTDate(now);
  const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
  const weekAgo = addDays(today, -7);
  const [curY, curM] = todayIST(now).split("-").map(Number) as [number, number];
  const monthStart = new Date(Date.UTC(curY, curM - 1, 1));
  const yearStart = new Date(Date.UTC(curY, 0, 1));

  const [classes, reminderRows, noteRows] = await Promise.all([
    sdb.class.findMany({ orderBy: [{ grade: "asc" }, { section: "asc" }] }),
    sdb.dashboardReminder.findMany({ orderBy: [{ remindAt: "asc" }, { createdAt: "desc" }] }),
    sdb.dashboardNote.findMany({ orderBy: { createdAt: "desc" } }),
  ]);
  const reminders = reminderRows.map((r) => ({ id: r.id, title: r.title, content: r.content, remindAt: r.remindAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString() }));
  const notes = noteRows.map((n) => ({ id: n.id, content: n.content, createdAt: n.createdAt.toISOString() }));

  // --- Attendance by class — days present, for day / week / month ---
  const earliestAttendanceWindow = weekAgo < monthStart ? weekAgo : monthStart;
  const attendanceRecords = await sdb.attendance.findMany({
    where: { status: "PRESENT", date: { gte: earliestAttendanceWindow } },
    select: { date: true, classId: true, student: { select: { classId: true } } },
  }).then((rows) => rows.filter((a) => !dayStatus(calendar, dateOnlyString(a.date), { group: "students", classId: a.classId ?? a.student.classId }).closed));
  function classCounts(from: Date, to: Date) {
    return classes.map((c) => ({
      label: `${c.grade}-${c.section}`,
      count: attendanceRecords.filter((a) => a.student.classId === c.id && a.date >= from && a.date <= to).length,
    }));
  }
  const attendanceByClass = {
    day: classCounts(today, today),
    week: classCounts(weekAgo, today),
    month: classCounts(monthStart, today),
  };

  // --- Exam results by class, filterable by subject ---
  // Same rules as report cards (lib/exam-rules.ts): "All subjects" is the
  // mean percentage of complete results (StudentResult) per class; a single
  // subject's average uses the marks actually entered for it — absent and
  // not-entered marks are left out, never counted as zero.
  const examsThisYear = await sdb.exam.findMany({
    where: { startDate: { gte: yearStart }, endDate: { lt: now }, approvalStatus: "APPROVED" },
    include: { class: true, examSubjects: { include: { subject: true, marks: true } }, results: { select: { percentage: true } } },
  });
  const completePctByClass = new Map<string, number[]>();
  const cellsByClassSubject = new Map<string, Map<string, { maxMarks: number; cells: MarkCell[] }[]>>();
  const subjectNamesSet = new Set<string>();
  for (const ex of examsThisYear) {
    completePctByClass.set(ex.classId, [...(completePctByClass.get(ex.classId) ?? []), ...ex.results.map((r) => Number(r.percentage))]);
    for (const es of ex.examSubjects) {
      subjectNamesSet.add(es.subject.name);
      const bySubject = cellsByClassSubject.get(ex.classId) ?? new Map();
      bySubject.set(es.subject.name, [...(bySubject.get(es.subject.name) ?? []), { maxMarks: es.maxMarks, cells: es.marks.map((m) => ({ obtained: m.marksObtained !== null ? Number(m.marksObtained) : null, absent: m.isAbsent })) }]);
      cellsByClassSubject.set(ex.classId, bySubject);
    }
  }
  const subjectNames = Array.from(subjectNamesSet).sort();
  const round = (v: number | null) => (v === null ? null : Math.round(v));
  function subjectPct(classId: string, subject: string): number | null {
    const groups = cellsByClassSubject.get(classId)?.get(subject) ?? [];
    const pcts = groups.map((g) => subjectAveragePercent(g.maxMarks, g.cells)).filter((p): p is number => p !== null);
    return round(classAveragePercent(pcts));
  }
  const resultsByClassData: Record<string, { label: string; pct: number | null }[]> = {
    "All subjects": classes.map((c) => ({ label: `${c.grade}-${c.section}`, pct: round(classAveragePercent(completePctByClass.get(c.id) ?? [])) })),
  };
  for (const subj of subjectNames) {
    resultsByClassData[subj] = classes.map((c) => ({ label: `${c.grade}-${c.section}`, pct: subjectPct(c.id, subj) }));
  }

  // --- Accounts money flow, bucketed for day / week / month / year ---
  const fiveYearsAgo = new Date(Date.UTC(curY - 4, 0, 1));
  const allTxns = await sdb.accountsTransaction.findMany({ where: { date: { gte: fiveYearsAgo }, approvalStatus: { not: "PENDING" } } });
  function sumFlow(txns: typeof allTxns) {
    return {
      income: txns.filter((t) => t.type === "INCOME").reduce((s, t) => s + Number(t.amount), 0),
      expense: txns.filter((t) => t.type === "EXPENSE").reduce((s, t) => s + Number(t.amount), 0),
    };
  }
  const label = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
  const dayBuckets = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(today, -(13 - i));
    const next = addDays(d, 1);
    return { label: label(d, { day: "2-digit", month: "short" }), ...sumFlow(allTxns.filter((t) => t.date >= d && t.date < next)) };
  });
  const weekBuckets = Array.from({ length: 8 }, (_, i) => {
    const end = addDays(today, 1 - (7 - i) * 7);
    const start = addDays(end, -7);
    return { label: `Wk of ${label(start, { day: "2-digit", month: "short" })}`, ...sumFlow(allTxns.filter((t) => t.date >= start && t.date < end)) };
  });
  const monthBuckets = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(curY, curM - 1 - 11 + i, 1));
    const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    return { label: label(d, { month: "short" }), ...sumFlow(allTxns.filter((t) => t.date >= d && t.date < next)) };
  });
  const yearBuckets = Array.from({ length: 5 }, (_, i) => {
    const y = curY - 4 + i;
    const start = new Date(Date.UTC(y, 0, 1));
    const end = new Date(Date.UTC(y + 1, 0, 1));
    return { label: String(y), ...sumFlow(allTxns.filter((t) => t.date >= start && t.date < end)) };
  });
  const cashFlow = { day: dayBuckets, week: weekBuckets, month: monthBuckets, year: yearBuckets };

  return (
    <div className="m-1col m-rows-auto" style={{ display: "grid", gridTemplateColumns: "0.34fr 0.66fr", gridAutoRows: "minmax(320px, auto)", gap: 16 }}>
      <RemindersPanel reminders={reminders} />
      <AttendanceByClassChart data={attendanceByClass} />
      <NotesPanel notes={notes} />
      <ResultsByClassChart subjects={subjectNames} data={resultsByClassData} />
      <div style={{ gridColumn: "1 / -1" }}>
        <CashFlowChart data={cashFlow} />
      </div>
    </div>
  );
}
