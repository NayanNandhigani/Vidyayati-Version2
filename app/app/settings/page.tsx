import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getScopedDb } from "@/lib/tenant-db";
import { hasFeature } from "@/lib/feature-flags";
import GeneralForm from "./GeneralForm";
import { matchIndianState } from "@/lib/school-fields";
import SchoolLogoPanel from "./SchoolLogoPanel";
import { logoUrl, schoolInitials } from "@/lib/school-branding";
import AcademicYearsPanel from "./AcademicYearsPanel";
import AcademicCalendarPanel from "./AcademicCalendarPanel";
import { sortClasses, toYearOptions } from "../attendance/holiday-options";
import { loadSchoolCalendar } from "@/lib/holiday-calendar";
import { todayIST } from "@/lib/ist";
import CompliancePanel from "./CompliancePanel";

// Website Builder, ID card templates, Grading, Document Editor and the Audit Log
// live in Super Admin, under each school (lib/school-tools.ts).
const BASE_PANELS = [
  { key: "general", label: "General" },
  { key: "years", label: "Academic Years" },
  { key: "calendar", label: "Academic Calendar" },
];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ panel?: string }> }) {
  const session = await auth();
  if (session!.user.role !== "SCHOOL_ADMIN") redirect("/app/dashboard");

  const showCompliance = await hasFeature(session!.user.schoolId, "compliance.udise");
  const PANELS = showCompliance ? [...BASE_PANELS, { key: "compliance", label: "UDISE+ & Compliance" }] : BASE_PANELS;

  const params = await searchParams;
  const panel = PANELS.some((p) => p.key === params.panel) ? params.panel! : "general";
  const sdb = await getScopedDb();

  const school = await db.school.findUniqueOrThrow({ where: { id: session!.user.schoolId! } });

  return (
    <div className="settings-page" style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 18, height: "var(--page-h)", boxSizing: "border-box" }}>
      <div className="disp" style={{ fontSize: 21 }}>
        Settings
      </div>

      <div className="settings-layout" style={{ display: "flex", gap: 20, flex: 1, minHeight: 0 }}>
        <div className="card settings-nav" style={{ width: 196, flex: "none", padding: 10, display: "flex", flexDirection: "column", gap: 2, height: "fit-content" }}>
          {PANELS.map((p) => (
            <Link
              key={p.key}
              href={`/app/settings?panel=${p.key}`}
              style={{ padding: "9px 12px", borderRadius: 7, fontSize: 13, fontWeight: panel === p.key ? 700 : 500, background: panel === p.key ? "var(--marigold-tint)" : "transparent", color: panel === p.key ? "var(--marigold-deep)" : "var(--ink)", textDecoration: "none" }}
            >
              {p.label}
            </Link>
          ))}
        </div>

        {panel === "general" && (
          <div className="card" style={{ flex: 1, padding: 26, overflowY: "auto", display: "flex", flexDirection: "column", gap: 22 }}>
            <SchoolLogoPanel logoUrl={logoUrl(school.logoPath)} initials={schoolInitials(school.name)} />
            <GeneralForm
              admissionNoPrefix={school.admissionNoPrefix}
              school={{
                name: school.name,
                city: school.city ?? "",
                state: matchIndianState(school.state),
                postalCode: school.postalCode ?? "",
                affiliationBoard: school.affiliationBoard ?? "",
                affiliationNumber: school.affiliationNumber ?? "",
                udiseCode: school.udiseCode ?? "",
                phone: school.phone ?? "",
                email: school.email ?? "",
              }}
            />
          </div>
        )}

        {panel === "years" && (
          <div className="card" style={{ flex: 1, padding: 26, overflowY: "auto" }}>
            <YearsPanelData sdb={sdb} />
          </div>
        )}

        {panel === "calendar" && (
          <div className="card" style={{ flex: 1, minWidth: 0, padding: 26, overflowY: "auto" }}>
            <CalendarPanelData sdb={sdb} schoolId={school.id} />
          </div>
        )}

        {panel === "compliance" && (
          <div className="card" style={{ flex: 1, padding: 26, overflowY: "auto" }}>
            <CompliancePanelData sdb={sdb} school={school} />
          </div>
        )}
      </div>
    </div>
  );
}

async function CompliancePanelData({ sdb, school }: { sdb: Awaited<ReturnType<typeof getScopedDb>>; school: { udiseCode: string | null; affiliationBoard: string | null; affiliationNumber: string | null } }) {
  const documents = await sdb.schoolComplianceDocument.findMany({ orderBy: { expiryDate: "asc" } });
  return (
    <CompliancePanel
      udiseCode={school.udiseCode}
      affiliationBoard={school.affiliationBoard}
      affiliationNumber={school.affiliationNumber}
      documents={documents.map((d) => ({
        id: d.id,
        documentType: d.documentType,
        documentNo: d.documentNo,
        issuedDate: d.issuedDate?.toISOString() ?? null,
        expiryDate: d.expiryDate?.toISOString() ?? null,
        filePath: d.filePath,
      }))}
    />
  );
}

async function YearsPanelData({ sdb }: { sdb: Awaited<ReturnType<typeof getScopedDb>> }) {
  const years = await sdb.academicYear.findMany({ orderBy: { startDate: "asc" } });
  return <AcademicYearsPanel years={years.map((y) => ({ id: y.id, label: y.label, startDate: y.startDate.toISOString(), endDate: y.endDate.toISOString(), isCurrent: y.isCurrent }))} />;
}

async function CalendarPanelData({ sdb, schoolId }: { sdb: Awaited<ReturnType<typeof getScopedDb>>; schoolId: string }) {
  const [calendar, classes, years] = await Promise.all([
    loadSchoolCalendar(sdb, schoolId),
    sdb.class.findMany({ select: { id: true, grade: true, section: true, yearId: true } }),
    sdb.academicYear.findMany({ orderBy: { startDate: "asc" } }),
  ]);
  return <AcademicCalendarPanel calendar={calendar} classes={sortClasses(classes)} years={toYearOptions(years)} today={todayIST()} />;
}
