import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import PrintButton from "./PrintButton";
import PrintProfileSections, { PrintField, PrintSectionHeading, printGrid } from "@/components/students/PrintProfileSections";
import { enquiryToProfile } from "@/lib/student-profile";

export default async function ApplicationPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireModuleAccess("Admissions", "VIEW");
  const session = await auth();

  const { id } = await params;
  const sdb = await getScopedDb();
  const [e, school] = await Promise.all([
    sdb.admissionEnquiry.findUnique({ where: { id } }),
    sdb.school.findUniqueOrThrow({ where: { id: session!.user.schoolId! }, select: { name: true, addressLine: true, city: true, state: true } }),
  ]);
  if (!e) notFound();

  return (
    <div style={{ padding: "28px 36px", display: "flex", flexDirection: "column", gap: 16, minHeight: "100dvh", boxSizing: "border-box", background: "var(--paper)" }}>
      <div className="print-hide" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 13, color: "var(--muted)" }}>Admission Form — {e.applicantName}</div>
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

        <PrintProfileSections value={enquiryToProfile(e)} classApplied={e.classApplied} />

        <PrintSectionHeading>8. Other details</PrintSectionHeading>
        <div className="m-1col" style={printGrid}>
          <PrintField label="Category" value={e.religionCategory} />
          <PrintField label="Annual income" value={e.annualIncome} />
          <PrintField label="Guardian's name (if different)" value={e.guardianName} />
          <PrintField label="Contact number 1" value={e.parentContact} />
          <PrintField label="Contact number 2" value={e.contactNumber2} />
          <PrintField label="Current / correspondence address (if different)" value={e.currentAddress} />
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
