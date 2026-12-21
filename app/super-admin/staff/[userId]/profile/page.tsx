import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { requirePlatformModuleAccess } from "@/lib/permissions";
import { initials, formatINR } from "@/lib/format";
import { avatarColorFor } from "@/lib/academic";
import { formatIST, istDateString } from "@/lib/ist";
import { maskAadhaar } from "@/lib/indian";
import { PROFILE_STATUS_LABEL, STAFF_DOCUMENTS, maskTail } from "@/lib/platform-staff-profile";
import s from "@/app/super-admin/my-profile/profile.module.css";
import { DocStatusButton, EmploymentCard, Reveal, ReviewActions } from "./ProfileClient";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  NOT_STARTED: { bg: "var(--line)", fg: "var(--faint)" },
  DRAFT: { bg: "var(--info-tint)", fg: "var(--info)" },
  SUBMITTED: { bg: "var(--warn-tint)", fg: "var(--warn)" },
  CHANGES_REQUESTED: { bg: "var(--critical-tint)", fg: "var(--critical)" },
  VERIFIED: { bg: "var(--good-tint)", fg: "var(--good)" },
};

function fmtDate(d: Date | null | undefined, dateOnly = false): string {
  if (!d) return "";
  return formatIST(dateOnly ? `${d.toISOString().slice(0, 10)}T00:00:00+05:30` : d, { day: "2-digit", month: "short", year: "numeric" });
}

function addressLine(addr: string | null, city: string | null, state: string | null, pin: string | null): string {
  return [addr, city, state, pin].filter(Boolean).join(", ");
}

// Super Admin view of a platform staff member's employee profile. Anyone
// with Staff access can open it, but PAN, ID number, bank details, salary
// and the document files are shown only to a Super Admin (Nayan, 2026-12-21).
export default async function StaffProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  await requirePlatformModuleAccess("Staff", "VIEW");
  const session = await auth();
  const isSA = session?.user.role === "SUPER_ADMIN";
  const { userId } = await params;

  const user = await db.user.findFirst({
    where: { id: userId, schoolId: null, role: "PLATFORM_STAFF" },
    include: { platformStaffProfile: { include: { documents: { orderBy: { uploadedAt: "asc" } } } } },
  });
  const p = user?.platformStaffProfile;
  if (!user || !p) notFound();

  const tone = STATUS_TONE[p.profileStatus] ?? STATUS_TONE.NOT_STARTED;
  const missingRequired = STAFF_DOCUMENTS.filter((d) => d.required && !p.documents.some((x) => x.docType === d.type)).length;
  const hidden = <span style={{ color: "var(--faint)", fontWeight: 500 }}>Only Super Admin can see this</span>;
  const idNumber = p.idProofNumber ? (p.idProofType === "Aadhaar card" ? maskAadhaar(p.idProofNumber) : p.idProofNumber) : "";

  return (
    <div style={{ padding: "28px clamp(14px, 3vw, 36px) 56px", boxSizing: "border-box", maxWidth: 1180, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ fontSize: 12.5, color: "var(--faint)" }}>
        <Link href="/super-admin/staff" style={{ color: "var(--marigold-deep)" }}>
          Staff
        </Link>{" "}
        › {user.name}
      </div>

      <div className={s.card} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: avatarColorFor(user.id), color: "#fff", fontWeight: 700, fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
          {initials(user.name)}
        </div>
        <div style={{ flex: "1 1 260px", minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{user.name}</h1>
            <span className="pill" style={{ background: user.status === "ACTIVE" ? "var(--good-tint)" : "var(--critical-tint)", color: user.status === "ACTIVE" ? "var(--good)" : "var(--critical)" }}>
              {user.status === "ACTIVE" ? "Active" : "Deactivated"}
            </span>
            <span className="pill" style={{ background: tone.bg, color: tone.fg }}>
              Profile: {PROFILE_STATUS_LABEL[p.profileStatus] ?? p.profileStatus}
            </span>
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>
            {[p.title ?? "Platform Staff", p.department, p.employeeCode, p.employmentType].filter(Boolean).join(" · ")}
          </div>
          {p.profileSubmittedAt && <div className={s.note}>Last submitted {fmtDate(p.profileSubmittedAt)}{p.profileVerifiedAt ? ` · verified ${fmtDate(p.profileVerifiedAt)}` : ""}</div>}
        </div>
        {isSA && <ReviewActions userId={user.id} status={p.profileStatus} />}
      </div>

      {p.profileStatus === "CHANGES_REQUESTED" && p.profileReviewNote && (
        <div className={s.alertWarn}>
          <strong>Changes requested:</strong> {p.profileReviewNote}
        </div>
      )}

      <nav aria-label="Profile pages" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", flexWrap: "wrap" }}>
        <a href="#details" style={{ textDecoration: "none", color: "var(--ink)", fontSize: 13.5, fontWeight: 700, padding: "10px 14px", borderBottom: "2px solid var(--marigold)" }}>
          Profile
        </a>
        <a href="#documents" style={{ textDecoration: "none", color: "var(--muted)", fontSize: 13.5, fontWeight: 600, padding: "10px 14px" }}>
          Documents{" "}
          {missingRequired > 0 && (
            <span className="pill" style={{ background: "var(--critical-tint)", color: "var(--critical)" }}>
              {missingRequired} missing
            </span>
          )}
        </a>
        <Link href={`/super-admin/staff?staff=${user.id}`} style={{ textDecoration: "none", color: "var(--muted)", fontSize: 13.5, fontWeight: 600, padding: "10px 14px" }}>
          Login &amp; access
        </Link>
      </nav>

      <div id="details" className={s.profileGrid}>
        <Card title="Personal details">
          <KV label="Full name" value={user.name} />
          <KV label="Date of birth" value={fmtDate(p.dateOfBirth, true)} />
          <KV label="Gender" value={p.gender} />
          <KV label="Mobile" value={user.phone} mono />
          <KV label="Email" value={user.email} />
        </Card>

        <Card title="Address" columns={1}>
          <KV label="Current address" value={addressLine(p.currentAddress, p.currentCity, p.currentState, p.currentPin)} />
          <KV label="Permanent address" value={addressLine(p.permanentAddress, p.permanentCity, p.permanentState, p.permanentPin)} />
        </Card>

        <Card title="Identification" sensitive>
          <KV label="PAN number" mono>
            {!isSA ? hidden : p.panNumber ? <Reveal masked={maskTail(p.panNumber)} value={p.panNumber} /> : null}
          </KV>
          <KV label="Identity proof" value={isSA ? [p.idProofType, idNumber].filter(Boolean).join(" · ") : undefined}>
            {!isSA ? hidden : undefined}
          </KV>
        </Card>

        <EmploymentCard
          canEdit={isSA}
          userId={user.id}
          values={{
            employeeCode: p.employeeCode ?? "",
            dateJoined: p.dateJoined ? istDateString(p.dateJoined) : "",
            title: p.title ?? "",
            department: p.department ?? "",
            employmentType: p.employmentType ?? "",
            monthlySalary: p.monthlySalary != null ? String(Number(p.monthlySalary)) : "",
          }}
          display={{ dateJoined: fmtDate(p.dateJoined) }}
        />

        <Card title="Payroll" sensitive>
          {!isSA ? (
            <KV label="Bank details">{hidden}</KV>
          ) : (
            <>
              <KV label="Name on account" value={p.bankAccountName} />
              <KV label="IFSC" value={p.bankIfsc} mono />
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
          <KV label="Name" value={p.emergencyName} />
          <KV label="Relationship" value={p.emergencyRelation} />
          <KV label="Mobile" value={p.emergencyPhone} mono />
        </Card>
      </div>

      <section id="documents" className={s.card} style={{ scrollMarginTop: 16 }}>
        <h2 className={s.lb} style={{ fontSize: 11, fontWeight: 700, margin: 0 }}>
          Documents
        </h2>
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Document</th>
                <th>Requirement</th>
                <th>File</th>
                <th>Status</th>
                {isSA && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {STAFF_DOCUMENTS.map((def) => {
                const files = p.documents.filter((d) => d.docType === def.type);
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
                      {isSA && <td />}
                    </tr>
                  );
                }
                return files.map((f, i) => (
                  <tr key={f.id}>
                    <td style={{ fontWeight: 600 }}>{i === 0 ? def.label : ""}</td>
                    <td>{i === 0 ? def.requirement : ""}</td>
                    <td className="mono" style={{ fontSize: 12, overflowWrap: "anywhere" }}>
                      {isSA ? (
                        <a href={`/api/platform-staff-documents/${f.id}`} target="_blank" rel="noreferrer" style={{ color: "var(--marigold-deep)" }}>
                          {f.originalName}
                        </a>
                      ) : (
                        "Uploaded"
                      )}
                    </td>
                    <td>
                      <span className="pill" style={f.status === "VERIFIED" ? { background: "var(--good-tint)", color: "var(--good)" } : { background: "var(--warn-tint)", color: "var(--warn)" }}>
                        {f.status === "VERIFIED" ? "Verified" : "To review"}
                      </span>
                    </td>
                    {isSA && (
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
