"use client";

import { friendlyError } from "@/lib/friendly-error";
import { toast } from "@/components/Toaster";
import { useState, useTransition } from "react";
import Link from "next/link";
import type { AdmissionStage, AdmissionApprovalStatus } from "@prisma/client";
import { updateApplicationDetails, submitForAdmitApproval, approveAdmissionWithFee, rejectAdmission, type ApplicationOtherFields } from "../depth-actions";
import type { ProfileErrors, ProfileValues } from "@/lib/student-profile";
import ProfileSectionsForm, { formGrid } from "@/components/students/ProfileSectionsForm";
import { FieldError } from "@/components/form/FormMessages";
import { todayIST } from "@/lib/ist";
import { unwrap } from "@/lib/unwrap";
import InitialLoginNotice from "@/components/InitialLoginNotice";

type Enquiry = {
  id: string;
  applicantName: string;
  parentContact: string;
  classApplied: string;
  stage: AdmissionStage;
  approvalStatus: AdmissionApprovalStatus;
  profile: ProfileValues;
  other: ApplicationOtherFields;
};

type OtherErrors = ProfileErrors & Partial<Record<keyof ApplicationOtherFields, string>>;

function Row({ children }: { children: React.ReactNode }) {
  return <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>{children}</div>;
}

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  NONE: { bg: "var(--line)", fg: "var(--muted)" },
  PENDING: { bg: "var(--warn-tint)", fg: "var(--warn)" },
  APPROVED: { bg: "var(--good-tint)", fg: "var(--good)" },
  REJECTED: { bg: "var(--critical-tint)", fg: "var(--critical)" },
};

type ClassOption = { id: string; grade: string; section: string; actualFee: number | null };

export default function ApplicationDetailForm({ enquiry, classes, canEdit, isAdmin }: { enquiry: Enquiry; classes: ClassOption[]; canEdit: boolean; isAdmin: boolean }) {
  const [pending, startTransition] = useTransition();
  const [profile, setProfile] = useState<ProfileValues>(enquiry.profile);
  const [other, setOther] = useState<ApplicationOtherFields>(enquiry.other);
  const [fieldErrors, setFieldErrors] = useState<OtherErrors>({});
  const [saved, setSaved] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [admitResult, setAdmitResult] = useState<{ studentId: string; guardianUsername: string | null; guardianName: string | null } | null>(null);

  // Pre-select the section matching what was applied for (e.g. "Class 6"
  // or "6") — falls back to the first class if nothing matches, same as
  // before this fix.
  const matchingClass = classes.find((c) => enquiry.classApplied.replace(/[^0-9]/g, "") === c.grade.replace(/[^0-9]/g, ""));
  const [classId, setClassId] = useState(matchingClass?.id ?? classes[0]?.id ?? "");
  const [feeDesc, setFeeDesc] = useState("Admission fee");
  const [feeAmount, setFeeAmount] = useState("");
  const [chargedFee, setChargedFee] = useState("");

  const selectedClass = classes.find((c) => c.id === classId);
  const actualFee = selectedClass?.actualFee ?? null;
  const scholarship = actualFee != null && chargedFee !== "" ? actualFee - Number(chargedFee) : null;

  function setOtherField<K extends keyof ApplicationOtherFields>(key: K, value: ApplicationOtherFields[K]) {
    setOther((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  const [saveError, setSaveError] = useState<string | null>(null);

  function save() {
    startTransition(async () => {
      try {
        const res = await updateApplicationDetails(enquiry.id, profile, other);
        setFieldErrors(res.fieldErrors ?? {});
        if (res.error) {
          setSaveError(res.error);
          setSaved(false);
        } else {
          setSaveError(null);
          setSaved(true);
        }
      } catch (e) {
        setSaveError(friendlyError(e, "The application wasn't saved. Please try again."));
        setSaved(false);
      }
    });
  }

  function submit() {
    startTransition(() => submitForAdmitApproval(enquiry.id));
  }
  const [feeError, setFeeError] = useState<string | null>(null);

  function approve() {
    if (!classId) return;
    if (chargedFee !== "" && actualFee != null && Number(chargedFee) > actualFee) {
      setFeeError("Charged fee can't be more than the actual fee.");
      return;
    }
    setFeeError(null);
    startTransition(async () => {
      try {
        const result = unwrap(await approveAdmissionWithFee(enquiry.id, classId, feeDesc, feeAmount ? Number(feeAmount) : null, chargedFee ? Number(chargedFee) : null));
        setAdmitResult(result);
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }
  function reject() {
    if (!rejecting) {
      setRejecting(true);
      return;
    }
    if (!rejectReason.trim()) return;
    startTransition(async () => {
      try {
        unwrap(await rejectAdmission(enquiry.id, rejectReason));
        setRejecting(false);
        setRejectReason("");
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  const disabled = !canEdit || enquiry.stage === "ADMITTED";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
          Applying for <b>{enquiry.classApplied}</b> · {enquiry.parentContact}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="pill" style={{ background: STATUS_STYLE[enquiry.approvalStatus].bg, color: STATUS_STYLE[enquiry.approvalStatus].fg }}>
            {enquiry.stage === "ADMITTED" ? "Admitted" : enquiry.approvalStatus === "NONE" ? "Draft" : enquiry.approvalStatus}
          </span>
          <Link href={`/app/admissions/${enquiry.id}/print`} target="_blank" style={{ fontSize: 12, fontWeight: 700, color: "var(--marigold-deep)", textDecoration: "none" }}>
            Printable form ↗
          </Link>
        </div>
      </div>

      <ProfileSectionsForm
        value={profile}
        onChange={(next) => {
          setProfile(next);
          setSaved(false);
        }}
        errors={fieldErrors}
        today={todayIST()}
        disabled={disabled}
        extraSections={[
          {
            id: "other",
            title: "Other details",
            errorKeys: ["religionCategory", "annualIncome", "guardianName", "contactNumber2", "currentAddress"],
            content: (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={formGrid}>
            <label className="field" style={{ minWidth: 0 }}>
              <span>Category</span>
              <select className="in" value={other.religionCategory} onChange={(e) => setOtherField("religionCategory", e.target.value)} disabled={disabled} aria-invalid={!!fieldErrors.religionCategory}>
                <option value="">Not specified</option>
                <option>General</option>
                <option>OBC</option>
                <option>SC</option>
                <option>ST</option>
                <option>EWS</option>
              </select>
              <FieldError message={fieldErrors.religionCategory} />
            </label>
            <label className="field" style={{ minWidth: 0 }}>
              <span>Annual income</span>
              <input className="in" maxLength={40} value={other.annualIncome} onChange={(e) => setOtherField("annualIncome", e.target.value)} disabled={disabled} aria-invalid={!!fieldErrors.annualIncome} />
              <FieldError message={fieldErrors.annualIncome} />
            </label>
            <label className="field" style={{ minWidth: 0 }}>
              <span>Guardian&apos;s name <span style={{ fontWeight: 400, color: "var(--muted)" }}>(if different)</span></span>
              <input className="in" maxLength={80} value={other.guardianName} onChange={(e) => setOtherField("guardianName", e.target.value)} disabled={disabled} aria-invalid={!!fieldErrors.guardianName} />
              <FieldError message={fieldErrors.guardianName} />
            </label>
            <label className="field" style={{ minWidth: 0 }}>
              <span>Contact number 2</span>
              <input className="in mono" inputMode="tel" maxLength={16} value={other.contactNumber2} onChange={(e) => setOtherField("contactNumber2", e.target.value)} disabled={disabled} aria-invalid={!!fieldErrors.contactNumber2} />
              <FieldError message={fieldErrors.contactNumber2} />
            </label>
          </div>
          <label className="field">
            <span>Current / correspondence address <span style={{ fontWeight: 400, color: "var(--muted)" }}>(if different)</span></span>
            <textarea className="in" rows={2} maxLength={500} value={other.currentAddress} onChange={(e) => setOtherField("currentAddress", e.target.value)} disabled={disabled} aria-invalid={!!fieldErrors.currentAddress} />
            <FieldError message={fieldErrors.currentAddress} />
          </label>
        </div>
            ),
          },
        ]}
      />

      {!disabled && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", borderTop: "1px solid var(--line)", paddingTop: 16 }}>
          <button type="button" onClick={save} disabled={pending} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, color: "var(--ink)", cursor: pending ? "default" : "pointer" }}>
            {pending ? "Saving…" : "Save application"}
          </button>
          {saved && <span style={{ fontSize: 12, color: "var(--good)", fontWeight: 600 }}>Saved.</span>}
          {saveError && <span style={{ fontSize: 12, color: "var(--critical)", fontWeight: 600 }}>{saveError}</span>}

          {enquiry.stage === "APPLICATION" && (enquiry.approvalStatus === "NONE" || enquiry.approvalStatus === "REJECTED") && (
            <button type="button" onClick={submit} disabled={pending} style={{ marginLeft: "auto", background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: pending ? "default" : "pointer" }}>
              {enquiry.approvalStatus === "REJECTED" ? "Resubmit for approval" : "Admit →"}
            </button>
          )}
        </div>
      )}

      {enquiry.approvalStatus === "PENDING" && isAdmin && (
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
          <div className="mono" style={{ fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--faint)", marginBottom: 12 }}>
            Admit approval
          </div>
          {!approving ? (
            <button type="button" onClick={() => setApproving(true)} style={{ background: "var(--good)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              Review & approve
            </button>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 420 }}>
              <label className="field">
                Class
                <select className="in" value={classId} onChange={(e) => setClassId(e.target.value)}>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.grade}-{c.section}
                    </option>
                  ))}
                </select>
              </label>
              <Row>
                <label className="field">
                  Opening fee description <span style={{ fontWeight: 400, color: "var(--muted)" }}>(optional)</span>
                  <input className="in" value={feeDesc} onChange={(e) => setFeeDesc(e.target.value)} />
                </label>
                <label className="field">
                  Opening fee amount (₹)
                  <input className="in mono" type="number" min={0} value={feeAmount} onChange={(e) => setFeeAmount(e.target.value)} placeholder="0" />
                </label>
              </Row>
              <Row>
                <label className="field">
                  Actual fee (₹) <span style={{ fontWeight: 400, color: "var(--muted)" }}>from Class {selectedClass?.grade}'s Fee Structure</span>
                  <input className="in mono" value={actualFee != null ? `₹${actualFee.toLocaleString("en-IN")}` : "Not set"} disabled />
                </label>
                <label className="field">
                  Charged fee (₹)
                  <input className="in mono" type="number" min={0} value={chargedFee} onChange={(e) => setChargedFee(e.target.value)} placeholder="0" />
                </label>
              </Row>
              <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                Scholarship: <span className="mono" style={{ fontWeight: 700, color: scholarship ? "var(--good)" : "var(--faint)" }}>{scholarship !== null ? `₹${scholarship.toLocaleString("en-IN")}` : "—"}</span>
              </div>
              {feeError && <div style={{ fontSize: 12, color: "var(--critical)" }}>{feeError}</div>}
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={approve} disabled={pending} style={{ background: "var(--good)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: pending ? "default" : "pointer" }}>
                  {pending ? "Approving…" : "Approve & create student"}
                </button>
                <button type="button" onClick={reject} disabled={pending} style={{ background: "var(--card)", border: "1px solid var(--critical)", color: "var(--critical)", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: pending ? "default" : "pointer" }}>
                  Reject
                </button>
              </div>
              {rejecting && (
                <div style={{ background: "var(--critical-tint)", border: "1px solid var(--critical-border)", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  <label className="field">
                    Reason for rejection
                    <textarea className="in" rows={2} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="e.g. Seats full for this grade" />
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" onClick={reject} disabled={pending || !rejectReason.trim()} style={{ background: "var(--critical)", color: "#fff", border: "none", borderRadius: 6, padding: "7px 14px", fontSize: 12.5, fontWeight: 700, cursor: pending ? "default" : "pointer" }}>
                      Confirm reject
                    </button>
                    <button type="button" onClick={() => setRejecting(false)} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 6, padding: "7px 14px", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {admitResult && (
        <div style={{ background: "var(--good-tint)", border: "1px solid var(--good)", borderRadius: 8, padding: 14 }}>
          <div style={{ fontWeight: 700, color: "var(--good)", marginBottom: 6 }}>Student admitted.</div>
          {admitResult.guardianUsername ? (
            <InitialLoginNotice name={admitResult.guardianName} username={admitResult.guardianUsername} />
          ) : (
            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>The guardian's login already existed (or none was captured) — nothing new to share.</div>
          )}
        </div>
      )}
    </div>
  );
}
