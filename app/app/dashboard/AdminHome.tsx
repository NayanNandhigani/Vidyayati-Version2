import { Suspense } from "react";
import { IconAward, IconBed, IconBriefcase, IconCalculator, IconCheckSquare, IconClipboard, IconMessage, IconReceipt, IconTruck } from "@/components/icons";
import { round2 } from "@/lib/fee-dues";
import { daysUntil, formatDate, formatINR } from "@/lib/format";
import { loadSchoolCalendar } from "@/lib/holiday-calendar";
import { dayStatus } from "@/lib/holidays";
import { nameList, plural, weekStartIST } from "@/lib/home";
import { greetingIST, todayIST, todayISTDate } from "@/lib/ist";
import { getSchoolDisabledModules } from "@/lib/permissions";
import { ACTIVE_STAFF_WHERE } from "@/lib/staff";
import { getScopedDb } from "@/lib/tenant-db";
import { HomeTitle, StatLink, TodoCard, type Todo } from "./HomeParts";
import SchoolOverview from "./SchoolOverview";
import styles from "./home.module.css";
import type { HomeUser } from "./page";

const DAY = 86_400_000;

export default async function AdminHome({ user }: { user: HomeUser }) {
  const sdb = await getScopedDb();
  // "Today" is India's. Date-only columns are UTC midnight of the calendar
  // date; payment times are compared with the start of the day in India.
  const todayStr = todayIST();
  const today = todayISTDate();
  const dayStart = new Date(`${todayStr}T00:00:00+05:30`);
  const in30Days = new Date(today.getTime() + 30 * DAY);

  const [
    disabled,
    calendar,
    classes,
    studentsByClass,
    attendance,
    staffTotal,
    staffPresent,
    staffOnLeave,
    feesToday,
    newEnquiries,
    followUps,
    overdueTerms,
    noticesPending,
    admissionsPending,
    studentLeavePending,
    staffLeavePending,
    accountsPending,
    outingsPending,
    vehiclesExpiring,
    nextExam,
  ] = await Promise.all([
    getSchoolDisabledModules(user.schoolId),
    loadSchoolCalendar(sdb, user.schoolId),
    sdb.class.findMany({ where: { year: { isCurrent: true } }, orderBy: [{ grade: "asc" }, { section: "asc" }] }),
    sdb.student.groupBy({ by: ["classId"], where: { status: "ACTIVE" }, _count: true }),
    sdb.attendance.findMany({ where: { date: today }, select: { status: true, classId: true, student: { select: { classId: true } } } }),
    sdb.staffProfile.count({ where: ACTIVE_STAFF_WHERE }),
    sdb.staffAttendance.count({ where: { date: today, status: "PRESENT", staff: ACTIVE_STAFF_WHERE } }),
    sdb.staffLeaveRequest.findMany({ where: { status: "APPROVED", dateFrom: { lte: today }, dateTo: { gte: today }, staff: ACTIVE_STAFF_WHERE }, select: { staffId: true }, distinct: ["staffId"] }),
    sdb.feePayment.aggregate({ _sum: { amount: true }, where: { paidOn: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY) } } }),
    sdb.admissionEnquiry.count({ where: { createdAt: { gte: weekStartIST() } } }),
    sdb.admissionEnquiry.findMany({ where: { stage: { not: "ADMITTED" }, approvalStatus: "NONE", followUpDate: { lte: today } }, select: { followUpDate: true } }),
    sdb.feeInstalment.findMany({
      where: { feeStructure: { dueDate: { lt: today } } },
      select: { studentId: true, amount: true, discountAmount: true, feeStructure: { select: { dueDate: true } }, payments: { select: { amount: true } } },
    }),
    sdb.announcement.count({ where: { approvalStatus: "PENDING" } }),
    sdb.admissionEnquiry.count({ where: { approvalStatus: "PENDING" } }),
    sdb.studentLeaveRequest.count({ where: { stage: { in: ["PENDING", "CLASS_TEACHER_APPROVED"] } } }),
    sdb.staffLeaveRequest.count({ where: { status: "PENDING" } }),
    sdb.accountsTransaction.count({ where: { approvalStatus: "PENDING" } }),
    sdb.hostelOutingRequest.count({ where: { status: "PENDING" } }),
    sdb.transportVehicle.count({
      where: {
        isActive: true,
        OR: [{ insuranceExpiry: { lte: in30Days } }, { fitnessExpiry: { lte: in30Days } }, { pollutionCertExpiry: { lte: in30Days } }, { driverLicenseExpiry: { lte: in30Days } }],
      },
    }),
    sdb.exam.findFirst({ where: { startDate: { gte: today } }, orderBy: { startDate: "asc" } }),
  ]);

  const on = (module: string) => !disabled.includes(module);

  // Classes on holiday today are left out of every count.
  const strength = new Map(studentsByClass.map((g) => [g.classId, g._count]));
  const status = new Map(classes.map((c) => [c.id, dayStatus(calendar, todayStr, { group: "students", classId: c.id })]));
  const openClasses = classes.filter((c) => !status.get(c.id)!.closed && (strength.get(c.id) ?? 0) > 0);
  const openIds = new Set(openClasses.map((c) => c.id));
  const marks = attendance.map((a) => ({ status: a.status, classId: a.classId ?? a.student.classId })).filter((a) => openIds.has(a.classId));
  const markedIds = new Set(marks.map((m) => m.classId));
  const unmarked = openClasses.filter((c) => !markedIds.has(c.id));
  const expected = openClasses.reduce((n, c) => n + (strength.get(c.id) ?? 0), 0);
  const firstStatus = classes[0] && status.get(classes[0].id);
  const schoolClosed = firstStatus?.closed && classes.every((c) => status.get(c.id)!.closed) ? firstStatus.name : null;
  const staffDay = dayStatus(calendar, todayStr, { group: "staff" });

  const owing = overdueTerms.filter((t) => round2(Number(t.amount) - Number(t.discountAmount) - t.payments.reduce((s, p) => s + Number(p.amount), 0)) > 0);
  const owingStudents = new Set(owing.map((t) => t.studentId)).size;
  const oldest = owing.length ? Math.max(...owing.map((t) => -daysUntil(t.feeStructure.dueDate))) : 0;
  const lateFollowUps = followUps.filter((f) => f.followUpDate! < today).length;

  const todos: (Todo & { module: string; count: number })[] = [
    { module: "Attendance", count: unmarked.length, icon: IconCheckSquare, title: `${plural(unmarked.length, "class has", "classes have")} not marked attendance`, note: nameList(unmarked.map((c) => `${c.grade}-${c.section}`)), action: "Open attendance", href: `/app/attendance?classId=${unmarked[0]?.id ?? ""}` },
    { module: "Admissions", count: followUps.length, icon: IconClipboard, title: `${plural(followUps.length, "admission follow-up is", "admission follow-ups are")} due`, note: lateFollowUps ? `${lateFollowUps} from before today` : "Due today", action: "See admissions", href: "/app/admissions" },
    { module: "Fees", count: owingStudents, icon: IconReceipt, title: `${plural(owingStudents, "student has", "students have")} overdue fees`, note: `Oldest is ${plural(oldest, "day")} late`, action: "See dues", href: "/app/fees" },
    { module: "Communication", count: noticesPending, icon: IconMessage, title: `${plural(noticesPending, "notice is", "notices are")} waiting for your approval`, action: "Review", href: "/app/communication" },
    { module: "Admissions", count: admissionsPending, icon: IconClipboard, title: `${plural(admissionsPending, "admission is", "admissions are")} waiting for your approval`, action: "Review", href: "/app/admissions" },
    { module: "Attendance", count: studentLeavePending, icon: IconAward, title: `${plural(studentLeavePending, "student leave request is", "student leave requests are")} waiting`, action: "Review", href: "/app/attendance" },
    { module: "Employees", count: staffLeavePending, icon: IconBriefcase, title: `${plural(staffLeavePending, "staff leave request is", "staff leave requests are")} waiting`, action: "Review", href: "/app/employees" },
    { module: "Accounts", count: accountsPending, icon: IconCalculator, title: `${plural(accountsPending, "transaction is", "transactions are")} waiting for approval`, action: "Review", href: "/app/accounts" },
    { module: "Hostel", count: outingsPending, icon: IconBed, title: `${plural(outingsPending, "hostel outing request is", "hostel outing requests are")} waiting`, action: "Review", href: "/app/hostel" },
    { module: "Transport", count: vehiclesExpiring, icon: IconTruck, title: `${plural(vehiclesExpiring, "vehicle has", "vehicles have")} papers expired or expiring in 30 days`, action: "See vehicles", href: "/app/transport" },
  ];

  return (
    <div className={styles.page}>
      <HomeTitle title={`${greetingIST()}, ${user.name.split(" ")[0]}`}>{formatDate(new Date())}</HomeTitle>

      <TodoCard title="To do today" items={todos.filter((t) => t.count > 0 && on(t.module))} empty="Nothing is waiting for you right now." />

      <div className={styles.stats}>
        {on("Attendance") && (
          <StatLink
            label="Students present"
            value={schoolClosed ?? `${marks.filter((m) => m.status === "PRESENT").length} of ${expected}`}
            note={schoolClosed ? "No attendance today" : unmarked.length ? `${plural(unmarked.length, "class", "classes")} still to mark` : expected ? "All classes marked" : "No students yet"}
            href="/app/attendance"
          />
        )}
        {on("Attendance") && (
          <StatLink label="Staff present" value={staffDay.closed ? staffDay.name : `${staffPresent} of ${staffTotal}`} note={staffDay.closed ? "No attendance today" : `${staffOnLeave.length} on leave`} href="/app/attendance?view=staff" />
        )}
        {on("Fees") && <StatLink label="Fees collected today" value={formatINR(Number(feesToday._sum.amount ?? 0))} note="Only the admin sees this" href="/app/fees" />}
        {on("Admissions") && <StatLink label="New enquiries" value={newEnquiries} note="This week" href="/app/admissions" />}
        {on("Exams") && nextExam && <StatLink label="Next exam" value={daysUntil(nextExam.startDate) === 0 ? "Today" : `In ${plural(daysUntil(nextExam.startDate), "day")}`} note={nextExam.name} href="/app/exams" />}
      </div>

      <Suspense fallback={<div className="skeleton-block" style={{ height: 320, borderRadius: 12 }} />}>
        <SchoolOverview sdb={sdb} calendar={calendar} />
      </Suspense>
    </div>
  );
}
