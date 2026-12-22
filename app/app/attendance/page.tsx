import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess, getPermittedClassIds } from "@/lib/permissions";
import { studentName } from "@/lib/format";
import { hasFeature } from "@/lib/feature-flags";
import { attendancePercent, formatAttendancePercent } from "@/lib/attendance";
import { loadSchoolCalendar } from "@/lib/holiday-calendar";
import { appliesToText, countWorkingDays, dayStatus, kindOf, longDate, openDayNote, type Audience, type ClassRef, type SchoolCalendar } from "@/lib/holidays";
import { dateOnlyString, parseDateOnly, todayIST } from "@/lib/ist";
import { getAttendanceFlags } from "./depth-actions";
import AttendanceFilters from "./AttendanceFilters";
import AttendanceRoster from "./AttendanceRoster";
import StaffAttendanceRoster from "./StaffAttendanceRoster";
import AttendanceViewToggle from "./AttendanceViewToggle";
import LeaveRequestsPanel from "./LeaveRequestsPanel";
import AttendanceFlagsPanel from "./AttendanceFlagsPanel";
import ParentLeaveForm from "./ParentLeaveForm";
import HolidayNotice from "./HolidayNotice";
import HolidaysView from "./HolidaysView";
import { sortClasses, toYearOptions } from "./holiday-options";

/** What the marking page shows about the calendar for one date: the holiday notice when closed, or a one-line note when open. */
function calendarProps(calendar: SchoolCalendar, classes: ClassRef[], date: string, audience: Audience, opts: { isAdmin: boolean; classId?: string }) {
  const status = dayStatus(calendar, date, audience);
  if (status.closed) {
    const toStaff = audience.group === "students";
    const otherOpen = opts.isAdmin && !dayStatus(calendar, date, toStaff ? { group: "staff" } : { group: "students", classId: opts.classId ?? null }).closed;
    const other = !otherOpen ? null : toStaff ? { text: "Staff attendance is still open", href: `/app/attendance?view=staff&date=${date}` } : { text: "Student attendance is still open", href: `/app/attendance?date=${date}` };
    const kind = !status.entry || kindOf(status.entry) === "off" ? "Weekly Off" : "School Holiday";
    return { closed: <HolidayNotice kind={kind} name={status.entry ? status.name : longDate(date).split(",")[0]!} dateText={longDate(date)} date={date} canReopen={opts.isAdmin} other={other} /> };
  }
  const h = openDayNote(calendar, date, audience);
  if (!h) return {};
  const kind = kindOf(h);
  const open = date > todayIST() ? "will be open" : "is open";
  const text =
    kind === "holiday"
      ? `${h.name} (${appliesToText(h, classes)}). ${audience.group === "staff" ? "Staff" : "Student"} attendance ${open}.`
      : `${kind === "half" ? "Half day" : kind === "work" ? "Special working day" : "Special school event"}: ${h.name}. Attendance ${open}.`;
  return { note: <div role="status" style={{ borderRadius: 10, padding: "10px 16px", fontSize: 13, fontWeight: 600, background: kind === "half" ? "#ffe3b5" : "var(--info-tint)", color: kind === "half" ? "#4a2c00" : "#234f82" }}>{text}</div> };
}

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ classId?: string; date?: string; view?: string }> }) {
  const session = await auth();
  const params = await searchParams;
  const sdb = await getScopedDb();

  if (session!.user.role === "PARENT") {
    return <ParentAttendanceView />;
  }

  const isAdmin = session!.user.role === "SCHOOL_ADMIN";
  const today = todayIST();
  const date = params.date && parseDateOnly(params.date) ? params.date : today;
  const dateValue = parseDateOnly(date)!;

  if (params.view === "holidays" && isAdmin) {
    const [calendar, classes, years] = await Promise.all([
      loadSchoolCalendar(sdb, session!.user.schoolId!),
      sdb.class.findMany({ orderBy: [{ grade: "asc" }, { section: "asc" }], select: { id: true, grade: true, section: true, yearId: true } }),
      sdb.academicYear.findMany({ orderBy: { startDate: "asc" } }),
    ]);
    return (
      <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, height: "var(--page-h)", boxSizing: "border-box" }}>
        <HolidaysView calendar={calendar} classes={sortClasses(classes)} years={toYearOptions(years)} today={today} toggle={<AttendanceViewToggle view="holidays" date={date} />} />
      </div>
    );
  }

  // Staff attendance is its own admin-only roster, entirely separate from
  // the per-class student view below — feeds the Dashboard staff tiles,
  // each employee's Attendance tab, and Reports → Staff Attendance, none
  // of which had any way to get real data before this.
  if (params.view === "staff" && isAdmin) {
    const [staff, existingStaffAttendance, calendar, allClasses] = await Promise.all([
      sdb.staffProfile.findMany({ include: { user: true }, orderBy: { user: { name: "asc" } } }),
      sdb.staffAttendance.findMany({ where: { date: dateValue } }),
      loadSchoolCalendar(sdb, session!.user.schoolId!, { from: date, to: date }),
      sdb.class.findMany({ orderBy: [{ grade: "asc" }, { section: "asc" }] }),
    ]);
    const initialStaffMarks: Record<string, "PRESENT" | "ABSENT" | "HALF_DAY"> = {};
    for (const a of existingStaffAttendance) initialStaffMarks[a.staffId] = a.status;

    return (
      <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, height: "var(--page-h)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <AttendanceViewToggle view="staff" date={date} />
          <AttendanceFilters date={date} />
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <StaffAttendanceRoster key={date} date={date} today={today} staff={staff.map((s) => ({ id: s.id, name: s.user.name }))} initialMarks={initialStaffMarks} {...calendarProps(calendar, allClasses, date, { group: "staff" }, { isAdmin, classId: allClasses[0]?.id })} />
        </div>
      </div>
    );
  }

  // A staffer scoped to specific classes (no school-wide row) still needs
  // to reach this page — requireModuleAccess() with no classId would
  // incorrectly reject them, since it only resolves the school-wide grant.
  // Attendance access is tied to actually teaching a class (class teacher
  // or co-teacher — see setClassTeacher/addCoTeacher in the Academic
  // Management module), not a general permission toggle, so a Staff
  // session with no class assignment at all is a normal, expected state
  // now — show a plain explanation instead of throwing to the generic
  // error boundary.
  // Independent reads run together (QA BUG-28).
  const [permittedClassIds, classesRaw, showLeaveWorkflow, showFlags] = await Promise.all([
    getPermittedClassIds("Attendance", "VIEW"),
    sdb.class.findMany({ orderBy: [{ grade: "asc" }, { section: "asc" }] }),
    hasFeature(session!.user.schoolId, "attendance.studentLeave"),
    hasFeature(session!.user.schoolId, "attendance.defaulterAlerts"),
  ]);
  if (session!.user.role === "STAFF" && permittedClassIds !== "ALL" && permittedClassIds.size === 0) {
    return (
      <div style={{ padding: "26px 34px" }}>
        <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--muted)", maxWidth: 460, margin: "0 auto" }}>
          <div style={{ fontWeight: 700, fontSize: 15, color: "var(--ink)", marginBottom: 6 }}>No class assigned to you yet</div>
          <div style={{ fontSize: 13 }}>
            Attendance is only visible to a class's teacher or co-teacher. Ask your School Admin to assign you in Academic Management → Classes &amp; Sections.
          </div>
        </div>
      </div>
    );
  }

  const classes = permittedClassIds === "ALL" ? classesRaw : classesRaw.filter((c) => permittedClassIds.has(c.id));
  const classId = params.classId ?? classes[0]?.id ?? "";

  // Resolve actual per-class access — a staffer can have EDIT on one class
  // and only VIEW (or none) on another. Throws if classId itself isn't
  // permitted at all (e.g. a manipulated ?classId=), consistent with how
  // insufficient access is handled elsewhere in this codebase.
  const classFilter = permittedClassIds === "ALL" ? {} : { classId: { in: [...permittedClassIds] } };
  const [accessLevel, students, existing, reqs, flags, school, calendar] = await Promise.all([
    classId ? requireModuleAccess("Attendance", "VIEW", classId) : Promise.resolve("NONE" as const),
    classId
      ? sdb.student.findMany({
          where: { classId, status: "ACTIVE" },
          orderBy: [{ firstName: "asc" }, { surname: "asc" }],
          select: { id: true, firstName: true, surname: true, admissionNo: true },
        })
      : Promise.resolve([]),
    // The day's marks for this class's active students, without waiting for the student list first.
    classId ? sdb.attendance.findMany({ where: { date: dateValue, student: { classId, status: "ACTIVE" } } }) : Promise.resolve([]),
    showLeaveWorkflow
      ? sdb.studentLeaveRequest.findMany({
          where: { stage: { in: ["PENDING", "CLASS_TEACHER_APPROVED"] }, student: classFilter },
          include: { student: { include: { class: true } } },
          orderBy: { requestedAt: "desc" },
        })
      : Promise.resolve([]),
    showFlags ? getAttendanceFlags() : Promise.resolve({ defaulters: [], consecutiveAbsentees: [] }),
    showFlags ? sdb.school.findUnique({ where: { id: session!.user.schoolId! }, select: { attendanceDefaulterThresholdPct: true, consecutiveAbsenceAlertDays: true } }) : Promise.resolve(null),
    loadSchoolCalendar(sdb, session!.user.schoolId!, { from: date, to: date }),
  ]);
  const canEdit = accessLevel === "EDIT";
  const initialMarks: Record<string, "PRESENT" | "ABSENT" | "HALF_DAY"> = {};
  for (const a of existing) initialMarks[a.studentId] = a.status;

  let leaveRequests: { id: string; studentName: string; className: string; dateFrom: string; dateTo: string; reason: string; stage: "PENDING" | "CLASS_TEACHER_APPROVED" | "ADMIN_APPROVED" | "REJECTED"; rejectionNote: string | null }[] = [];
  if (showLeaveWorkflow) {
    leaveRequests = reqs.map((r) => ({
      id: r.id,
      studentName: `${r.student.firstName} ${r.student.surname}`,
      className: `${r.student.class.grade}-${r.student.class.section}`,
      dateFrom: r.dateFrom.toISOString(),
      dateTo: r.dateTo.toISOString(),
      reason: r.reason,
      stage: r.stage,
      rejectionNote: r.rejectionNote,
    }));
  }


  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, height: "var(--page-h)", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {isAdmin ? <AttendanceViewToggle view="students" date={date} /> : <div />}
        <AttendanceFilters classes={classes} classId={classId} date={date} />
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <AttendanceRoster key={`${classId}:${date}`} classId={classId} date={date} today={today} students={students} initialMarks={initialMarks} canEdit={canEdit} {...calendarProps(calendar, classesRaw, date, { group: "students", classId }, { isAdmin })} />
        {showLeaveWorkflow && <LeaveRequestsPanel requests={leaveRequests} isAdmin={isAdmin} canActAsClassTeacher={canEdit} />}
        {showFlags && (
          <AttendanceFlagsPanel
            defaulters={flags.defaulters}
            consecutiveAbsentees={flags.consecutiveAbsentees}
            isAdmin={isAdmin}
            defaulterPct={school?.attendanceDefaulterThresholdPct ?? null}
            consecutiveDays={school?.consecutiveAbsenceAlertDays ?? null}
          />
        )}
      </div>
    </div>
  );
}

async function ParentAttendanceView() {
  const session = await auth();
  const sdb = await getScopedDb();
  const [showLeave, calendar] = await Promise.all([hasFeature(session!.user.schoolId, "attendance.studentLeave"), loadSchoolCalendar(sdb, session!.user.schoolId!)]);

  const parent = await sdb.parent.findUnique({
    where: { userId: session!.user.id },
    include: {
      studentLinks: {
        include: {
          student: {
            include: { class: true, attendance: { orderBy: { date: "desc" }, take: 30 } },
          },
        },
      },
    },
  });

  const students = parent?.studentLinks.map((l) => l.student) ?? [];
  const leaveByStudent = new Map<string, { id: string; dateFrom: string; dateTo: string; reason: string; stage: string; rejectionNote: string | null }[]>();
  if (showLeave) {
    for (const s of students) {
      const reqs = await sdb.studentLeaveRequest.findMany({ where: { studentId: s.id }, orderBy: { requestedAt: "desc" } });
      leaveByStudent.set(
        s.id,
        reqs.map((r) => ({ id: r.id, dateFrom: r.dateFrom.toISOString(), dateTo: r.dateTo.toISOString(), reason: r.reason, stage: r.stage, rejectionNote: r.rejectionNote }))
      );
    }
  }

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="disp" style={{ fontSize: 21 }}>
        Attendance
      </div>
      {students.length === 0 && <div style={{ color: "var(--muted)" }}>No students linked to your account.</div>}
      {students.map((s) => {
        const days = s.attendance.map((a) => ({ date: dateOnlyString(a.date), status: a.status, audience: { group: "students" as const, classId: a.classId ?? s.classId } }));
        const pct = attendancePercent(countWorkingDays(calendar, days));
        const todayStatus = dayStatus(calendar, todayIST(), { group: "students", classId: s.classId });
        return (
          <div key={s.id} className="card" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
              <div style={{ fontSize: 15.5, fontWeight: 700 }}>{studentName(s)}</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--teal)" }}>
                {pct === null ? "No data" : `${formatAttendancePercent(pct)} present`}
              </div>
            </div>
            {todayStatus.closed && (
              <div style={{ marginBottom: 12, borderRadius: 8, padding: "9px 12px", fontSize: 13, fontWeight: 600, background: "var(--critical-tint)", color: "var(--critical)" }}>
                {todayStatus.entry ? `🎉 School holiday today: ${todayStatus.name}` : "Today is a weekly off"}
              </div>
            )}
            {s.attendance.length === 0 ? (
              <div style={{ color: "var(--muted)", fontSize: 13.5 }}>No attendance recorded yet.</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(10,1fr)", gap: 6 }}>
                {[...days].reverse().map((a, i) => {
                  const day = dayStatus(calendar, a.date, a.audience);
                  const style = day.closed
                    ? { bg: "var(--line)", fg: "var(--faint)", mark: day.reportAs === "weeklyOff" ? "WO" : "HL" }
                    : a.status === "PRESENT"
                      ? { bg: "var(--good-tint)", fg: "var(--good)", mark: "P" }
                      : a.status === "ABSENT"
                        ? { bg: "var(--critical-tint)", fg: "var(--critical)", mark: "A" }
                        : { bg: "var(--warn-tint)", fg: "var(--warn)", mark: "H" };
                  return (
                    <div key={i} title={day.closed ? `${day.name}, not counted` : undefined} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, borderRadius: 6, padding: "7px 0", background: style.bg, color: style.fg }}>
                      <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>
                        {Number(a.date.slice(8))}
                      </span>
                      <span style={{ fontSize: 8, fontWeight: 700 }}>{style.mark}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {showLeave && <ParentLeaveForm studentId={s.id} requests={leaveByStudent.get(s.id) ?? []} />}
          </div>
        );
      })}
    </div>
  );
}
