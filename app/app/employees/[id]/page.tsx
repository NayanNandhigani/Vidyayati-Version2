import { notFound } from "next/navigation";
import { formatIST } from "@/lib/ist";
import Link from "next/link";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { hasFeature } from "@/lib/feature-flags";
import { attendancePercent, formatAttendancePercent } from "@/lib/attendance";
import { loadSchoolCalendar } from "@/lib/holiday-calendar";
import { countWorkingDays, dayStatus } from "@/lib/holidays";
import { dateOnlyString } from "@/lib/ist";
import { getStaffLeaveSummary } from "../hr-depth-actions";
import StaffDetailTabs from "../StaffDetailTabs";
import StaffProfileView from "../StaffProfileView";
import { ReviewActions } from "../StaffProfileClient";
import { PROFILE_STATUS_LABEL, STAFF_DOCUMENTS } from "@/lib/school-staff-profile";

const PROFILE_STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  NOT_STARTED: { bg: "var(--line)", fg: "var(--faint)" },
  DRAFT: { bg: "var(--info-tint)", fg: "var(--info)" },
  SUBMITTED: { bg: "var(--warn-tint)", fg: "var(--warn)" },
  CHANGES_REQUESTED: { bg: "var(--critical-tint)", fg: "var(--critical)" },
  VERIFIED: { bg: "var(--good-tint)", fg: "var(--good)" },
};
import StaffActionsPanel from "../StaffActionsPanel";
import Avatar from "@/components/Avatar";
import ProfilePhotoUpload from "@/components/ProfilePhotoUpload";
import { setStaffPhoto } from "../../settings/photo-actions";
import { passwordStatus } from "@/lib/initial-password-value";

export default async function StaffProfilePage({ params }: { params: Promise<{ id: string }> }) {
  await requireModuleAccess("Employees", "VIEW");
  const session = await auth();
  const isAdmin = session!.user.role === "SCHOOL_ADMIN";
  const { id } = await params;
  const sdb = await getScopedDb();

  const selected = await sdb.staffProfile.findFirst({ where: { id }, include: { user: true, profileDocuments: true } });
  if (!selected) notFound();

  const showDocuments = await hasFeature(session!.user.schoolId, "employees.documents");
  const showStructuredPayroll = await hasFeature(session!.user.schoolId, "payroll.structuredSalary");
  const showLeave = await hasFeature(session!.user.schoolId, "employees.leave");

  const [allAttendance, recentAttendance, payrollRuns, permissions, classes, documents, salaryComponents, allLeaveTypes, leaveRequests, pendingLeaveRequestsRaw, leaveSummary, schoolForAttendance, calendar] = await Promise.all([
    sdb.staffAttendance.findMany({ where: { staffId: selected.id }, select: { date: true, status: true } }),
    sdb.staffAttendance.findMany({ where: { staffId: selected.id }, orderBy: { date: "desc" }, take: 10 }),
    sdb.payrollRun.findMany({ where: { staffId: selected.id }, orderBy: { month: "desc" }, include: { adjustments: { orderBy: { createdAt: "asc" } } } }),
    sdb.staffPermission.findMany({ where: { staffId: selected.id } }),
    sdb.class.findMany({ orderBy: [{ grade: "asc" }, { section: "asc" }] }),
    showDocuments ? sdb.personDocument.findMany({ where: { staffId: selected.id, subjectType: "STAFF" }, orderBy: { uploadedAt: "desc" } }) : Promise.resolve([]),
    showStructuredPayroll ? sdb.salaryComponent.findMany({ where: { staffId: selected.id } }) : Promise.resolve([]),
    showLeave ? sdb.staffLeaveType.findMany({ orderBy: { name: "asc" } }) : Promise.resolve([]),
    showLeave ? sdb.staffLeaveRequest.findMany({ where: { staffId: selected.id }, include: { leaveType: true }, orderBy: { requestedAt: "desc" } }) : Promise.resolve([]),
    showLeave && isAdmin ? sdb.staffLeaveRequest.findMany({ where: { status: "PENDING" }, include: { leaveType: true, staff: { include: { user: true } } }, orderBy: { requestedAt: "desc" } }) : Promise.resolve([]),
    showLeave ? getStaffLeaveSummary(selected.id) : Promise.resolve([]),
    sdb.school.findUnique({ where: { id: session!.user.schoolId! }, select: { halfDayAttendanceWeight: true } }),
    loadSchoolCalendar(sdb, session!.user.schoolId!),
  ]);

  // PAN, ID, bank, salary and the staff documents: School Admin and the staff member only (Nayan, 2026-12-21).
  const canSeePrivate = isAdmin || selected.userId === session!.user.id;
  const statusTone = PROFILE_STATUS_TONE[selected.profileStatus] ?? PROFILE_STATUS_TONE.NOT_STARTED;
  const missingRequiredDocs = STAFF_DOCUMENTS.filter((d) => d.required && !selected.profileDocuments.some((x) => x.docType === d.type)).length;

  const halfDayWeight = schoolForAttendance ? Number(schoolForAttendance.halfDayAttendanceWeight) : 0.5;
  // Working days only: marks saved on a holiday or weekly off don't count.
  const attendanceTotals = countWorkingDays(calendar, allAttendance.map((a) => ({ date: dateOnlyString(a.date), status: a.status, audience: { group: "staff" } })));
  const attendancePct = attendancePercent(attendanceTotals, halfDayWeight);

  const yearsOfService = selected.dateJoined ? ((Date.now() - selected.dateJoined.getTime()) / (1000 * 60 * 60 * 24 * 365.25)).toFixed(1) : null;

  const staff = {
    id: selected.id,
    designation: selected.designation,
    department: selected.department,
    dateJoined: selected.dateJoined?.toISOString() ?? null,
    employmentStatus: selected.employmentStatus,
    user: { name: selected.user.name, username: selected.user.username, phone: selected.user.phone },
    shiftStart: selected.shiftStart,
    isSelf: selected.userId === session!.user.id,
  };

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, height: "var(--page-h)", boxSizing: "border-box", overflowY: "auto" }}>
      <div>
        <Link href="/app/employees" style={{ fontSize: 12.5, color: "var(--muted)", textDecoration: "none" }}>
          ← Back to Employees
        </Link>
      </div>


      {isAdmin && !staff.isSelf && (
        <StaffActionsPanel
          staffId={selected.id}
          fields={{
            name: selected.user.name,
            phone: selected.user.phone ?? "",
            designation: selected.designation ?? "",
            department: selected.department ?? "",
            staffCategory: selected.staffCategory,
            dateJoined: selected.dateJoined?.toISOString().slice(0, 10) ?? "",
          }}
          userStatus={selected.user.status}
          username={selected.user.username}
          passwordStatus={passwordStatus(selected.user)}
        />
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <div style={{ position: "relative" }}>
          <Avatar photoPath={selected.photoPath} seed={selected.id} name={selected.user.name} size={56} fontSize={18} />
          {isAdmin && <ProfilePhotoUpload onUpload={setStaffPhoto.bind(null, selected.id)} />}
        </div>
        <div>
          <div className="disp" style={{ fontSize: 20 }}>
            {selected.user.name}
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
            {[selected.designation, selected.department, selected.employeeId, selected.employmentType].filter(Boolean).join(" · ") || "—"}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
            <span className="pill" style={{ background: statusTone.bg, color: statusTone.fg }}>
              Profile: {PROFILE_STATUS_LABEL[selected.profileStatus] ?? selected.profileStatus}
            </span>
            {missingRequiredDocs > 0 && canSeePrivate && (
              <span className="pill" style={{ background: "var(--critical-tint)", color: "var(--critical)" }}>
                {missingRequiredDocs} required {missingRequiredDocs === 1 ? "document" : "documents"} missing
              </span>
            )}
            {(isAdmin || staff.isSelf) && (
              <Link href={isAdmin ? `/app/employees/${selected.id}/edit` : "/app/my-profile"} style={{ fontSize: 12.5, fontWeight: 700, color: "var(--marigold-deep)" }}>
                {isAdmin ? "Edit profile" : "Edit my profile"}
              </Link>
            )}
            {isAdmin && (
              <Link href={`/app/employees/${selected.id}/id-card`} style={{ fontSize: 12.5, fontWeight: 700, color: "var(--marigold-deep)" }}>
                Print ID card
              </Link>
            )}
          </div>
        </div>
        {isAdmin && !staff.isSelf && <ReviewActions staffId={selected.id} status={selected.profileStatus} />}
      </div>

      {selected.profileStatus === "CHANGES_REQUESTED" && selected.profileReviewNote && canSeePrivate && (
        <div style={{ fontSize: 13, fontWeight: 600, borderRadius: 8, padding: "10px 12px", color: "var(--warn)", background: "var(--warn-tint)" }}>
          <strong>Changes requested:</strong> {selected.profileReviewNote}
        </div>
      )}

      <div className="card" style={{ padding: 20 }}>
        <div className="m-2col" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 16 }}>
          <QuickStat label="Attendance" value={attendancePct === null ? "—" : formatAttendancePercent(attendancePct)} color="var(--teal)" />
          <QuickStat
            label="Status"
            value={selected.employmentStatus === "ACTIVE" ? "Active" : "On Leave"}
            color={selected.employmentStatus === "ACTIVE" ? "var(--good)" : "var(--warn)"}
          />
          <QuickStat label="Years of service" value={yearsOfService ?? "—"} />
        </div>
        <div className="m-2col" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, fontSize: 12.5 }}>
          <BasicRow label="Designation" value={selected.designation ?? "—"} />
          <BasicRow label="Department" value={selected.department ?? "—"} />
          <BasicRow label="Date joined" value={selected.dateJoined ? formatIST(selected.dateJoined, { day: "2-digit", month: "short", year: "numeric" }) : "—"} />
          <BasicRow label="Contact" value={selected.user.phone ?? "—"} mono />
        </div>
      </div>

      <StaffDetailTabs
        staff={staff}
        isAdmin={isAdmin}
        attendanceTotals={attendanceTotals}
        halfDayWeight={halfDayWeight}
        recentAttendance={recentAttendance.map((a) => {
          const day = dayStatus(calendar, dateOnlyString(a.date), { group: "staff" });
          return { date: a.date.toISOString(), status: a.status, checkInTime: a.checkInTime, closedName: day.closed ? day.name : null };
        })}
        payrollRuns={payrollRuns.map((p) => ({
          month: p.month,
          amount: Number(p.amount),
          status: p.status,
          paidOn: p.paidOn?.toISOString() ?? null,
          adjustments: p.adjustments.map((a) => ({ id: a.id, kind: a.kind, amount: Number(a.amount), reason: a.reason, createdAt: a.createdAt.toISOString() })),
          grossAmount: p.grossAmount ? Number(p.grossAmount) : null,
          pfAmount: p.pfAmount ? Number(p.pfAmount) : null,
          esiAmount: p.esiAmount ? Number(p.esiAmount) : null,
          tdsAmount: p.tdsAmount ? Number(p.tdsAmount) : null,
          ptAmount: p.ptAmount ? Number(p.ptAmount) : null,
          lopAmount: p.lopAmount ? Number(p.lopAmount) : null,
        }))}
        permissions={permissions.map((p) => ({ moduleName: p.moduleName, classId: p.classId, accessLevel: p.accessLevel }))}
        classes={classes.map((c) => ({ id: c.id, grade: c.grade, section: c.section }))}
        showDocuments={showDocuments}
        documents={documents.map((d) => ({
          id: d.id,
          category: d.category,
          label: d.label,
          filePath: d.filePath,
          expiryDate: d.expiryDate?.toISOString() ?? null,
          uploadedAt: d.uploadedAt.toISOString(),
        }))}
        showStructuredPayroll={showStructuredPayroll}
        salaryComponents={salaryComponents.map((c) => ({ id: c.id, name: c.name, amount: Number(c.amount) }))}
        showLeave={showLeave}
        leaveTypes={leaveSummary}
        allLeaveTypes={allLeaveTypes.map((t) => ({ id: t.id, name: t.name }))}
        leaveRequests={leaveRequests.map((r) => ({ id: r.id, leaveTypeName: r.leaveType.name, dateFrom: r.dateFrom.toISOString(), dateTo: r.dateTo.toISOString(), reason: r.reason, status: r.status }))}
        profileView={<StaffProfileView p={selected} canSeePrivate={canSeePrivate} isAdmin={isAdmin} />}
        pendingLeaveRequests={pendingLeaveRequestsRaw.map((r) => ({ id: r.id, leaveTypeName: r.leaveType.name, dateFrom: r.dateFrom.toISOString(), dateTo: r.dateTo.toISOString(), reason: r.reason, status: r.status, staffName: r.staff.user.name }))}
      />
    </div>
  );
}

function QuickStat({ label, value, color }: { label: string; value: React.ReactNode; color?: string }) {
  return (
    <div style={{ background: "var(--paper)", borderRadius: 8, padding: "12px 14px" }}>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 4 }}>{label}</div>
      <div className="mono" style={{ fontSize: 19, fontWeight: 700, color: color ?? "var(--ink)" }}>
        {value}
      </div>
    </div>
  );
}

function BasicRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div style={{ color: "var(--muted)", marginBottom: 3 }}>{label}</div>
      <div className={mono ? "mono" : undefined} style={{ fontWeight: 600 }}>
        {value}
      </div>
    </div>
  );
}
