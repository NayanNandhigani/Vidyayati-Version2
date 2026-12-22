import { notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { getMonthlyRegister, isMonth } from "@/lib/attendance-register";
import { monthText } from "@/lib/holidays";
import { todayIST } from "@/lib/ist";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { REPORT_KEYS, REPORT_TITLES, getReportData, type ReportKey } from "@/lib/reports";
import AttendanceRegister from "./AttendanceRegister";
import RegisterFilters from "./RegisterFilters";

export default async function ReportDetailPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ view?: string; classId?: string; month?: string }> }) {
  await requireModuleAccess("Reports", "VIEW");

  const { key } = await params;
  if (!REPORT_KEYS.includes(key as ReportKey)) notFound();
  const reportKey = key as ReportKey;

  const sdb = await getScopedDb();
  const session = await auth();
  const schoolId = session!.user.schoolId!;
  const query = await searchParams;
  if (reportKey === "attendance" && query.view !== "log") return <RegisterReport sdb={sdb} schoolId={schoolId} classId={query.classId} month={query.month} />;
  const { columns, rows } = await getReportData(reportKey, sdb, schoolId);

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, height: "var(--page-h)", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <Link href="/app/reports" style={{ fontSize: 12.5, color: "var(--muted)", textDecoration: "none" }}>
            ← Back to Reports
          </Link>
          <div className="disp" style={{ fontSize: 21, marginTop: 4 }}>
            {REPORT_TITLES[reportKey]} <span className="mono" style={{ fontSize: 14, fontWeight: 500, color: "var(--faint)" }}>· {rows.length} rows</span>
          </div>
        </div>
        {reportKey === "attendance" && (
          <Link href="/app/reports/attendance" style={{ marginLeft: "auto", marginRight: 16, fontSize: 13, fontWeight: 600, color: "var(--marigold-deep)" }}>
            Monthly register
          </Link>
        )}
        <a
          href={`/api/reports/${reportKey}/export`}
          style={{ background: "var(--marigold)", color: "#fff", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, textDecoration: "none" }}
        >
          Download as Excel ↓
        </a>
      </div>

      <div className="card" style={{ padding: 0, flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${columns.length}, 1fr)`,
            padding: "12px 20px",
            borderBottom: "1px solid var(--line)",
            fontSize: 11,
            color: "var(--faint)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            flex: "none",
          }}
        >
          {columns.map((c) => (
            <div key={c}>{c}</div>
          ))}
        </div>

        <div style={{ overflowY: "auto", flex: 1 }}>
          {rows.length === 0 && <div style={{ padding: 32, textAlign: "center", color: "var(--muted)", fontSize: 13.5 }}>No data for this report yet.</div>}
          {rows.map((row, i) => (
            <div
              key={i}
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${columns.length}, 1fr)`,
                padding: "10px 20px",
                borderBottom: "1px solid var(--line)",
                fontSize: 12.5,
              }}
            >
              {row.map((cell, j) => (
                <div key={j} className={typeof cell === "number" ? "mono" : undefined}>
                  {cell}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Attendance Summary: one class's month, with holidays and weekly offs shown and left out of the percentage. */
async function RegisterReport({ sdb, schoolId, classId, month }: { sdb: Awaited<ReturnType<typeof getScopedDb>>; schoolId: string; classId?: string; month?: string }) {
  const thisMonth = todayIST().slice(0, 7);
  const [y, m] = thisMonth.split("-").map(Number) as [number, number];
  const months = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
  const picked = isMonth(month) ? month : thisMonth;
  if (!months.includes(picked)) months.push(picked);

  const classes = (await sdb.class.findMany({ select: { id: true, grade: true, section: true, year: { select: { label: true, isCurrent: true } } } }))
    .sort((a, b) => Number(b.year.isCurrent) - Number(a.year.isCurrent) || a.year.label.localeCompare(b.year.label) || a.grade.localeCompare(b.grade, "en", { numeric: true }) || a.section.localeCompare(b.section));
  const severalYears = new Set(classes.map((c) => c.year.label)).size > 1;
  const cls = classes.find((c) => c.id === classId) ?? classes[0];
  const register = cls ? await getMonthlyRegister(sdb, schoolId, cls.id, picked) : null;

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 16, height: "var(--page-h)", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <Link href="/app/reports" style={{ fontSize: 12.5, color: "var(--muted)", textDecoration: "none" }}>
            ← Back to Reports
          </Link>
          <div className="disp" style={{ fontSize: 21, marginTop: 4 }}>
            Attendance Summary{register ? `, ${register.className}, ${monthText(picked)}` : ""}
          </div>
        </div>
        {cls && (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link href="/app/reports/attendance?view=log" style={{ fontSize: 13, fontWeight: 600, color: "var(--marigold-deep)" }}>
              Daily log
            </Link>
            <RegisterFilters classes={classes.map((c) => ({ id: c.id, label: `Class ${c.grade}-${c.section}${severalYears ? ` (${c.year.label})` : ""}` }))} classId={cls.id} months={months.map((v) => ({ value: v, label: monthText(v) }))} month={picked} />
            <a href={`/api/reports/attendance/export?classId=${cls.id}&month=${picked}`} style={{ background: "var(--marigold)", color: "#fff", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>
              Download as Excel ↓
            </a>
          </div>
        )}
      </div>
      {register ? (
        <AttendanceRegister register={register} />
      ) : (
        <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--muted)", fontSize: 13.5 }}>No classes have been added yet.</div>
      )}
    </div>
  );
}
