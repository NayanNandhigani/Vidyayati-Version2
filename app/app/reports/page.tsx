import Link from "next/link";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { hasFeature } from "@/lib/feature-flags";
import { formatINR } from "@/lib/format";
import { attendancePercent, formatAttendancePercent } from "@/lib/attendance";
import { loadSchoolCalendar } from "@/lib/holiday-calendar";
import { countWorkingDays } from "@/lib/holidays";
import { dateOnlyString, todayISTDate } from "@/lib/ist";
import { buildDues, totalDues } from "@/lib/fee-dues";
import { loadFineRule } from "@/lib/fee-sync";
import ReportBuilderPanel from "./ReportBuilderPanel";
import { classAveragePercent } from "@/lib/exam-rules";

export default async function ReportsPage() {
  await requireModuleAccess("Reports", "VIEW");
  const session = await auth();
  const sdb = await getScopedDb();
  const showBuilder = await hasFeature(session!.user.schoolId, "reports.customBuilder");
  const classesForBuilder = showBuilder ? await sdb.class.findMany({ orderBy: [{ grade: "asc" }, { section: "asc" }] }) : [];

  const now = new Date();
  const eightWeeksAgo = new Date(now);
  eightWeeksAgo.setDate(eightWeeksAgo.getDate() - 56);

  const [attendance, exams, staffAttendance, routes, enquiries, schoolForAttendance, calendar] = await Promise.all([
    sdb.attendance.findMany({ where: { date: { gte: eightWeeksAgo } }, select: { date: true, status: true, classId: true, student: { select: { classId: true } } } }),
    sdb.exam.findMany({ include: { examSubjects: { include: { marks: true } } }, orderBy: { startDate: "desc" }, take: 5 }),
    sdb.staffAttendance.findMany({ where: { date: { gte: eightWeeksAgo } }, select: { date: true, status: true } }),
    sdb.transportRoute.findMany({ include: { assignments: true, vehicle: true } }),
    sdb.admissionEnquiry.findMany({ select: { stage: true, createdAt: true } }),
    sdb.school.findUnique({ where: { id: session!.user.schoolId! }, select: { halfDayAttendanceWeight: true } }),
    loadSchoolCalendar(sdb, session!.user.schoolId!),
  ]);
  const halfDayWeight = schoolForAttendance ? Number(schoolForAttendance.halfDayAttendanceWeight) : 0.5;

  // Billed = terms and added fees after discounts, plus late fines, the same
  // lines the Fees page totals.
  const [feeInstalments, addedFees, feePayments, fineRule] = await Promise.all([
    sdb.feeInstalment.findMany({ include: { feeStructure: true, payments: true } }),
    sdb.feeAdjustment.findMany({ include: { payments: true } }),
    sdb.feePayment.findMany({ select: { amount: true, paidOn: true } }),
    loadFineRule(sdb, session!.user.schoolId!),
  ]);
  const billed = totalDues(buildDues(feeInstalments, addedFees, fineRule, todayISTDate())).total;
  const collected = feePayments.reduce((s, p) => s + Number(p.amount), 0);

  const overallAttendancePct = attendancePercent(countWorkingDays(calendar, attendance.map((a) => ({ date: dateOnlyString(a.date), status: a.status, audience: { group: "students", classId: a.classId ?? a.student.classId } }))), halfDayWeight) ?? 0;
  const feePct = billed ? Math.round((collected / billed) * 100) : 0;

  // Mean percentage of complete exam results — the same rule as report
  // cards and the dashboard (lib/exam-rules.ts); absent/not-entered marks
  // are never counted as zero.
  const completeResults = await sdb.studentResult.findMany({ where: { examId: { in: exams.map((e) => e.id) } }, select: { percentage: true } });
  const examAvgValue = classAveragePercent(completeResults.map((r) => Number(r.percentage)));
  const examAvg = examAvgValue === null ? null : Math.round(examAvgValue);

  const staffAttPct = attendancePercent(countWorkingDays(calendar, staffAttendance.map((a) => ({ date: dateOnlyString(a.date), status: a.status, audience: { group: "staff" } }))), halfDayWeight) ?? 0;

  const totalSeats = routes.reduce((s, r) => s + (r.vehicle?.capacity ?? 0), 0);
  const totalRiders = routes.reduce((s, r) => s + r.assignments.length, 0);
  const transportUtil = totalSeats ? Math.round((totalRiders / totalSeats) * 100) : 0;

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const enquiriesThisMonth = enquiries.filter((e) => e.createdAt >= monthStart).length;
  const admittedThisMonth = enquiries.filter((e) => e.createdAt >= monthStart && e.stage === "ADMITTED").length;
  const conversionPct = enquiriesThisMonth ? Math.round((admittedThisMonth / enquiriesThisMonth) * 100) : 0;

  const reportCards = [
    { key: "attendance", title: "Attendance Summary", desc: "Daily & monthly attendance by class", color: "var(--teal)", tint: "var(--teal-tint)", stat: formatAttendancePercent(overallAttendancePct), href: "/app/reports/attendance" },
    { key: "fees", title: "Fee Collection", desc: "Collections, dues & defaulter list", color: "var(--marigold-deep)", tint: "var(--marigold-tint)", stat: `${feePct}% · ${formatINR(collected)}`, href: "/app/reports/fees" },
    { key: "academic", title: "Academic Performance", desc: "Exam results & subject-wise trends", color: "var(--info)", tint: "var(--info-tint)", stat: examAvg === null ? "No complete results yet" : `${examAvg}% avg`, href: "/app/reports/academic" },
    { key: "admissions", title: "Admissions Funnel", desc: "Enquiry-to-admission conversion", color: "var(--good)", tint: "var(--good-tint)", stat: `${conversionPct}% conversion`, href: "/app/reports/admissions" },
    { key: "staff", title: "Staff Attendance", desc: "Teaching & non-teaching attendance log", color: "var(--warn)", tint: "var(--warn-tint)", stat: formatAttendancePercent(staffAttPct), href: "/app/reports/staff" },
    { key: "transport", title: "Transport Utilization", desc: "Route-wise ridership & seat occupancy", color: "var(--teal)", tint: "var(--teal-tint)", stat: `${transportUtil}%`, href: "/app/reports/transport" },
  ];

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, boxSizing: "border-box", ...(showBuilder ? { minHeight: "var(--page-h)", overflowY: "auto" } : { height: "var(--page-h)" }) }}>
      <div className="disp" style={{ fontSize: 21 }}>
        Reports &amp; analytics
      </div>

      <div className="m-2col" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gridTemplateRows: "repeat(2,1fr)", gap: 14, flex: 1, minHeight: 0 }}>
        {reportCards.map((r) => (
          <Link key={r.key} href={r.href} className="card" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", textDecoration: "none", color: "inherit" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 6 }}>
              <div style={{ width: 28, height: 28, borderRadius: 7, background: r.tint, flex: "none" }} />
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{r.title}</div>
            </div>
            <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 10 }}>{r.desc}</div>
            <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: r.color, marginTop: "auto" }}>
              {r.stat}
            </div>
            <div style={{ fontSize: 11, color: "var(--marigold-deep)", fontWeight: 600, marginTop: 6 }}>View details →</div>
          </Link>
        ))}
      </div>

      {showBuilder && (
        <div className="card" style={{ padding: 22 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>Custom report builder</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 16 }}>Pick an entity, filter it down, choose your columns, and export the result as CSV.</div>
          <ReportBuilderPanel classes={classesForBuilder.map((c) => ({ id: c.id, label: `${c.grade}-${c.section}` }))} />
        </div>
      )}
    </div>
  );
}
