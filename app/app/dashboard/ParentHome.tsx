import { attendancePercent, formatAttendancePercent } from "@/lib/attendance";
import { buildDues } from "@/lib/fee-dues";
import { studentName } from "@/lib/format";
import { loadSchoolCalendar } from "@/lib/holiday-calendar";
import { countWorkingDays, dayStatus } from "@/lib/holidays";
import { dueText, parentFeeSummary, plural } from "@/lib/home";
import { dateOnlyString, formatIST, todayIST, todayISTDate } from "@/lib/ist";
import { parentNoticeWhere } from "@/lib/notices";
import { getSchoolDisabledModules } from "@/lib/permissions";
import { getScopedDb } from "@/lib/tenant-db";
import ChildHome, { type ChildCard } from "./ChildHome";
import { HomeTitle } from "./HomeParts";
import styles from "./home.module.css";
import type { HomeUser } from "./page";

export default async function ParentHome({ user }: { user: HomeUser }) {
  const sdb = await getScopedDb();
  const todayStr = todayIST();
  const today = todayISTDate();
  const monthStart = new Date(`${todayStr.slice(0, 7)}-01T00:00:00.000Z`);

  const [disabled, calendar, parent] = await Promise.all([
    getSchoolDisabledModules(user.schoolId),
    loadSchoolCalendar(sdb, user.schoolId, { from: dateOnlyString(monthStart), to: todayStr }),
    sdb.parent.findUnique({
      where: { userId: user.id },
      include: {
        studentLinks: {
          include: {
            student: {
              include: {
                class: true,
                attendance: { where: { date: { gte: monthStart, lte: today } } },
                homeworkSubmissions: { where: { status: "PENDING", assignment: { dueDate: { gte: today } } }, include: { assignment: { include: { subject: true } } }, orderBy: { assignment: { dueDate: "asc" } }, take: 1 },
                feeInstalments: { include: { feeStructure: true, payments: true } },
                feeAdjustments: { include: { payments: true } },
              },
            },
          },
        },
      },
    }),
  ]);
  const students = parent?.studentLinks.map((l) => l.student) ?? [];
  const on = (module: string) => !disabled.includes(module);

  if (students.length === 0) {
    return (
      <div className={styles.page}>
        <HomeTitle title="Home">No child is linked to your account yet. Please contact your school office.</HomeTitle>
      </div>
    );
  }

  // Each child's latest notice: one sent to another child's class isn't shown under this one.
  const notices = on("Communication")
    ? await Promise.all(students.map((s) => sdb.announcement.findFirst({ where: parentNoticeWhere([{ studentId: s.id, classId: s.classId }]), orderBy: { publishedOn: "desc" } })))
    : [];

  const children = students.map((s, i) => {
    const cards: ChildCard[] = [];
    if (on("Fees")) cards.push({ label: "Fees due", href: "/app/fees", ...parentFeeSummary(buildDues(s.feeInstalments, s.feeAdjustments, today), todayStr) });
    if (on("Attendance")) {
      const counts = countWorkingDays(calendar, s.attendance.map((a) => ({ date: dateOnlyString(a.date), status: a.status, audience: { group: "students" as const, classId: a.classId ?? s.classId } })));
      const pct = attendancePercent(counts);
      const day = dayStatus(calendar, todayStr, { group: "students", classId: s.classId });
      const absent = [counts.ABSENT && `Absent on ${plural(counts.ABSENT, "day")}`, counts.HALF_DAY && `half day on ${plural(counts.HALF_DAY, "day")}`].filter(Boolean).join(", ");
      const note = pct === null ? "" : absent ? absent[0]!.toUpperCase() + absent.slice(1) : "Present every day";
      const mark = s.attendance.find((a) => dateOnlyString(a.date) === todayStr)?.status;
      const now = day.closed ? `No school today: ${day.name}` : mark ? `Today: ${mark === "HALF_DAY" ? "half day" : mark.toLowerCase()}` : "Today is not marked yet";
      cards.push({ label: "Attendance this month", href: "/app/attendance", value: pct === null ? "No days marked yet" : formatAttendancePercent(pct), note: [note, now].filter(Boolean).join(". ") });
    }
    if (on("Homework")) {
      const next = s.homeworkSubmissions[0]?.assignment;
      cards.push({ label: "Homework due next", href: "/app/homework", value: next ? `${next.subject.name}, ${next.title}` : "Nothing due", note: next && dueText(next.dueDate) });
    }
    if (on("Communication")) {
      const notice = notices[i];
      cards.push({ label: "Latest notice", href: "/app/communication", value: notice?.title ?? "No notices yet", note: notice?.publishedOn ? formatIST(notice.publishedOn, { weekday: "long", day: "numeric", month: "long" }) : undefined });
    }
    return { id: s.id, name: studentName(s), className: `Class ${s.class.grade}-${s.class.section}`, cards };
  });

  return (
    <div className={`${styles.page} ${styles.narrow}`}>
      <ChildHome kids={children} />
    </div>
  );
}
