import Link from "next/link";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { formatINR, studentName } from "@/lib/format";
import { todayISTDate } from "@/lib/ist";
import { feeStatusFor } from "@/lib/academic";
import { hasFeature } from "@/lib/feature-flags";
import { buildDues, paymentLabel, round2, totalDues } from "@/lib/fee-dues";
import { loadFineRule } from "@/lib/fee-sync";
import FeeDuesList from "@/components/FeeDuesList";
import FeesView from "./FeesView";
import FeeSettingsPanel from "./FeeSettingsPanel";

const LEFT_LABEL: Record<"ALUMNI" | "TRANSFERRED" | "INACTIVE", string> = { ALUMNI: "Alumni", TRANSFERRED: "Transferred-out", INACTIVE: "Inactive" };

export default async function FeesPage() {
  const session = await auth();
  const sdb = await getScopedDb();

  if (session!.user.role === "PARENT") {
    return <ParentFeesView />;
  }

  // Independent reads run together (QA BUG-28).
  const [accessLevel, currentYear, showDiscounts, showGst, school, fineRule] = await Promise.all([
    requireModuleAccess("Fees", "VIEW"),
    sdb.academicYear.findFirst({ where: { isCurrent: true } }),
    hasFeature(session!.user.schoolId, "fees.discountsAndFines"),
    hasFeature(session!.user.schoolId, "fees.gstReceipts"),
    sdb.school.findUnique({ where: { id: session!.user.schoolId! }, select: { feeLateFinePerDay: true, feeLateFineGraceDays: true, gstNumber: true, gstRatePercent: true } }),
    loadFineRule(sdb, session!.user.schoolId!),
  ]);
  const canEdit = accessLevel === "EDIT";

  if (!currentYear) {
    return <FeesEmptyState />;
  }
  const [feePlanCount, students] = await Promise.all([
    sdb.feeStructure.count({ where: { yearId: currentYear.id } }),
    sdb.student.findMany({
      // Active students, plus anyone who has left (transferred, inactive,
      // alumni) but still has instalments: leavers with unpaid fees stay on
      // this page until they've paid (Nayan, 2026-12-13).
      where: { OR: [{ status: "ACTIVE" }, { feeInstalments: { some: {} } }, { feeAdjustments: { some: {} } }] },
      include: {
        class: true,
        feeInstalments: { include: { feeStructure: true, payments: true } },
        feePayments: { orderBy: { paidOn: "desc" }, include: { feeInstalment: { include: { feeStructure: true } }, feeAdjustment: true } },
        feeDiscounts: { include: { feeAdjustment: true }, orderBy: { createdAt: "asc" } },
        feeAdjustments: { include: { payments: true } },
      },
      orderBy: [{ firstName: "asc" }, { surname: "asc" }],
    }),
  ]);
  const today = todayISTDate();

  const rows = students.map((s) => {
    const leftLabel = s.status === "ACTIVE" ? null : LEFT_LABEL[s.status];
    const dues = buildDues(s.feeInstalments, s.feeAdjustments, fineRule, today);
    const totals = totalDues(dues);
    return {
      id: s.id,
      name: studentName(s),
      leftLabel,
      className: `${s.class.grade}-${s.class.section}`,
      classId: s.classId,
      total: totals.total,
      paid: totals.paid,
      pending: totals.pending,
      status: feeStatusFor(totals.total, round2(totals.total - totals.pending), totals.hasOverdue),
      dues,
      recentPayments: s.feePayments.slice(0, 8).map((p) => ({ id: p.id, paidOn: p.paidOn.toISOString(), method: p.method, amount: Number(p.amount), label: paymentLabel(p) })),
      discounts: s.feeDiscounts.map((d) => ({ id: d.id, kind: d.kind, valueType: d.valueType, value: Number(d.value), target: d.feeAdjustment?.description ?? d.head ?? "Tuition" })),
    };
  }).filter((r) => r.leftLabel === null || r.pending > 0);

  const totalBilled = rows.reduce((s, r) => s + r.total, 0);
  const totalCollected = rows.reduce((s, r) => s + r.paid, 0);
  const totalPending = rows.reduce((s, r) => s + r.pending, 0);
  const overdueCount = rows.filter((r) => r.status === "OVERDUE").length;

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, height: "var(--page-h)", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="disp" style={{ fontSize: 21 }}>
          Fees {currentYear && <span style={{ fontSize: 14, fontWeight: 500, color: "var(--faint)" }}>· {currentYear.label}</span>}
        </div>
        {canEdit && (showDiscounts || showGst) && (
          <FeeSettingsPanel
            showLateFine={showDiscounts}
            showGst={showGst}
            latePerDay={school?.feeLateFinePerDay ? Number(school.feeLateFinePerDay) : null}
            lateGraceDays={school?.feeLateFineGraceDays ?? null}
            gstNumber={school?.gstNumber ?? null}
            gstRatePercent={school?.gstRatePercent ? Number(school.gstRatePercent) : null}
          />
        )}
      </div>

      <div className="m-2col" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 13 }}>
        <Stat label="Total billed" value={formatINR(totalBilled)} />
        <Stat label="Collected" value={formatINR(totalCollected)} color="var(--good)" />
        <Stat label="Pending" value={formatINR(totalPending)} color="var(--warn)" />
        <Stat label="Overdue accounts" value={overdueCount} color="var(--critical)" />
      </div>

      {feePlanCount === 0 && (
        <div className="card" style={{ padding: "12px 17px", fontSize: 13, color: "var(--muted)" }}>
          No class has a Tuition or Transport plan yet, so only fees you add to students show here.{" "}
          <Link href="/app/institute?panel=fees" style={{ fontWeight: 700, color: "var(--marigold-deep)", textDecoration: "none" }}>
            Go to Fee Structure
          </Link>
        </div>
      )}

      <FeesView fineRule={fineRule} isAdmin={session!.user.role === "SCHOOL_ADMIN"} rows={rows} canEdit={canEdit} showDiscounts={showDiscounts} showGst={showGst} gstNumber={school?.gstNumber ?? null} gstRatePercent={school?.gstRatePercent ? Number(school.gstRatePercent) : null} />
    </div>
  );
}

function FeesEmptyState() {
  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="disp" style={{ fontSize: 21 }}>
        Fees
      </div>
      <div className="card" style={{ padding: 28, maxWidth: 620 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>No academic year is active yet</div>
        <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>Set the current academic year in Settings first, then set each class&apos;s fee in Academic Management → Fee Structure.</p>
        <Link href="/app/settings" style={{ display: "inline-block", background: "var(--marigold)", color: "#fff", borderRadius: 8, padding: "8px 16px", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>
          Go to Settings
        </Link>
      </div>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: React.ReactNode; color?: string }) {
  return (
    <div className="card" style={{ padding: "14px 17px" }}>
      <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 6 }}>{label}</div>
      <div className="mono" style={{ fontSize: 21, fontWeight: 700, color: color ?? "var(--ink)" }}>
        {value}
      </div>
    </div>
  );
}

async function ParentFeesView() {
  const session = await auth();
  const sdb = await getScopedDb();

  const parent = await sdb.parent.findUnique({
    where: { userId: session!.user.id },
    include: {
      studentLinks: {
        include: {
          student: {
            include: {
              class: true,
              feeInstalments: { include: { feeStructure: true, payments: true } },
              feeAdjustments: { include: { payments: true } },
            },
          },
        },
      },
    },
  });

  const students = parent?.studentLinks.map((l) => l.student) ?? [];
  const fineRule = await loadFineRule(sdb, session!.user.schoolId!);
  const today = todayISTDate();

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="disp" style={{ fontSize: 21 }}>
        Fees
      </div>
      {students.length === 0 && <div style={{ color: "var(--muted)" }}>No students linked to your account.</div>}
      {students.map((s) => {
        const dues = buildDues(s.feeInstalments, s.feeAdjustments, fineRule, today);
        const totals = totalDues(dues);
        return (
          <div key={s.id} className="card" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
              <div style={{ fontSize: 15.5, fontWeight: 700 }}>{studentName(s)}</div>
              <div style={{ textAlign: "right" }}>
                <div className="mono" style={{ fontSize: 13, color: "var(--muted)" }}>
                  {formatINR(totals.paid)} paid of {formatINR(totals.total)}
                </div>
                {totals.pending > 0 && <div style={{ fontSize: 11.5, fontWeight: 600, color: totals.hasOverdue ? "var(--critical)" : "var(--warn)" }}>{formatINR(totals.pending)} to pay</div>}
              </div>
            </div>
            {dues.length === 0 ? <div style={{ color: "var(--muted)", fontSize: 13.5 }}>No fees have been set for this student yet.</div> : <FeeDuesList dues={dues} />}
          </div>
        );
      })}
    </div>
  );
}
