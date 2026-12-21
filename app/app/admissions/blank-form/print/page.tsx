import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import PrintButton from "../../[id]/print/PrintButton";
import PrintProfileSections, { PrintField, PrintSectionHeading, printGrid } from "@/components/students/PrintProfileSections";

// A blank copy of the same admission application form as
// app/app/admissions/[id]/print — for handing out to a prospective family
// to fill by hand, or printing spare office copies, before an Enquiry
// record even exists yet. Field labels/layout are kept in exact lockstep
// with the filled version; only the values differ (always blank here).
export default async function BlankAdmissionFormPrintPage() {
  await requireModuleAccess("Admissions", "VIEW");
  const session = await auth();

  const sdb = await getScopedDb();
  const school = await sdb.school.findUniqueOrThrow({ where: { id: session!.user.schoolId! }, select: { name: true, addressLine: true, city: true, state: true } });

  return (
    <div style={{ padding: "28px 36px", display: "flex", flexDirection: "column", gap: 16, minHeight: "100dvh", boxSizing: "border-box", background: "var(--paper)" }}>
      <div className="print-hide" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 13, color: "var(--muted)" }}>Blank Admission Form</div>
        <PrintButton />
      </div>

      <div className="print-page card" style={{ maxWidth: 780, margin: "0 auto", width: "100%", padding: "48px 56px", color: "#111" }}>
        <div style={{ textAlign: "center", borderBottom: "2px solid #111", paddingBottom: 16, marginBottom: 10 }}>
          <div className="disp" style={{ fontSize: 22 }}>
            {school.name}
          </div>
          <div style={{ fontSize: 11.5, color: "#555", marginTop: 2 }}>
            {[school.addressLine, school.city, school.state].filter(Boolean).join(", ")}
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, marginTop: 12, letterSpacing: "0.03em" }}>ADMISSION APPLICATION FORM</div>
        </div>

        <PrintProfileSections value={null} />

        <PrintSectionHeading>8. Other details</PrintSectionHeading>
        <div className="m-1col" style={printGrid}>
          <PrintField label="Category" />
          <PrintField label="Annual income" />
          <PrintField label="Guardian's name (if different)" />
          <PrintField label="Contact number 2" />
          <PrintField label="Current / correspondence address (if different)" />
        </div>

        <div className="m-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 40, marginTop: 64 }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ borderTop: "1px solid #111", paddingTop: 6, fontSize: 11.5, color: "#333" }}>Parent's Signature</div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ borderTop: "1px solid #111", paddingTop: 6, fontSize: 11.5, color: "#333" }}>Guardian's Signature</div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ borderTop: "1px solid #111", paddingTop: 6, fontSize: 11.5, color: "#333" }}>Principal's Signature</div>
          </div>
        </div>
      </div>
    </div>
  );
}
