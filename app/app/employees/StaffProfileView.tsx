import type { Prisma } from "@prisma/client";
import { formatINR } from "@/lib/format";
import { formatIST } from "@/lib/ist";
import { maskAadhaar } from "@/lib/indian";
import { OTHER_FIELDS, STAFF_DOCUMENTS, STAFF_TYPES, genderFromEnum, maskTail } from "@/lib/school-staff-profile";
import s from "@/app/super-admin/my-profile/profile.module.css";
import { DocStatusButton, Reveal } from "./StaffProfileClient";

export type StaffForView = Prisma.StaffProfileGetPayload<{ include: { user: true; profileDocuments: true; reportingManager: { include: { user: { select: { name: true } } } } } }>;

function fmtDate(d: Date | null | undefined, dateOnly = false): string {
  if (!d) return "";
  return formatIST(dateOnly ? `${d.toISOString().slice(0, 10)}T00:00:00+05:30` : d, { day: "2-digit", month: "short", year: "numeric" });
}

function addressLine(...parts: (string | null)[]): string {
  return parts.filter(Boolean).join(", ");
}

/**
 * The staff profile, laid out like the Vidya Yati staff profile page.
 * PAN, ID, bank, salary, the private section 8 fields and the documents
 * are shown only to the School Admin and the staff member themself
 * (Nayan, 2026-12-21); other staff with Employees access see the rest.
 */
export default function StaffProfileView({ p, canSeePrivate, isAdmin }: { p: StaffForView; canSeePrivate: boolean; isAdmin: boolean }) {
  const hidden = <span style={{ color: "var(--faint)", fontWeight: 500 }}>Only the School Admin can see this</span>;
  const idNumber = p.idProofNumber ? (p.idProofType === "Aadhaar card" ? maskAadhaar(p.idProofNumber) : p.idProofNumber) : "";
  const otherValue = (key: string): string => {
    if (key === "reportingManagerId") return p.reportingManager?.user.name ?? "";
    const v = (p as unknown as Record<string, unknown>)[key];
    return v == null ? "" : String(v);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className={s.profileGrid}>
        <Card title="Personal details">
          <KV label="Full name" value={p.user.name} />
          <KV label="Date of birth" value={fmtDate(p.dob, true)} />
          <KV label="Gender" value={genderFromEnum(p.gender)} />
          <KV label="Mobile" value={p.mobilePrimary ?? p.user.phone} mono />
          <KV label="Email" value={p.user.email} />
        </Card>

        <Card title="Address" columns={1}>
          <KV label="Current address" value={addressLine(p.currentAddress, p.currentCity, p.currentState, p.currentPin)} />
          <KV label="Permanent address" value={addressLine(p.permanentAddress, p.permanentCity, p.permanentState, p.permanentPin)} />
        </Card>

        <Card title="Identification" sensitive>
          <KV label="PAN number" mono>
            {!canSeePrivate ? hidden : p.panNumber ? <Reveal masked={maskTail(p.panNumber)} value={p.panNumber} /> : null}
          </KV>
          <KV label="Identity proof" value={canSeePrivate ? [p.idProofType, idNumber].filter(Boolean).join(" · ") : undefined}>
            {!canSeePrivate ? hidden : undefined}
          </KV>
        </Card>

        <Card title="Employment">
          <KV label="Employee ID" value={p.employeeId} mono />
          <KV label="Joining date" value={fmtDate(p.dateJoined)} />
          <KV label="Designation" value={p.designation} />
          <KV label="Department" value={p.department} />
          <KV label="Employment type" value={p.employmentType} />
          <KV label="Staff type" value={STAFF_TYPES.find((t) => t.value === p.staffCategory)?.label} />
        </Card>

        <Card title="Payroll" sensitive>
          {!canSeePrivate ? (
            <KV label="Bank details">{hidden}</KV>
          ) : (
            <>
              <KV label="Name on account" value={p.bankAccountName} />
              <KV label="IFSC" value={p.ifscCode} mono />
              <KV label="Account number" mono>
                {p.bankAccountNumber ? <Reveal masked={maskTail(p.bankAccountNumber)} value={p.bankAccountNumber} /> : null}
              </KV>
              <KV label="Salary (monthly)" mono>
                {p.monthlySalary != null ? <Reveal masked="₹ ••••••" value={formatINR(Number(p.monthlySalary))} /> : null}
              </KV>
              <KV label="UAN" value={p.uanNumber} mono />
            </>
          )}
        </Card>

        <Card title="Emergency contact">
          <KV label="Name" value={p.emergencyContactName} />
          <KV label="Relationship" value={p.emergencyRelation} />
          <KV label="Mobile" value={p.emergencyContactPhone} mono />
        </Card>
      </div>

      <Card title="Other details">
        {OTHER_FIELDS.filter((f) => canSeePrivate || !f.private).map((f) => (
          <KV key={f.key} label={f.label} value={otherValue(f.key)} mono={f.key === "shiftStart" || f.key === "pfNumber" || f.key === "esiNumber"} />
        ))}
      </Card>

      <section id="documents" className={s.card}>
        <h2 className={s.lb} style={{ fontSize: 11, fontWeight: 700, margin: 0 }}>
          Documents
        </h2>
        {!canSeePrivate ? (
          <div className={s.note}>Staff documents are seen only by the School Admin and the staff member.</div>
        ) : (
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Requirement</th>
                  <th>File</th>
                  <th>Status</th>
                  {isAdmin && <th aria-label="Actions" />}
                </tr>
              </thead>
              <tbody>
                {STAFF_DOCUMENTS.map((def) => {
                  const files = p.profileDocuments.filter((d) => d.docType === def.type).sort((a, b) => a.uploadedAt.getTime() - b.uploadedAt.getTime());
                  if (files.length === 0) {
                    return (
                      <tr key={def.type}>
                        <td style={{ fontWeight: 600 }}>{def.label}</td>
                        <td>{def.requirement}</td>
                        <td style={{ color: def.required ? "var(--critical)" : "var(--faint)", fontWeight: def.required ? 600 : 500 }}>{def.required ? "Missing" : "Not uploaded"}</td>
                        <td>
                          <span className="pill" style={def.required ? { background: "var(--critical-tint)", color: "var(--critical)" } : { background: "var(--line)", color: "var(--faint)" }}>
                            {def.required ? "Missing" : "None"}
                          </span>
                        </td>
                        {isAdmin && <td />}
                      </tr>
                    );
                  }
                  return files.map((f, i) => (
                    <tr key={f.id}>
                      <td style={{ fontWeight: 600 }}>{i === 0 ? def.label : ""}</td>
                      <td>{i === 0 ? def.requirement : ""}</td>
                      <td className="mono" style={{ fontSize: 12, overflowWrap: "anywhere" }}>
                        <a href={`/api/staff-profile-documents/${f.id}`} target="_blank" rel="noreferrer" style={{ color: "var(--marigold-deep)" }}>
                          {f.originalName}
                        </a>
                      </td>
                      <td>
                        <span className="pill" style={f.status === "VERIFIED" ? { background: "var(--good-tint)", color: "var(--good)" } : { background: "var(--warn-tint)", color: "var(--warn)" }}>
                          {f.status === "VERIFIED" ? "Verified" : "To review"}
                        </span>
                      </td>
                      {isAdmin && (
                        <td>
                          <DocStatusButton documentId={f.id} status={f.status} />
                        </td>
                      )}
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Card({ title, sensitive, columns, children }: { title: string; sensitive?: boolean; columns?: 1; children: React.ReactNode }) {
  return (
    <section className={s.card}>
      <h2 className={s.lb} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 700, margin: 0 }}>
        {title}
        {sensitive && (
          <span className="pill" style={{ background: "var(--line)", color: "var(--faint)", textTransform: "none", letterSpacing: 0, fontSize: 11 }}>
            Sensitive
          </span>
        )}
      </h2>
      <div className={s.kv} style={columns === 1 ? { gridTemplateColumns: "1fr" } : undefined}>
        {children}
      </div>
    </section>
  );
}

function KV({ label, value, mono, children }: { label: string; value?: string | null; mono?: boolean; children?: React.ReactNode }) {
  const content = children ?? value;
  return (
    <div style={{ minWidth: 0 }}>
      <div className={s.lb}>{label}</div>
      <div className={`${s.val} ${mono ? "mono" : ""}`}>{content || <span style={{ color: "var(--faint)", fontWeight: 500 }}>Not given</span>}</div>
    </div>
  );
}
