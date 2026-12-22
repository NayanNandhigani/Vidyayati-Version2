import { itemHref, itemLabel, menuFor } from "@/components/sidebar-config";
import { IconBed, IconBook, IconCheckSquare, IconClipboard, IconEdit } from "@/components/icons";
import { hasFeature } from "@/lib/feature-flags";
import { formatDate } from "@/lib/format";
import { loadSchoolCalendar } from "@/lib/holiday-calendar";
import { dayStatus } from "@/lib/holidays";
import { plural, todayColumnIST } from "@/lib/home";
import { greetingIST, todayIST, todayISTDate } from "@/lib/ist";
import { getPermittedClassIds, getSchoolDisabledModules, getStaffPermissionRows } from "@/lib/permissions";
import { getScopedDb } from "@/lib/tenant-db";
import CollectFee from "./CollectFee";
import { HomeTitle, LinkCard, TodoCard, type Todo } from "./HomeParts";
import styles from "./home.module.css";
import type { HomeUser } from "./page";

const TEACHING = ["Attendance", "Homework", "Exams", "Timetable"];
/** More of one kind than this become a single line, so the list stays short. */
const MAX_ROWS = 3;

/**
 * Home for staff, built from the accesses the Super Admin granted: teaching
 * accesses show today's classes, Fees access shows fee collection, and
 * anyone else gets links to what they can open. Nothing here shows
 * whole-school figures or student names.
 */
export default async function StaffHome({ user }: { user: HomeUser }) {
  const sdb = await getScopedDb();
  const [rows, disabledList, inventory] = await Promise.all([getStaffPermissionRows(user.id), getSchoolDisabledModules(user.schoolId), hasFeature(user.schoolId, "inventory.module")]);
  const disabled = new Set(inventory ? disabledList : [...disabledList, "Inventory"]);
  const granted = new Set(rows.map((r) => r.moduleName).filter((m) => !disabled.has(m)));
  const canEditAll = (module: string) => granted.has(module) && rows.some((r) => r.moduleName === module && r.classId === null && r.accessLevel === "EDIT");

  const teaches = TEACHING.some((m) => granted.has(m));
  const collects = canEditAll("Fees");

  const outings = canEditAll("Hostel") ? await sdb.hostelOutingRequest.count({ where: { status: "PENDING" } }) : 0;
  const hostelTodo: Todo[] = outings ? [{ icon: IconBed, title: `${plural(outings, "hostel outing request is", "hostel outing requests are")} waiting`, action: "Review", href: "/app/hostel" }] : [];

  const others = menuFor("STAFF", disabled, granted)
    .flatMap((g) => g.items)
    .filter((i) => i.pages[0]!.module);
  const today = formatDate(new Date());

  return (
    <div className={`${styles.page}${teaches ? "" : ` ${styles.narrow}`}`}>
      {teaches && <TeachingHome user={user} granted={granted} extra={hostelTodo} />}
      {collects && (
        <>
          <HomeTitle title="Collect a fee">{today}</HomeTitle>
          <CollectFee />
        </>
      )}
      {!teaches && !collects && (
        <HomeTitle title={`${greetingIST()}, ${user.name.split(" ")[0]}`}>{today}</HomeTitle>
      )}
      {!teaches && hostelTodo.length > 0 && <TodoCard title="Still to do" items={hostelTodo} empty="" />}
      {!teaches && !collects && (
        <div className={styles.stack}>
          {others.map((i) => (
            <LinkCard key={i.label} value={itemLabel(i, "STAFF")} href={itemHref(i)} />
          ))}
          {others.length === 0 && (
            <div className="card">
              <div className={styles.empty}>No access has been given to you yet, so only your profile is open. Please speak to your school office.</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

async function TeachingHome({ user, granted, extra }: { user: HomeUser; granted: Set<string>; extra: Todo[] }) {
  const sdb = await getScopedDb();
  const todayStr = todayIST();
  const today = todayISTDate();
  const none = new Set<string>();
  const classIds = async (module: string, level: "VIEW" | "EDIT") => (granted.has(module) ? getPermittedClassIds(module, level) : none);
  const [staff, attendanceIds, homeworkIds, examIds, timetableIds, calendar, classes] = await Promise.all([
    sdb.staffProfile.findUnique({ where: { userId: user.id }, select: { id: true } }),
    classIds("Attendance", "EDIT"),
    classIds("Homework", "EDIT"),
    classIds("Exams", "EDIT"),
    classIds("Timetable", "VIEW"),
    loadSchoolCalendar(sdb, user.schoolId, { from: todayStr, to: todayStr }),
    sdb.class.findMany({ where: { year: { isCurrent: true } }, orderBy: [{ grade: "asc" }, { section: "asc" }], select: { id: true, grade: true, section: true, classTeacherStaffId: true, _count: { select: { students: { where: { status: "ACTIVE" } } } } } }),
  ]);
  const staffId = staff?.id ?? "";
  const within = (ids: "ALL" | Set<string>) => classes.filter((c) => ids === "ALL" || ids.has(c.id)).map((c) => c.id);
  const className = new Map(classes.map((c) => [c.id, `${c.grade}-${c.section}`]));
  const column = todayColumnIST();
  const attendanceClassIds = within(attendanceIds);

  const [marked, leaveRequests, homework, exams, taught, periods] = await Promise.all([
    sdb.attendance.findMany({ where: { date: today, student: { classId: { in: attendanceClassIds } } }, select: { student: { select: { classId: true } } }, distinct: ["studentId"] }),
    sdb.studentLeaveRequest.count({ where: { stage: "PENDING", student: { classId: { in: attendanceClassIds } } } }),
    sdb.homework.findMany({
      where: { staffId, classId: { in: within(homeworkIds) }, submissions: { some: { status: { not: "PENDING" }, score: null } } },
      include: { subject: true, submissions: { select: { status: true, score: true, student: { select: { status: true, classId: true } } } } },
      orderBy: { dueDate: "asc" },
    }),
    sdb.exam.findMany({
      where: { classId: { in: within(examIds) }, approvalStatus: "APPROVED", startDate: { lte: today } },
      include: { examSubjects: { include: { subject: true, _count: { select: { marks: { where: { student: { status: "ACTIVE" } } } } } } } },
      orderBy: { startDate: "asc" },
    }),
    sdb.classSubjectTeacher.findMany({ where: { staffId }, select: { classId: true, subjectId: true } }),
    column ? sdb.timetableSlot.findMany({ where: { staffId, dayOfWeek: column, classId: { in: within(timetableIds) } }, include: { subject: true }, orderBy: { periodNo: "asc" } }) : Promise.resolve([]),
  ]);

  const closed = (classId: string) => dayStatus(calendar, todayStr, { group: "students", classId }).closed;
  const markedIds = new Set(marked.map((m) => m.student.classId));
  const attendanceTodos: Todo[] = classes
    .filter((c) => attendanceClassIds.includes(c.id) && c._count.students > 0 && !markedIds.has(c.id) && !closed(c.id))
    .map((c) => ({ icon: IconCheckSquare, title: `Mark attendance for ${className.get(c.id)}`, note: plural(c._count.students, "student"), action: "Mark now", href: `/app/attendance?classId=${c.id}` }));

  const homeworkTodos: Todo[] = homework.flatMap((h) => {
    const current = h.submissions.filter((s) => s.student.status === "ACTIVE" && s.student.classId === h.classId);
    const submitted = current.filter((s) => s.status !== "PENDING");
    if (!submitted.some((s) => s.score === null)) return [];
    return [{ icon: IconBook, title: `Check ${h.subject.name} homework, ${className.get(h.classId)}`, note: `${h.title}. ${submitted.length} of ${current.length} submitted`, action: "Check", href: `/app/homework?assignment=${h.id}` }];
  });

  const mine = new Set(taught.map((t) => `${t.classId}:${t.subjectId}`));
  const strength = new Map(classes.map((c) => [c.id, c._count.students]));
  const markTodos: Todo[] = exams.flatMap((e) =>
    e.examSubjects
      .filter((es) => mine.has(`${e.classId}:${es.subjectId}`) && es._count.marks < (strength.get(e.classId) ?? 0))
      .map((es) => ({ icon: IconEdit, title: `Enter ${e.name} marks, ${className.get(e.classId)} ${es.subject.name}`, note: `${es._count.marks} of ${strength.get(e.classId)} entered`, action: "Enter marks", href: `/app/exams?tab=grades&exam=${e.id}&classId=${e.classId}` }))
  );

  const short = (items: Todo[], all: Omit<Todo, "icon">): Todo[] => (items.length > MAX_ROWS ? [{ ...all, icon: items[0]!.icon }] : items);
  const todos = [
    ...short(attendanceTodos, { title: `Mark attendance for ${attendanceTodos.length} classes`, action: "Mark now", href: attendanceTodos[0]?.href ?? "" }),
    ...(leaveRequests ? [{ icon: IconClipboard, title: `${plural(leaveRequests, "student leave request is", "student leave requests are")} waiting for you`, action: "Review", href: "/app/attendance" }] : []),
    ...short(homeworkTodos, { title: `Check ${homeworkTodos.length} homework assignments`, action: "Check", href: "/app/homework" }),
    ...short(markTodos, { title: `Enter marks for ${markTodos.length} exam papers`, note: markTodos[0]?.title.replace("Enter ", "First: "), action: "Enter marks", href: markTodos[0]?.href ?? "" }),
    ...extra,
  ];

  const ownClasses = classes.filter((c) => c.classTeacherStaffId && c.classTeacherStaffId === staffId).map((c) => className.get(c.id));
  // Periods of a class on holiday today don't take place.
  const todaysPeriods = periods.filter((p) => !closed(p.classId));

  return (
    <>
      <HomeTitle title="My classes today">
        {formatDate(new Date())}.{ownClasses.length > 0 && ` You are class teacher of ${ownClasses.join(" and ")}.`}
      </HomeTitle>
      <TodoCard title="Still to do" items={todos} empty="Nothing is waiting for you right now." />
      {granted.has("Timetable") && (
        <section className="card">
          <h2 className={styles.cardHead}>Your periods</h2>
          {todaysPeriods.length === 0 && <div className={styles.empty}>You have no periods today.</div>}
          {todaysPeriods.map((p) => (
            <div key={p.id} className={styles.period}>
              <span className={styles.periodNo}>Period {p.periodNo}</span>
              <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: "anywhere" }}>
                {className.get(p.classId)} {p.subject.name}
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
